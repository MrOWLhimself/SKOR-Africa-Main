-- Engagement pack: season awards + Player of the Month (11), fan profile & badges (12), personal feed (13),
-- weekly recap (14), head-to-head challenges (15), sponsored engagement (16), video highlights (17), accumulators (18).
-- Requires the fan platform migrations (predictions, banter, fantasy, Team of the Week, match day, fan alerts).

-- ===================== 11. Season awards and Player of the Month =====================

-- Per-player season totals from finished matches (the same records that feed ratings and fantasy).
create or replace function private.season_player_totals(p_tournament_id text, p_from date default null, p_to date default null)
returns table (player_id text, name text, team_id text, team text, slot text, apps int, goals int, assists int, clean_sheets int,
               motm int, yellows int, reds int, avg_rating numeric, score numeric)
language sql stable security definer set search_path to '' as $function$
  with r as (
    select tp.id pid, tp.display_name nm, tp.team_id tid, t.name tn, private.fantasy_slot(coalesce(nullif(tp.position, ''), pr.position_played)) slot, pr.*
    from public.player_match_records pr
    join public.matches m on m.id = pr.match_id
    join public.tournament_players tp on tp.id = pr.tournament_player_id
    left join public.teams t on t.id = tp.team_id
    where m.tournament_id = p_tournament_id and lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time')
      and (p_from is null or m.match_date >= p_from) and (p_to is null or m.match_date <= p_to)
      and (coalesce(pr.appearance, false) or coalesce(pr.appearance_confirmed, false) or coalesce(pr.is_starter, false) or coalesce(pr.minutes_played, 0) > 0)
  )
  select pid, min(nm), min(tid), min(tn), min(slot), count(*)::int, sum(coalesce(goals, 0))::int, sum(coalesce(assists, 0))::int,
    count(*) filter (where coalesce(clean_sheet, false))::int, count(*) filter (where coalesce(player_of_match, false))::int,
    sum(coalesce(yellow_cards, 0))::int, sum(coalesce(red_cards, 0))::int, round(avg(rating)::numeric, 2),
    round((coalesce(avg(rating), 6.0) + sum(coalesce(goals, 0)) * 0.8 + sum(coalesce(assists, 0)) * 0.5
      + count(*) filter (where coalesce(player_of_match, false)) * 0.6
      + case when min(slot) in ('GK', 'DEF') then count(*) filter (where coalesce(clean_sheet, false)) * 0.4 else 0 end
      + least(count(*), 4) * 0.2)::numeric, 2)
  from r group by pid;
$function$;

create table if not exists public.potm_rounds (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  month date not null,
  status text not null default 'voting' check (status in ('voting', 'published')),
  stats_weight int not null default 50 check (stats_weight between 0 and 100),
  voting_closes_at timestamptz,
  winner_player_id text,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (tournament_id, month)
);
create table if not exists public.potm_nominees (
  round_id uuid not null references public.potm_rounds(id) on delete cascade,
  player_id text not null,
  score numeric not null,
  detail jsonb not null default '{}'::jsonb,
  primary key (round_id, player_id)
);
create table if not exists public.potm_votes (
  id bigint generated always as identity primary key,
  round_id uuid not null references public.potm_rounds(id) on delete cascade,
  player_id text not null,
  user_id uuid,
  session_id text,
  created_at timestamptz not null default now()
);
create unique index if not exists potm_votes_user_once on public.potm_votes(round_id, user_id) where user_id is not null;
create unique index if not exists potm_votes_guest_once on public.potm_votes(round_id, session_id) where user_id is null;
alter table public.potm_rounds enable row level security;
alter table public.potm_nominees enable row level security;
alter table public.potm_votes enable row level security;

-- Shortlist the month's top 5 (at least 2 appearances) and open the fan vote.
create or replace function private.potm_open(p_tournament_id text, p_month date, p_hours int default 72)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare r public.potm_rounds; m date := date_trunc('month', p_month)::date;
begin
  select * into r from public.potm_rounds where tournament_id = p_tournament_id and month = m;
  if r.id is not null then return r.id; end if;
  if (select count(*) from private.season_player_totals(p_tournament_id, m, (m + interval '1 month - 1 day')::date) where apps >= 2) < 3 then return null; end if;
  insert into public.potm_rounds (tournament_id, month, voting_closes_at) values (p_tournament_id, m, now() + make_interval(hours => greatest(1, least(p_hours, 336)))) returning * into r;
  insert into public.potm_nominees (round_id, player_id, score, detail)
  select r.id, s.player_id, s.score, jsonb_build_object('apps', s.apps, 'goals', s.goals, 'assists', s.assists, 'clean_sheets', s.clean_sheets, 'motm', s.motm, 'rating', s.avg_rating, 'team', s.team, 'slot', s.slot)
  from private.season_player_totals(p_tournament_id, m, (m + interval '1 month - 1 day')::date) s where s.apps >= 2 order by s.score desc, s.goals desc limit 5;
  return r.id;
end $function$;

-- Winner: blend of stats rank and fan votes (organiser can override by publishing a chosen player).
create or replace function private.potm_publish(p_round_id uuid, p_player text default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare r public.potm_rounds; w text;
begin
  select * into r from public.potm_rounds where id = p_round_id for update;
  if r.id is null or r.status = 'published' then return; end if;
  w := coalesce(p_player, (
    with v as (select player_id, count(*) n from public.potm_votes where round_id = r.id group by 1),
    b as (select nm.player_id, nm.score, coalesce(v.n, 0) votes, max(nm.score) over () smax, min(nm.score) over () smin, max(coalesce(v.n, 0)) over () vmax
          from public.potm_nominees nm left join v on v.player_id = nm.player_id where nm.round_id = r.id)
    select player_id from b order by (r.stats_weight / 100.0) * case when smax = smin then 1 else (score - smin) / (smax - smin) end
      + (1 - r.stats_weight / 100.0) * case when vmax = 0 then 0 else votes::numeric / vmax end desc, score desc limit 1));
  if w is null or not exists (select 1 from public.potm_nominees where round_id = r.id and player_id = w) then raise exception 'Choose a nominee'; end if;
  update public.potm_rounds set status = 'published', winner_player_id = w, published_at = now(), voting_closes_at = least(coalesce(voting_closes_at, now()), now()) where id = r.id;
end $function$;

-- Daily: on the 1st-3rd, open last month's vote for active competitions; publish rounds whose vote has closed.
create or replace function private.potm_tick()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare x record; opened int := 0; published int := 0; last_month date := (date_trunc('month', now() at time zone 'Africa/Lagos') - interval '1 month')::date;
begin
  if extract(day from now() at time zone 'Africa/Lagos') <= 3 then
    for x in select m.tournament_id from public.matches m join public.tournaments t on t.id = m.tournament_id
             where t.totw_auto and lower(coalesce(t.sport, 'football')) = 'football' and m.match_date between last_month and (last_month + interval '1 month - 1 day')::date
               and lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time')
             group by 1 having count(*) >= 4 loop
      begin if private.potm_open(x.tournament_id, last_month) is not null then opened := opened + 1; end if; exception when others then null; end;
    end loop;
  end if;
  for x in select id from public.potm_rounds where status = 'voting' and voting_closes_at <= now() loop
    begin perform private.potm_publish(x.id); published := published + 1; exception when others then null; end;
  end loop;
  return jsonb_build_object('opened', opened, 'published', published);
end $function$;

create or replace function public.skor_awards_public(p_tournament_id text, p_session text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare t public.tournaments; r public.potm_rounds; mine text; open boolean;
begin
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  select * into r from public.potm_rounds where tournament_id = t.id order by (status = 'voting' and voting_closes_at > now()) desc, month desc limit 1;
  if r.id is not null then
    select player_id into mine from public.potm_votes v where v.round_id = r.id
      and ((auth.uid() is not null and v.user_id = auth.uid()) or (auth.uid() is null and p_session is not null and v.user_id is null and v.session_id = p_session));
  end if;
  open := r.status = 'voting' and coalesce(r.voting_closes_at > now(), false);
  return (with s as (select * from private.season_player_totals(t.id)),
  pick as (select * from s)
  select jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url),
    'season', jsonb_build_object(
      'golden_boot', (select jsonb_agg(x) from (select jsonb_build_object('player', private.totw_player(player_id), 'value', goals, 'label', goals || ' goals') x from s where goals > 0 order by goals desc, assists desc, apps limit 3) z),
      'playmaker', (select jsonb_agg(x) from (select jsonb_build_object('player', private.totw_player(player_id), 'value', assists, 'label', assists || ' assists') x from s where assists > 0 order by assists desc, goals desc limit 3) z),
      'golden_glove', (select jsonb_agg(x) from (select jsonb_build_object('player', private.totw_player(player_id), 'value', clean_sheets, 'label', clean_sheets || ' clean sheets') x from s where slot = 'GK' and clean_sheets > 0 order by clean_sheets desc, apps desc limit 3) z),
      'best_player', (select jsonb_agg(x) from (select jsonb_build_object('player', private.totw_player(player_id), 'value', score, 'label', coalesce(avg_rating::text || ' avg rating · ', '') || apps || ' apps') x from s where apps >= 3 order by score desc limit 3) z),
      'most_motm', (select jsonb_agg(x) from (select jsonb_build_object('player', private.totw_player(player_id), 'value', motm, 'label', motm || '× Man of the Match') x from s where motm > 0 order by motm desc, score desc limit 3) z),
      'fair_play', (select jsonb_agg(x) from (select jsonb_build_object('team', team, 'team_id', team_id, 'value', round((sum(yellows) + 3 * sum(reds))::numeric / greatest(1, max(apps)), 2), 'label', sum(yellows) || ' yellow · ' || sum(reds) || ' red') x
                      from s where team_id is not null group by team_id, team order by (sum(yellows) + 3 * sum(reds))::numeric / greatest(1, max(apps)) limit 3) z)),
    'potm', case when r.id is not null then jsonb_build_object('id', r.id, 'month', r.month, 'label', to_char(r.month, 'FMMonth YYYY'), 'status', r.status, 'open', open, 'closes_at', r.voting_closes_at,
       'my_vote', mine, 'total_votes', (select count(*) from public.potm_votes where round_id = r.id),
       'winner', case when r.status = 'published' then private.totw_player(r.winner_player_id) end,
       'nominees', (select jsonb_agg(private.totw_player(nm.player_id) || jsonb_build_object('score', nm.score, 'detail', nm.detail,
           'votes', case when mine is not null or not open then (select count(*) from public.potm_votes v where v.round_id = r.id and v.player_id = nm.player_id) end) order by nm.score desc)
         from public.potm_nominees nm where nm.round_id = r.id)) end,
    'past_winners', (select coalesce(jsonb_agg(jsonb_build_object('label', to_char(x.month, 'FMMonth YYYY'), 'player', private.totw_player(x.winner_player_id)) order by x.month desc), '[]'::jsonb)
                     from public.potm_rounds x where x.tournament_id = t.id and x.status = 'published')));
end $function$;

create or replace function public.skor_potm_vote(p_round_id uuid, p_player text, p_session text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r public.potm_rounds;
begin
  select * into r from public.potm_rounds where id = p_round_id;
  if r.id is null or r.status <> 'voting' or r.voting_closes_at <= now() then raise exception 'Voting has closed'; end if;
  if not exists (select 1 from public.potm_nominees where round_id = r.id and player_id = p_player) then raise exception 'Choose a nominee'; end if;
  if auth.uid() is null and coalesce(p_session, '') = '' then raise exception 'Sign in to vote'; end if;
  if auth.uid() is not null then
    insert into public.potm_votes (round_id, player_id, user_id, session_id) values (r.id, p_player, auth.uid(), left(p_session, 80))
    on conflict (round_id, user_id) where user_id is not null do update set player_id = excluded.player_id;
  else
    insert into public.potm_votes (round_id, player_id, user_id, session_id) values (r.id, p_player, null, left(p_session, 80))
    on conflict (round_id, session_id) where user_id is null do update set player_id = excluded.player_id;
  end if;
  return public.skor_awards_public(r.tournament_id, p_session);
end $function$;

-- Organiser: open a month by hand, or publish (optionally choosing the winner).
create or replace function public.skor_potm_manage(p_tournament_id text, p_action text, p_month date default null, p_player text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare rid uuid;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if p_action = 'open' then
    rid := private.potm_open(p_tournament_id, coalesce(p_month, (date_trunc('month', now()) - interval '1 month')::date));
    if rid is null then raise exception 'Not enough players with 2+ appearances that month'; end if;
  elsif p_action = 'publish' then
    select id into rid from public.potm_rounds where tournament_id = p_tournament_id and status = 'voting' order by month desc limit 1;
    if rid is null then raise exception 'No Player of the Month vote is open'; end if;
    perform private.potm_publish(rid, p_player);
  else raise exception 'Unknown action'; end if;
  return public.skor_awards_public(p_tournament_id, null);
end $function$;

-- Alerts for Player of the Month.
create or replace function private.trg_alert_potm()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments; tp public.tournament_players;
begin
  select * into t from public.tournaments where id = new.tournament_id;
  if tg_op = 'INSERT' and new.status = 'voting' then
    perform private.skor_fan_notify(private.tournament_follower_ids(new.tournament_id), 'potm_voting', 'Vote Player of the Month',
      coalesce(t.name, '') || ' · ' || to_char(new.month, 'FMMonth') || '. Five nominees, one winner.', '/awards/' || new.tournament_id, 'potm-voting:' || new.id, 'awards', new.id::text);
  elsif tg_op = 'UPDATE' and new.status = 'published' and old.status <> 'published' then
    select * into tp from public.tournament_players where id = new.winner_player_id;
    perform private.skor_fan_notify(private.tournament_follower_ids(new.tournament_id), 'potm_published', 'Player of the Month: ' || coalesce(tp.display_name, ''),
      coalesce(t.name, '') || ' · ' || to_char(new.month, 'FMMonth YYYY') || '.', '/awards/' || new.tournament_id, 'potm-published:' || new.id, 'awards', new.id::text);
    if private.player_account_id(tp) is not null then
      perform private.skor_fan_notify(array[private.player_account_id(tp)], 'potm_selected', 'You are Player of the Month!',
        coalesce(t.name, '') || ' · ' || to_char(new.month, 'FMMonth YYYY') || '. Share it with your fans.', '/awards/' || new.tournament_id, 'potm-selected:' || new.id, 'awards', new.id::text);
    end if;
  end if;
  return null;
end $function$;
drop trigger if exists trg_alert_potm on public.potm_rounds;
create trigger trg_alert_potm after insert or update of status on public.potm_rounds for each row execute function private.trg_alert_potm();

-- ===================== 18. Accumulators =====================

create table if not exists public.prediction_accas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  picks jsonb not null,            -- [{ "match_id": "...", "pick": "home"|"draw"|"away" }]
  legs int not null check (legs between 2 and 6),
  status text not null default 'pending' check (status in ('pending', 'won', 'lost', 'void')),
  points int not null default 0,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists prediction_accas_user_idx on public.prediction_accas(user_id, created_at desc);
create index if not exists prediction_accas_picks_idx on public.prediction_accas using gin (picks jsonb_path_ops);
alter table public.prediction_accas enable row level security;

-- All legs right: legs x 3 x (1 + 0.5 per extra leg) -> 2 legs 9, 3 legs 18, 4 legs 30, 5 legs 45, 6 legs 63. A miss scores 0.
create or replace function private.acca_points(p_legs int)
returns int language sql immutable set search_path to '' as $function$ select (p_legs * 3 * (1 + 0.5 * (p_legs - 1)))::int $function$;

create or replace function public.skor_save_acca(p_picks jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare legs int; a public.prediction_accas; x record;
begin
  if auth.uid() is null then raise exception 'Sign in to build an accumulator' using errcode = '42501'; end if;
  if jsonb_typeof(p_picks) <> 'array' then raise exception 'Choose your matches'; end if;
  select count(*) into legs from jsonb_array_elements(p_picks) e;
  if legs <> (select count(distinct e->>'match_id') from jsonb_array_elements(p_picks) e) then raise exception 'Each match can only appear once'; end if;
  if legs not between 2 and 6 then raise exception 'An accumulator has 2 to 6 matches'; end if;
  for x in select e->>'match_id' mid, e->>'pick' pk from jsonb_array_elements(p_picks) e loop
    if x.pk not in ('home', 'draw', 'away') then raise exception 'Pick home, draw or away'; end if;
    if not exists (select 1 from public.matches m where m.id = x.mid and m.waug_event_id is null
                   and lower(coalesce(m.status, 'scheduled')) in ('scheduled', 'upcoming') and coalesce(private.match_kickoff_at(m) > now(), false)) then
      raise exception 'One of the matches has already started or is not open';
    end if;
  end loop;
  if (select count(*) from public.prediction_accas where user_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then raise exception 'You can place up to 5 accumulators a day'; end if;
  insert into public.prediction_accas (user_id, picks, legs) values (auth.uid(), p_picks, legs) returning * into a;
  return to_jsonb(a) || jsonb_build_object('potential', private.acca_points(legs));
end $function$;

create or replace function private.settle_accas_for_match(p_match_id text)
returns int language plpgsql security definer set search_path to '' as $function$
declare a public.prediction_accas; leg record; decided int; correct int; voided int; lost boolean; n int := 0; result text; m public.matches;
begin
  for a in select * from public.prediction_accas where status = 'pending' and picks @> jsonb_build_array(jsonb_build_object('match_id', p_match_id)) for update loop
    decided := 0; correct := 0; voided := 0; lost := false;
    for leg in select e->>'match_id' mid, e->>'pick' pk from jsonb_array_elements(a.picks) e loop
      select * into m from public.matches where id = leg.mid;
      if lower(coalesce(m.status, '')) in ('cancelled', 'postponed', 'abandoned') then voided := voided + 1;
      elsif lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time') then
        decided := decided + 1;
        result := case when m.home_score > m.away_score then 'home' when m.away_score > m.home_score then 'away' else 'draw' end;
        if result = leg.pk then correct := correct + 1; else lost := true; end if;
      end if;
    end loop;
    if lost then
      update public.prediction_accas set status = 'lost', points = 0, settled_at = now() where id = a.id; n := n + 1;
      perform private.skor_fan_notify(array[a.user_id], 'acca_lost', 'Accumulator lost', correct || ' of ' || a.legs || ' legs right. Build another one.', '/predict?tab=acca', 'acca-done:' || a.id, 'acca', a.id::text);
    elsif decided + voided = a.legs then
      if a.legs - voided < 2 then update public.prediction_accas set status = 'void', points = 0, settled_at = now() where id = a.id;
      else
        update public.prediction_accas set status = 'won', points = private.acca_points(a.legs - voided), settled_at = now() where id = a.id;
        perform private.skor_fan_notify(array[a.user_id], 'acca_won', 'Accumulator won! +' || private.acca_points(a.legs - voided) || ' points', 'All ' || (a.legs - voided) || ' legs landed.', '/predict?tab=acca', 'acca-done:' || a.id, 'acca', a.id::text);
      end if;
      n := n + 1;
    end if;
  end loop;
  return n;
end $function$;

create or replace function private.trg_settle_accas()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if lower(coalesce(new.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned') then
    perform private.settle_accas_for_match(new.id);
  end if;
  return null;
exception when others then raise warning 'settle_accas(%): %', new.id, sqlerrm; return null;
end $function$;
drop trigger if exists trg_settle_accas on public.matches;
create trigger trg_settle_accas after update of status, home_score, away_score on public.matches for each row execute function private.trg_settle_accas();

create or replace function public.skor_my_accas()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object('potential', private.acca_points(a.legs),
    'legs_detail', (select jsonb_agg(jsonb_build_object('match_id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time,
        'status', m.status, 'score', case when m.home_score is not null and lower(coalesce(m.status, '')) not in ('scheduled', 'upcoming') then m.home_score || '-' || m.away_score end, 'pick', e->>'pick',
        'result', case when lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time') then case when m.home_score > m.away_score then 'home' when m.away_score > m.home_score then 'away' else 'draw' end end))
      from jsonb_array_elements(a.picks) e join public.matches m on m.id = e->>'match_id')) order by a.created_at desc), '[]'::jsonb)
  from (select * from public.prediction_accas where user_id = auth.uid() order by created_at desc limit 30) a;
$function$;

-- Leaderboard now counts accumulator points too.
create or replace function public.skor_prediction_leaderboard(p_tournament_id text default null, p_period text default 'all',
  p_league uuid default null, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare lg public.prediction_leagues; since date;
begin
  if p_league is not null then
    select * into lg from public.prediction_leagues where id = p_league;
    if lg.id is null then raise exception 'League not found'; end if;
    if auth.uid() is null or not exists (select 1 from public.prediction_league_members where league_id = lg.id and user_id = auth.uid()) then
      raise exception 'Join this league to see its table' using errcode = '42501';
    end if;
    p_tournament_id := coalesce(p_tournament_id, lg.tournament_id);
  end if;
  since := case p_period when 'week' then date_trunc('week', (now() at time zone 'Africa/Lagos'))::date
                         when 'month' then date_trunc('month', (now() at time zone 'Africa/Lagos'))::date
                         when 'season' then date_trunc('year', (now() at time zone 'Africa/Lagos'))::date end;
  return (with base as (
      select f.user_id, f.points_awarded, f.actual_outcome, f.predicted_outcome, f.actual_payload, f.is_settled, 0 acca
      from public.fan_predictions f left join public.matches m on m.id = f.match_id
      where f.pick_format is null and f.user_id not like 'guest:%'
        and (p_tournament_id is null or f.tournament_id = p_tournament_id)
        and (since is null or coalesce(m.match_date, f.created_at::date) >= since)
        and (lg.id is null or f.user_id in (select pm.user_id::text from public.prediction_league_members pm where pm.league_id = lg.id))
      union all
      select a.user_id::text, a.points, null, null, null, true, 1 from public.prediction_accas a
      where a.status = 'won' and (since is null or a.settled_at::date >= since)
        and (p_tournament_id is null or exists (select 1 from jsonb_array_elements(a.picks) e join public.matches m on m.id = e->>'match_id' where m.tournament_id = p_tournament_id))
        and (lg.id is null or a.user_id in (select pm.user_id from public.prediction_league_members pm where pm.league_id = lg.id))
    ), agg as (
      select user_id, coalesce(sum(points_awarded) filter (where is_settled), 0)::int points, count(*) filter (where acca = 0)::int picks,
        count(*) filter (where is_settled and acca = 0 and actual_outcome <> 'void')::int settled,
        count(*) filter (where is_settled and acca = 0 and actual_outcome = predicted_outcome)::int correct,
        count(*) filter (where is_settled and acca = 0 and actual_payload->'items' @> '[{"key":"exact"}]')::int exact,
        count(*) filter (where acca = 1)::int accas_won
      from base group by user_id
    ), ranked as (select a.*, rank() over (order by points desc, exact desc, correct desc) pos from agg a)
    select jsonb_build_object(
      'period', coalesce(p_period, 'all'), 'league', case when lg.id is not null then jsonb_build_object('id', lg.id, 'name', lg.name, 'code', lg.code) end,
      'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', pos, 'name', private.predictor_name(user_id), 'points', points, 'picks', picks,
                  'correct', correct, 'exact', exact, 'accas_won', accas_won, 'accuracy', case when settled > 0 then round(100.0 * correct / settled) else 0 end,
                  'me', auth.uid() is not null and user_id = auth.uid()::text) order by pos, user_id)
                from (select * from ranked order by pos limit greatest(1, least(coalesce(p_limit, 50), 200))) x), '[]'::jsonb),
      'me', (select jsonb_build_object('rank', pos, 'points', points, 'picks', picks, 'correct', correct, 'exact', exact,
                  'accuracy', case when settled > 0 then round(100.0 * correct / settled) else 0 end) from ranked where auth.uid() is not null and user_id = auth.uid()::text),
      'players', (select count(*) from agg)));
end $function$;

-- ===================== 15. Head-to-head challenges =====================

create table if not exists public.h2h_challenges (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  kind text not null check (kind in ('predict', 'fantasy')),
  tournament_id text references public.tournaments(id) on delete cascade,
  week_start date not null,
  creator_id uuid not null,
  opponent_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists h2h_user_idx on public.h2h_challenges(creator_id, opponent_id);
alter table public.h2h_challenges enable row level security;

create or replace function private.h2h_score(c public.h2h_challenges, p_user uuid)
returns int language sql stable security definer set search_path to '' as $function$
  select case when p_user is null then 0
    when c.kind = 'predict' then coalesce((
      select sum(f.points_awarded) from public.fan_predictions f join public.matches m on m.id = f.match_id
      where f.user_id = p_user::text and f.pick_format is null and f.is_settled and m.match_date between c.week_start and c.week_start + 6
        and (c.tournament_id is null or f.tournament_id = c.tournament_id)), 0)
      + coalesce((select sum(a.points) from public.prediction_accas a where a.user_id = p_user and a.status = 'won' and a.settled_at::date between c.week_start and c.week_start + 6), 0)
    else coalesce((
      select sum(s.pts) from private.fantasy_team_scores(c.tournament_id) s join public.fantasy_teams ft on ft.id = s.team_id
      where ft.user_id = p_user and s.round_no in (select distinct private.fantasy_round_no(m) from public.matches m
            where m.tournament_id = c.tournament_id and m.match_date between c.week_start and c.week_start + 6)), 0) end::int;
$function$;

create or replace function private.h2h_row(c public.h2h_challenges)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('id', c.id, 'code', c.code, 'kind', c.kind, 'week_start', c.week_start, 'week_end', c.week_start + 6,
    'tournament', (select jsonb_build_object('id', t.id, 'name', t.name) from public.tournaments t where t.id = c.tournament_id),
    'creator', private.predictor_name(c.creator_id::text), 'opponent', case when c.opponent_id is not null then private.predictor_name(c.opponent_id::text) end,
    'creator_points', private.h2h_score(c, c.creator_id), 'opponent_points', private.h2h_score(c, c.opponent_id),
    'finished', (now() at time zone 'Africa/Lagos')::date > c.week_start + 6, 'mine', auth.uid() in (c.creator_id, c.opponent_id),
    'i_am', case when auth.uid() = c.creator_id then 'creator' when auth.uid() = c.opponent_id then 'opponent' end);
$function$;

create or replace function public.skor_h2h_create(p_kind text, p_tournament_id text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare c public.h2h_challenges;
begin
  if auth.uid() is null then raise exception 'Sign in to challenge a friend' using errcode = '42501'; end if;
  if p_kind not in ('predict', 'fantasy') then raise exception 'Choose Predict or Fantasy'; end if;
  if p_kind = 'fantasy' and (p_tournament_id is null or not exists (select 1 from public.fantasy_teams where tournament_id = p_tournament_id and user_id = auth.uid())) then
    raise exception 'Build your fantasy team in that competition first'; end if;
  if (select count(*) from public.h2h_challenges where creator_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then raise exception 'Up to 10 challenges a day'; end if;
  insert into public.h2h_challenges (kind, tournament_id, week_start, creator_id)
  values (p_kind, nullif(p_tournament_id, ''), date_trunc('week', now() at time zone 'Africa/Lagos')::date, auth.uid()) returning * into c;
  return private.h2h_row(c);
end $function$;

create or replace function public.skor_h2h_accept(p_code text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare c public.h2h_challenges;
begin
  if auth.uid() is null then raise exception 'Sign in to accept the challenge' using errcode = '42501'; end if;
  select * into c from public.h2h_challenges where code = upper(trim(coalesce(p_code, ''))) for update;
  if c.id is null then raise exception 'No challenge has that code'; end if;
  if c.creator_id = auth.uid() then raise exception 'You cannot accept your own challenge'; end if;
  if c.opponent_id is not null and c.opponent_id <> auth.uid() then raise exception 'Someone has already accepted this challenge'; end if;
  if (now() at time zone 'Africa/Lagos')::date > c.week_start + 6 then raise exception 'This challenge week is over'; end if;
  update public.h2h_challenges set opponent_id = auth.uid() where id = c.id returning * into c;
  perform private.skor_fan_notify(array[c.creator_id], 'h2h_accepted', private.predictor_name(auth.uid()::text) || ' accepted your challenge',
    case c.kind when 'predict' then 'Predict' else 'Fantasy' end || ' head-to-head this week. May the best fan win.', '/predict?tab=h2h', 'h2h-accepted:' || c.id, 'h2h', c.id::text);
  return private.h2h_row(c);
end $function$;

create or replace function public.skor_h2h_view(p_code text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select private.h2h_row(c) from public.h2h_challenges c where c.code = upper(trim(coalesce(p_code, '')));
$function$;

create or replace function public.skor_h2h_mine()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(private.h2h_row(c) order by c.created_at desc), '[]'::jsonb)
  from (select * from public.h2h_challenges where auth.uid() in (creator_id, opponent_id) order by created_at desc limit 30) c;
$function$;

-- ===================== 16. Sponsored engagement =====================

create table if not exists public.engagement_sponsors (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  feature text not null check (feature in ('all', 'predict', 'fantasy', 'totw', 'fan_motm', 'awards', 'polls', 'banter', 'checkin')),
  sponsor_name text not null check (length(trim(sponsor_name)) between 2 and 80),
  logo_url text,
  link_url text,
  tagline text,
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  impressions bigint not null default 0,
  clicks bigint not null default 0,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists engagement_sponsors_lookup on public.engagement_sponsors(tournament_id, feature, active);
alter table public.engagement_sponsors enable row level security;

-- Public: the active sponsor for a feature (feature-specific first, then "all"). Counts an impression.
create or replace function public.skor_engagement_sponsor(p_tournament_id text, p_feature text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare s public.engagement_sponsors;
begin
  select * into s from public.engagement_sponsors where tournament_id = p_tournament_id and active and feature in (p_feature, 'all')
    and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
  order by (feature = p_feature) desc, created_at desc limit 1;
  if s.id is null then return null; end if;
  update public.engagement_sponsors set impressions = impressions + 1 where id = s.id;
  return jsonb_build_object('id', s.id, 'name', s.sponsor_name, 'logo_url', s.logo_url, 'link_url', s.link_url, 'tagline', s.tagline, 'feature', s.feature);
end $function$;

create or replace function public.skor_engagement_sponsor_click(p_id uuid)
returns void language sql security definer set search_path to '' as $function$
  update public.engagement_sponsors set clicks = clicks + 1 where id = p_id;
$function$;

create or replace function public.skor_engagement_sponsors_admin(p_tournament_id text, p_action text default 'list', p_row jsonb default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare url text;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if p_action = 'save' then
    url := nullif(trim(p_row->>'link_url'), '');
    if url is not null and url !~* '^https?://' then url := 'https://' || url; end if;
    if p_row ? 'id' and nullif(p_row->>'id', '') is not null then
      update public.engagement_sponsors set feature = coalesce(p_row->>'feature', feature), sponsor_name = coalesce(nullif(trim(p_row->>'sponsor_name'), ''), sponsor_name),
        logo_url = nullif(trim(p_row->>'logo_url'), ''), link_url = url, tagline = left(nullif(trim(p_row->>'tagline'), ''), 120),
        active = coalesce((p_row->>'active')::boolean, active), starts_at = nullif(p_row->>'starts_at', '')::timestamptz, ends_at = nullif(p_row->>'ends_at', '')::timestamptz
      where id = (p_row->>'id')::uuid and tournament_id = p_tournament_id;
    else
      insert into public.engagement_sponsors (tournament_id, feature, sponsor_name, logo_url, link_url, tagline, active, starts_at, ends_at, created_by)
      values (p_tournament_id, coalesce(p_row->>'feature', 'all'), trim(p_row->>'sponsor_name'), nullif(trim(p_row->>'logo_url'), ''), url,
              left(nullif(trim(p_row->>'tagline'), ''), 120), coalesce((p_row->>'active')::boolean, true), nullif(p_row->>'starts_at', '')::timestamptz, nullif(p_row->>'ends_at', '')::timestamptz, auth.uid());
    end if;
  elsif p_action = 'delete' then
    delete from public.engagement_sponsors where id = (p_row->>'id')::uuid and tournament_id = p_tournament_id;
  end if;
  return coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc) from public.engagement_sponsors s where s.tournament_id = p_tournament_id), '[]'::jsonb);
end $function$;

-- ===================== 17. Video highlights =====================

create table if not exists public.match_highlights (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  event_id text,
  minute int,
  title text not null check (length(trim(title)) between 2 and 120),
  url text not null check (url ~* '^https://'),
  provider text not null default 'link',
  added_by uuid,
  status text not null default 'visible' check (status in ('visible', 'hidden')),
  views int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists match_highlights_match_idx on public.match_highlights(match_id, status);
create index if not exists match_highlights_tournament_idx on public.match_highlights(tournament_id, created_at desc);
alter table public.match_highlights enable row level security;

create or replace function private.can_add_highlight(m public.matches)
returns boolean language sql stable security definer set search_path to '' as $function$
  select auth.uid() is not null and (private.can_manage_tournament(m.tournament_id) or private.can_manage_match(m.id)
    or (m.home_team_id is not null and private.can_manage_team(m.home_team_id)) or (m.away_team_id is not null and private.can_manage_team(m.away_team_id)));
$function$;

create or replace function public.skor_add_highlight(p_match text, p_url text, p_title text, p_event_id text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; e public.match_events; prov text; u text := trim(coalesce(p_url, ''));
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if not private.can_add_highlight(m) then raise exception 'Only the organiser or the two clubs can add highlights' using errcode = '42501'; end if;
  if u !~* '^https://' then raise exception 'Paste a full https:// link'; end if;
  prov := case when u ~* '(youtube\.com|youtu\.be)' then 'youtube' when u ~* 'tiktok\.com' then 'tiktok' when u ~* 'instagram\.com' then 'instagram'
               when u ~* '(facebook\.com|fb\.watch)' then 'facebook' when u ~* '\.(mp4|webm|mov)(\?|$)' then 'video' else 'link' end;
  if p_event_id is not null then select * into e from public.match_events where id = p_event_id and match_id = m.id; end if;
  insert into public.match_highlights (match_id, tournament_id, event_id, minute, title, url, provider, added_by)
  values (m.id, m.tournament_id, e.id, e.minute, left(trim(coalesce(nullif(p_title, ''), case when e.id is not null then initcap(replace(e.event_type, '_', ' ')) || coalesce(' · ' || e.player_name, '') else 'Highlights' end)), 120), u, prov, auth.uid());
  return public.skor_match_highlights(m.id);
end $function$;

create or replace function public.skor_remove_highlight(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $function$
declare h public.match_highlights; m public.matches;
begin
  select * into h from public.match_highlights where id = p_id;
  if h.id is null then return; end if;
  select * into m from public.matches where id = h.match_id;
  if not (private.can_add_highlight(m) or h.added_by = auth.uid()) then raise exception 'Not allowed' using errcode = '42501'; end if;
  delete from public.match_highlights where id = h.id;
end $function$;

create or replace function public.skor_match_highlights(p_match text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('can_add', (select private.can_add_highlight(m) from public.matches m where m.id = p_match),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'title', h.title, 'url', h.url, 'provider', h.provider, 'minute', h.minute, 'event_id', h.event_id, 'created_at', h.created_at)
                       order by h.minute nulls last, h.created_at) from public.match_highlights h where h.match_id = p_match and h.status = 'visible'), '[]'::jsonb));
$function$;

create or replace function public.skor_competition_highlights(p_tournament_id text, p_limit int default 12)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('id', h.id, 'title', h.title, 'url', h.url, 'provider', h.provider, 'minute', h.minute, 'match_id', m.id,
      'match', m.home_team_name || ' ' || coalesce(m.home_score::text, '') || '-' || coalesce(m.away_score::text, '') || ' ' || m.away_team_name, 'date', m.match_date) x
    from public.match_highlights h join public.matches m on m.id = h.match_id
    where h.tournament_id = p_tournament_id and h.status = 'visible' order by h.created_at desc limit greatest(1, least(coalesce(p_limit, 12), 50))) z;
$function$;

-- ===================== 12. Fan profile, XP and badges =====================

create or replace function public.skor_fan_profile(p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare u uuid := coalesce(p_user, auth.uid()); s jsonb; xp int; badges jsonb := '[]'::jsonb;
begin
  if u is null then raise exception 'Sign in to see your fan profile' using errcode = '42501'; end if;
  select jsonb_build_object(
    'predictions', (select count(*) from public.fan_predictions where user_id = u::text and pick_format is null),
    'prediction_points', coalesce((select sum(points_awarded) from public.fan_predictions where user_id = u::text and pick_format is null and is_settled), 0)
                         + coalesce((select sum(points) from public.prediction_accas where user_id = u and status = 'won'), 0),
    'exact_scores', (select count(*) from public.fan_predictions where user_id = u::text and pick_format is null and is_settled and actual_payload->'items' @> '[{"key":"exact"}]'),
    'accas_won', (select count(*) from public.prediction_accas where user_id = u and status = 'won'),
    'fantasy_teams', (select count(*) from public.fantasy_teams where user_id = u),
    'checkins', (select count(*) from public.fan_match_checkins where user_id = u),
    'banter_posts', (select count(*) from public.banter_messages where user_id = u and status = 'visible'),
    'reactions_received', (select count(*) from public.banter_reactions r join public.banter_messages b on b.id = r.message_id where b.user_id = u),
    'votes', (select count(*) from public.fan_motm_votes where user_id = u) + (select count(*) from public.totw_votes where user_id = u)
             + (select count(*) from public.potm_votes where user_id = u) + (select count(*) from public.poll_votes where user_id = u::text),
    'h2h_played', (select count(*) from public.h2h_challenges where opponent_id is not null and u in (creator_id, opponent_id)),
    'follows', (select count(*) from public.entity_follows where user_id = u::text)) into s;
  xp := greatest(0, (s->>'prediction_points')::int) + 20 * (s->>'checkins')::int + 3 * (s->>'votes')::int + 2 * (s->>'banter_posts')::int
        + 25 * (s->>'fantasy_teams')::int + 10 * (s->>'h2h_played')::int;
  if (s->>'predictions')::int >= 1 then badges := badges || jsonb_build_object('key', 'first_pick', 'label', 'First prediction'); end if;
  if (s->>'exact_scores')::int >= 1 then badges := badges || jsonb_build_object('key', 'exact', 'label', 'Called it exactly'); end if;
  if (s->>'exact_scores')::int >= 5 then badges := badges || jsonb_build_object('key', 'oracle', 'label', 'Oracle (5 exact scores)'); end if;
  if (s->>'accas_won')::int >= 1 then badges := badges || jsonb_build_object('key', 'acca', 'label', 'Acca king'); end if;
  if (s->>'fantasy_teams')::int >= 1 then badges := badges || jsonb_build_object('key', 'manager', 'label', 'Fantasy manager'); end if;
  if (s->>'checkins')::int >= 1 then badges := badges || jsonb_build_object('key', 'was_there', 'label', 'I was there'); end if;
  if (s->>'checkins')::int >= 5 then badges := badges || jsonb_build_object('key', 'loyal', 'label', 'Loyal fan (5 matches)'); end if;
  if (s->>'checkins')::int >= 10 then badges := badges || jsonb_build_object('key', 'regular', 'label', 'Regular (10 matches)'); end if;
  if (s->>'banter_posts')::int >= 25 then badges := badges || jsonb_build_object('key', 'banter', 'label', 'Banter legend'); end if;
  if (s->>'votes')::int >= 10 then badges := badges || jsonb_build_object('key', 'voter', 'label', 'Voice of the fans'); end if;
  if (s->>'h2h_played')::int >= 1 then badges := badges || jsonb_build_object('key', 'rival', 'label', 'Rivalry started'); end if;
  return jsonb_build_object('name', private.predictor_name(u::text), 'me', u = auth.uid(), 'stats', s, 'xp', xp,
    'level', floor(sqrt(xp / 10.0))::int + 1, 'next_level_xp', ((floor(sqrt(xp / 10.0))::int + 1) ^ 2 * 10)::int, 'badges', badges);
end $function$;

-- ===================== 13. Personal feed =====================

create or replace function public.skor_my_feed(p_limit int default 40)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare u text := auth.uid()::text;
begin
  if u is null then raise exception 'Sign in to see your feed' using errcode = '42501'; end if;
  return (with
    f_t as (select entity_id id from public.entity_follows where user_id = u and entity_type = 'tournament'
            union select tournament_id from public.tournament_followers where user_id = u and tournament_id is not null),
    f_c as (select entity_id id from public.entity_follows where user_id = u and entity_type = 'club' union select club_id from public.club_followers where user_id = u),
    f_p as (select entity_id id from public.entity_follows where user_id = u and entity_type = 'player' union select player_id from public.player_followers where user_id = u),
    f_team as (select t.id from public.teams t where t.club_id in (select id from f_c)),
    mm as (select m.* from public.matches m where m.match_date between current_date - 14 and current_date + 7 and m.waug_event_id is null
           and (m.tournament_id in (select id from f_t) or m.home_team_id in (select id from f_team) or m.away_team_id in (select id from f_team))),
    items as (
      select m.match_date::timestamptz + coalesce(nullif(substring(m.match_time from '^\d{1,2}:\d{2}'), '')::time, '12:00') at_ts,
        jsonb_build_object('type', case when lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time') then 'result'
                                       when lower(coalesce(m.status, '')) in ('scheduled', 'upcoming') then 'fixture' else 'live' end,
          'match_id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status,
          'date', m.match_date, 'time', m.match_time, 'competition', (select name from public.tournaments where id = m.tournament_id)) j
      from mm m where lower(coalesce(m.status, '')) not in ('cancelled', 'postponed')
      union all
      select e.created_at, jsonb_build_object('type', 'goal', 'match_id', e.match_id, 'player', e.player_name, 'minute', e.minute,
        'match', m.home_team_name || ' v ' || m.away_team_name, 'profile_id', tp.profile_id)
      from public.match_events e join public.tournament_players tp on tp.id = e.player_id join public.matches m on m.id = e.match_id
      where tp.profile_id in (select id from f_p) and lower(e.event_type) in ('goal', 'penalty_goal') and e.created_at > now() - interval '14 days'
        and lower(coalesce(e.status, 'confirmed')) not in ('rejected', 'deleted', 'void')
      union all
      select r.published_at, jsonb_build_object('type', 'totw', 'tournament_id', r.tournament_id, 'round_no', r.round_no, 'label', r.label,
        'competition', (select name from public.tournaments where id = r.tournament_id))
      from public.totw_rounds r where r.status = 'published' and r.published_at > now() - interval '14 days' and r.tournament_id in (select id from f_t)
      union all
      select p.published_at, jsonb_build_object('type', 'potm', 'tournament_id', p.tournament_id, 'label', to_char(p.month, 'FMMonth'),
        'player', (select display_name from public.tournament_players where id = p.winner_player_id))
      from public.potm_rounds p where p.status = 'published' and p.published_at > now() - interval '30 days' and p.tournament_id in (select id from f_t)
      union all
      select h.created_at, jsonb_build_object('type', 'highlight', 'match_id', h.match_id, 'title', h.title, 'url', h.url, 'provider', h.provider)
      from public.match_highlights h where h.status = 'visible' and h.created_at > now() - interval '14 days' and h.match_id in (select id from mm)
    )
    select jsonb_build_object(
      'following', jsonb_build_object('competitions', (select count(*) from f_t), 'clubs', (select count(*) from f_c), 'players', (select count(*) from f_p)),
      'items', coalesce((select jsonb_agg(j || jsonb_build_object('at', at_ts) order by at_ts desc) from (select * from items order by at_ts desc limit greatest(1, least(coalesce(p_limit, 40), 100))) z), '[]'::jsonb)));
end $function$;

-- ===================== 14. Weekly recap (Mondays) =====================

create or replace function private.weekly_recap_tick()
returns int language plpgsql security definer set search_path to '' as $function$
declare x record; wk date := (date_trunc('week', now() at time zone 'Africa/Lagos') - interval '7 days')::date; n int := 0; body text; pts int; fant int; res text;
begin
  for x in
    select distinct u from (
      select private.as_uuid(user_id) u from public.fan_predictions where created_at > now() - interval '21 days'
      union select user_id from public.fantasy_teams
      union select private.as_uuid(user_id) from public.entity_follows where entity_type in ('club', 'tournament')) z where u is not null
  loop
    select coalesce(sum(f.points_awarded), 0) into pts from public.fan_predictions f join public.matches m on m.id = f.match_id
      where f.user_id = x.u::text and f.is_settled and m.match_date between wk and wk + 6;
    select coalesce(sum(s.pts), 0) into fant from public.fantasy_teams ft, lateral private.fantasy_team_scores(ft.tournament_id) s
      where ft.user_id = x.u and s.team_id = ft.id and s.round_no in (select distinct private.fantasy_round_no(m) from public.matches m where m.tournament_id = ft.tournament_id and m.match_date between wk and wk + 6);
    select string_agg(m.home_team_name || ' ' || m.home_score || '-' || m.away_score || ' ' || m.away_team_name, ' · ') into res from (
      select m.* from public.matches m join public.teams t on t.id in (m.home_team_id, m.away_team_id)
      where t.club_id in (select entity_id from public.entity_follows where user_id = x.u::text and entity_type = 'club' union select club_id from public.club_followers where user_id = x.u::text)
        and m.match_date between wk and wk + 6 and lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time') order by m.match_date limit 3) m;
    if pts = 0 and fant = 0 and res is null then continue; end if;
    body := concat_ws(' · ', case when pts <> 0 then 'Predict: ' || pts || ' pts' end, case when fant <> 0 then 'Fantasy: ' || fant || ' pts' end, res);
    perform private.skor_fan_notify(array[x.u], 'weekly_recap', 'Your SKOR week', body, '/fan', 'weekly-recap:' || wk || ':' || x.u, 'recap', wk::text);
    n := n + 1;
  end loop;
  return n;
end $function$;

-- ===================== Grants and schedules =====================

revoke all on function private.season_player_totals(text, date, date), private.potm_open(text, date, int), private.potm_publish(uuid, text), private.potm_tick(),
  private.acca_points(int), private.settle_accas_for_match(text), private.h2h_score(public.h2h_challenges, uuid), private.h2h_row(public.h2h_challenges),
  private.can_add_highlight(public.matches), private.weekly_recap_tick() from public, anon, authenticated;
grant execute on function public.skor_awards_public(text, text), public.skor_potm_vote(uuid, text, text), public.skor_engagement_sponsor(text, text),
  public.skor_engagement_sponsor_click(uuid), public.skor_match_highlights(text), public.skor_competition_highlights(text, int), public.skor_h2h_view(text) to anon, authenticated;
grant execute on function public.skor_potm_manage(text, text, date, text), public.skor_save_acca(jsonb), public.skor_my_accas(), public.skor_h2h_create(text, text),
  public.skor_h2h_accept(text), public.skor_h2h_mine(), public.skor_engagement_sponsors_admin(text, text, jsonb), public.skor_add_highlight(text, text, text, text),
  public.skor_remove_highlight(uuid), public.skor_fan_profile(uuid), public.skor_my_feed(int) to authenticated;
revoke execute on function public.skor_potm_manage(text, text, date, text), public.skor_save_acca(jsonb), public.skor_my_accas(), public.skor_h2h_create(text, text),
  public.skor_h2h_accept(text), public.skor_h2h_mine(), public.skor_engagement_sponsors_admin(text, text, jsonb), public.skor_add_highlight(text, text, text, text),
  public.skor_remove_highlight(uuid), public.skor_fan_profile(uuid), public.skor_my_feed(int) from anon;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-potm-daily') then perform cron.unschedule('skor-potm-daily'); end if;
  perform cron.schedule('skor-potm-daily', '7 8 * * *', 'select private.potm_tick()');
  if exists (select 1 from cron.job where jobname = 'skor-weekly-recap') then perform cron.unschedule('skor-weekly-recap'); end if;
  perform cron.schedule('skor-weekly-recap', '41 7 * * 1', 'select private.weekly_recap_tick()');
end $$;

-- Competitions where the signed-in fan has a fantasy team (for Fantasy head-to-heads).
create or replace function public.skor_my_fantasy_competitions()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'team', ft.name) order by ft.updated_at desc), '[]'::jsonb)
  from public.fantasy_teams ft join public.tournaments t on t.id = ft.tournament_id where ft.user_id = auth.uid();
$function$;
grant execute on function public.skor_my_fantasy_competitions() to authenticated;
revoke execute on function public.skor_my_fantasy_competitions() from anon;
