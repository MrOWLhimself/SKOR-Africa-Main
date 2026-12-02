-- Social cards automation and marketing:
--  1. Auto-send at full time: a completed match queues a card job; an organiser's device that has SKOR open makes and
--     sends the cards (cards are drawn on the device, not on the server).
--  2. Player match cards and 3. milestones (hat-tricks, goal milestones) per match; Team of the Week.
--  4. Season recaps for players and clubs.
--  6. Attribution of sign-ups and new competitions to the cards that brought them, rewards and the ambassador board.
--  7. Card sponsor per competition.

alter table public.share_cards drop constraint if exists share_cards_kind_check;
alter table public.share_cards add constraint share_cards_kind_check check (kind in ('fixtures', 'fixture', 'result', 'motm', 'top_scorers', 'table', 'award', 'player',
  'player_match', 'milestone', 'team_of_week', 'recap_player', 'recap_club'));

-- ---------- Settings per competition (auto-send, audiences, channels, sponsor) ----------
create table if not exists public.share_card_settings (
  tournament_id text primary key references public.tournaments(id) on delete cascade,
  auto_full_time boolean not null default false,
  auto_player_cards boolean not null default true,
  auto_milestones boolean not null default true,
  audiences text[] not null default array['squads', 'clubs', 'followers'],
  channels text[] not null default array['email', 'telegram'],
  sponsor_name text, sponsor_logo_url text, sponsor_url text,
  updated_by uuid, updated_at timestamptz not null default now()
);
alter table public.share_card_settings enable row level security;
drop policy if exists share_card_settings_read on public.share_card_settings;
create policy share_card_settings_read on public.share_card_settings for select using (true);   -- sponsor is shown on public cards

-- ---------- Card jobs (auto-send at full time) ----------
create table if not exists public.share_card_jobs (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  match_id text not null,
  kind text not null default 'full_time',
  status text not null default 'pending' check (status in ('pending', 'claimed', 'done', 'failed', 'skipped')),
  run_after timestamptz not null default now() + interval '3 minutes',   -- time to confirm player of the match
  claimed_by uuid, claimed_at timestamptz, attempts integer not null default 0,
  result jsonb, error text,
  created_at timestamptz not null default now(),
  unique (match_id, kind)
);
create index if not exists share_card_jobs_pending_idx on public.share_card_jobs (status, run_after) where status in ('pending', 'claimed');
alter table public.share_card_jobs enable row level security;   -- accessed through the functions below only

create or replace function public.skor_card_settings(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'settings', coalesce((select to_jsonb(s) - 'updated_by' from public.share_card_settings s where s.tournament_id = p_tournament_id),
      jsonb_build_object('tournament_id', p_tournament_id, 'auto_full_time', false, 'auto_player_cards', true, 'auto_milestones', true,
        'audiences', array['squads', 'clubs', 'followers'], 'channels', array['email', 'telegram'])),
    'reach', (select jsonb_build_object('cards', count(*), 'views', coalesce(sum(views), 0), 'shares', coalesce(sum(shares), 0), 'downloads', coalesce(sum(downloads), 0), 'sent', coalesce(sum(sent_count), 0))
      from public.share_cards c where c.tournament_id = p_tournament_id),
    'pending_jobs', (select count(*) from public.share_card_jobs j where j.tournament_id = p_tournament_id and j.status in ('pending', 'claimed')),
    'can_manage', coalesce(public.is_admin(), false) or coalesce(public.skor_can_manage_tournament(p_tournament_id), false));
$$;

create or replace function public.skor_card_settings_save(p_tournament_id text, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not (coalesce(public.is_admin(), false) or coalesce(public.skor_can_manage_tournament(p_tournament_id), false)) then raise exception 'Only the organiser can change card settings'; end if;
  insert into public.share_card_settings as s (tournament_id, auto_full_time, auto_player_cards, auto_milestones, audiences, channels, sponsor_name, sponsor_logo_url, sponsor_url, updated_by, updated_at)
  values (p_tournament_id, coalesce((p_settings->>'auto_full_time')::boolean, false), coalesce((p_settings->>'auto_player_cards')::boolean, true), coalesce((p_settings->>'auto_milestones')::boolean, true),
    coalesce((select array_agg(x) from jsonb_array_elements_text(p_settings->'audiences') x where x in ('players', 'squads', 'clubs', 'organiser', 'followers')), array['squads', 'clubs', 'followers']),
    coalesce((select array_agg(x) from jsonb_array_elements_text(p_settings->'channels') x where x in ('email', 'telegram', 'whatsapp')), array['email', 'telegram']),
    nullif(left(trim(p_settings->>'sponsor_name'), 80), ''),
    case when p_settings->>'sponsor_logo_url' ~ '^https://' then p_settings->>'sponsor_logo_url' end,
    case when p_settings->>'sponsor_url' ~ '^https?://' then left(p_settings->>'sponsor_url', 300) end, auth.uid(), now())
  on conflict (tournament_id) do update set auto_full_time = excluded.auto_full_time, auto_player_cards = excluded.auto_player_cards, auto_milestones = excluded.auto_milestones,
    audiences = excluded.audiences, channels = excluded.channels, sponsor_name = excluded.sponsor_name, sponsor_logo_url = excluded.sponsor_logo_url, sponsor_url = excluded.sponsor_url,
    updated_by = excluded.updated_by, updated_at = now();
  return public.skor_card_settings(p_tournament_id);
end $$;

create or replace function private.queue_share_card_job() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if lower(coalesce(new.status, '')) = 'completed' and lower(coalesce(old.status, '')) <> 'completed'
     and exists (select 1 from public.share_card_settings s where s.tournament_id = new.tournament_id and s.auto_full_time) then
    insert into public.share_card_jobs (tournament_id, match_id) values (new.tournament_id, new.id) on conflict (match_id, kind) do nothing;
  end if;
  return new;
exception when others then return new;   -- never block a result because of cards
end $$;
drop trigger if exists zz_queue_share_card_job on public.matches;
create trigger zz_queue_share_card_job after update of status on public.matches for each row execute function private.queue_share_card_job();

-- Claim due jobs for competitions the caller manages (re-claimable after 10 minutes, at most 3 attempts).
create or replace function public.skor_card_jobs_claim(p_limit int default 3) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_ids uuid[];
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  select coalesce(array_agg(j.id), '{}') into v_ids from (
    select j.id from public.share_card_jobs j
    where j.run_after <= now() and j.attempts < 3
      and (j.status = 'pending' or (j.status = 'claimed' and j.claimed_at < now() - interval '10 minutes'))
      and coalesce(public.skor_can_manage_tournament(j.tournament_id), false)
      -- admins can manage every competition; their devices only make cards for competitions they created
      and (not coalesce(public.is_admin(), false) or exists (select 1 from public.tournaments t where t.id = j.tournament_id and t.created_by = auth.uid()))
    order by j.run_after limit least(greatest(coalesce(p_limit, 3), 1), 10) for update skip locked) j;
  update public.share_card_jobs set status = 'claimed', claimed_by = auth.uid(), claimed_at = now(), attempts = attempts + 1 where id = any(v_ids);
  return coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'tournament_id', j.tournament_id, 'match_id', j.match_id, 'kind', j.kind,
      'settings', (select to_jsonb(s) - 'updated_by' from public.share_card_settings s where s.tournament_id = j.tournament_id)))
    from public.share_card_jobs j where j.id = any(v_ids)), '[]'::jsonb);
end $$;

create or replace function public.skor_card_job_finish(p_job uuid, p_status text, p_result jsonb default null, p_error text default null) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.share_card_jobs set status = case when p_status in ('done', 'failed', 'skipped') then p_status else 'failed' end,
    result = p_result, error = left(p_error, 1000)
  where id = p_job and claimed_by = auth.uid();
end $$;

-- ---------- Player lines for one match (scorers, assisters, player of the match) with milestones ----------
create or replace function private.share_position_group(p text) returns text
language sql immutable set search_path to '' as $$
  select case
    when p is null or trim(p) = '' then 'ANY'
    when split_part(lower(trim(p)), '/', 1) ~ '(^(gk|g|kp)$|goal|keeper)' then 'GK'
    when split_part(lower(trim(p)), '/', 1) ~ '(^(m|cm|cdm|dm|dmf|cam|am|amd|amf|cmf|crm|md|mf|lm|rm)$|mid|mild)' then 'MID'
    when split_part(lower(trim(p)), '/', 1) ~ '(^(d|cb|lb|rb|lcb|rcb|lwb|rwb|df)$|back|defen|deffen)' then 'DEF'
    when split_part(lower(trim(p)), '/', 1) ~ '(^(f|st|cf|fw|fwf|lw|rw|lwf|rwf|lf|rf|w|wf)$|forward|foward|striker|attack|wing|outside)' then 'FWD'
    else 'ANY' end;
$$;

create or replace function private.share_match_players(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x order by (x->>'goals')::int desc, (x->>'assists')::int desc), '[]'::jsonb) from (
    select jsonb_build_object('player_id', r.tournament_player_id, 'name', coalesce(tp.display_name, r.player_name), 'team_id', r.team_id, 'team', tm.name, 'team_logo', tm.logo_url,
      'photo', coalesce(tp.photo_url, pp.photo_url), 'profile_id', coalesce(r.profile_id, tp.profile_id), 'public_slug', pp.public_slug,
      'position', private.share_position_group(coalesce(r.position_played, tp.position)),
      'goals', coalesce(r.goals, 0), 'assists', coalesce(r.assists, 0), 'minutes', r.minutes_played, 'rating', r.rating, 'saves', r.goalkeeper_saves,
      'clean_sheet', coalesce(r.clean_sheet, false), 'motm', coalesce(r.player_of_match, false),
      'season_goals', coalesce(tp.goals, 0),
      'milestone', case
        when coalesce(r.goals, 0) >= 3 then jsonb_build_object('type', 'hat_trick', 'value', r.goals)
        else (select jsonb_build_object('type', 'goals', 'value', t) from unnest(array[5, 10, 15, 20, 25, 30, 40, 50, 75, 100]) t
              where coalesce(r.goals, 0) > 0 and coalesce(tp.goals, 0) - coalesce(r.goals, 0) < t and coalesce(tp.goals, 0) >= t order by t desc limit 1) end) x
    from public.player_match_records r
    left join public.tournament_players tp on tp.id = r.tournament_player_id
    left join public.player_profiles pp on pp.id = coalesce(r.profile_id, tp.profile_id)
    left join public.teams tm on tm.id = r.team_id
    where r.match_id = p_match_id and (coalesce(r.goals, 0) > 0 or coalesce(r.assists, 0) > 0 or coalesce(r.player_of_match, false))) y;
$$;

-- One match with everything its cards need (used by the auto-card worker and Card Studio).
create or replace function public.skor_card_match(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'name', t.name, 'sport', coalesce(t.sport, 'football'), 'logo', coalesce(t.logo_url, c.logo_url), 'competition_slug', c.slug, 'competition_id', t.competition_id),
    'sponsor', (select jsonb_build_object('name', s.sponsor_name, 'logo', s.sponsor_logo_url) from public.share_card_settings s where s.tournament_id = t.id and s.sponsor_name is not null),
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id, 'status', m.status,
      'home_score', m.home_score, 'away_score', m.away_score, 'home_pens', m.home_penalty_score, 'away_pens', m.away_penalty_score, 'date', m.match_date,
      'round', coalesce(m.round_name, m.group_name, m.stage), 'venue', m.venue,
      'home_logo', (select tm.logo_url from public.teams tm where tm.id = m.home_team_id), 'away_logo', (select tm.logo_url from public.teams tm where tm.id = m.away_team_id),
      'goals', coalesce((select jsonb_agg(jsonb_build_object('side', case when (e.team_id = m.home_team_id) <> (lower(e.event_type) = 'own_goal') then 'home' else 'away' end,
          'player', coalesce(e.player_name, 'Goal') || case when lower(e.event_type) = 'own_goal' then ' (OG)' when lower(e.event_type) = 'penalty_goal' then ' (P)' else '' end, 'minute', e.minute) order by e.minute nulls last)
        from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('goal', 'penalty_goal', 'own_goal')), '[]'::jsonb),
      'motm', (select jsonb_build_object('player_id', a.tournament_player_id, 'name', coalesce(tp.display_name, a.player_name), 'team', a.team_name, 'team_id', a.team_id,
          'photo', coalesce(tp.photo_url, pp.photo_url), 'public_slug', pp.public_slug, 'profile_id', coalesce(a.profile_id, tp.profile_id))
        from public.match_player_awards a left join public.tournament_players tp on tp.id = a.tournament_player_id left join public.player_profiles pp on pp.id = coalesce(a.profile_id, tp.profile_id)
        where a.match_id = m.id and a.award_type in ('motm', 'man_of_the_match') order by a.is_verified desc nulls last, a.created_at desc limit 1),
      'players', private.share_match_players(m.id)))
  from public.matches m join public.tournaments t on t.id = m.tournament_id left join public.competitions c on c.id = t.competition_id
  where m.id = p_match_id;
$$;

-- ---------- Team of the Week ----------
-- Best XI (4-3-3) from the matches in a window: rating where recorded, otherwise goals, assists, clean sheets and MOTM.
create or replace function public.skor_team_of_week(p_tournament_id text, p_end date default null, p_days int default 7) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_end date; v_start date; v_out jsonb;
begin
  v_end := coalesce(p_end, (select max(m.match_date) from public.matches m where m.tournament_id = p_tournament_id and lower(m.status) = 'completed'));
  if v_end is null then return null; end if;
  v_start := v_end - greatest(coalesce(p_days, 7), 1) + 1;
  with perf as (
    select r.tournament_player_id pid, max(coalesce(tp.display_name, r.player_name)) name, max(r.team_id) team_id,
      private.share_position_group(max(coalesce(r.position_played, tp.position))) grp,
      sum(coalesce(r.goals, 0)) goals, sum(coalesce(r.assists, 0)) assists, bool_or(coalesce(r.clean_sheet, false)) clean_sheet, bool_or(coalesce(r.player_of_match, false)) motm,
      round(avg(coalesce(r.rating, 6.0 + coalesce(r.goals, 0) * 1.0 + coalesce(r.assists, 0) * 0.6 + case when r.clean_sheet then 0.8 else 0 end + case when r.player_of_match then 0.8 else 0 end))::numeric, 1) score,
      max(coalesce(tp.photo_url, pp.photo_url)) photo
    from public.player_match_records r join public.matches m on m.id = r.match_id
    left join public.tournament_players tp on tp.id = r.tournament_player_id left join public.player_profiles pp on pp.id = coalesce(r.profile_id, tp.profile_id)
    where m.tournament_id = p_tournament_id and lower(m.status) = 'completed' and m.match_date between v_start and v_end
      and r.tournament_player_id is not null and (coalesce(r.minutes_played, 0) > 0 or coalesce(r.appearance, false) or coalesce(r.goals, 0) > 0)
    group by r.tournament_player_id
  ), ranked as (select p.*, row_number() over (partition by p.grp order by p.score desc, p.goals desc, p.assists desc) rn from perf p),
  picked as (
    select * from ranked where (grp = 'GK' and rn <= 1) or (grp = 'DEF' and rn <= 4) or (grp = 'MID' and rn <= 3) or (grp = 'FWD' and rn <= 3)
  ), filled as (
    -- fill empty slots with the best remaining players of unknown position
    select * from picked
    union all
    select a.pid, a.name, a.team_id, a.grp, a.goals, a.assists, a.clean_sheet, a.motm, a.score, a.photo, a.rn from (select r.*, row_number() over (order by r.score desc) k from ranked r where r.pid not in (select pid from picked) and r.grp in ('ANY', 'MID', 'DEF', 'FWD')) a
    where a.k <= greatest(0, 11 - (select count(*) from picked))
  )
  select jsonb_build_object('start', v_start, 'end', v_end,
    'players', coalesce(jsonb_agg(jsonb_build_object('player_id', f.pid, 'name', f.name, 'team_id', f.team_id, 'team', tm.name, 'team_logo', tm.logo_url, 'photo', f.photo,
        'position', case when f.grp = 'ANY' then 'MID' else f.grp end, 'score', f.score, 'goals', f.goals, 'assists', f.assists, 'clean_sheet', f.clean_sheet, 'motm', f.motm)
      order by case f.grp when 'GK' then 1 when 'DEF' then 2 when 'MID' then 3 when 'ANY' then 3 else 4 end, f.score desc), '[]'::jsonb))
  into v_out from (select * from filled limit 11) f left join public.teams tm on tm.id = f.team_id;
  return v_out;
end $$;

-- ---------- Season recap ----------
create or replace function public.skor_season_recap(p_tournament_id text, p_player_id text default null, p_team_id text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_t record; v_out jsonb;
begin
  select t.id, t.name, coalesce(t.logo_url, c.logo_url) logo, c.slug competition_slug into v_t from public.tournaments t left join public.competitions c on c.id = t.competition_id where t.id = p_tournament_id;
  if v_t.id is null then return null; end if;
  if p_player_id is not null then
    select jsonb_build_object('tournament', jsonb_build_object('id', v_t.id, 'name', v_t.name, 'logo', v_t.logo, 'competition_slug', v_t.competition_slug),
      'player', jsonb_build_object('player_id', tp.id, 'name', tp.display_name, 'team_id', tp.team_id, 'team', tm.name, 'team_logo', tm.logo_url, 'photo', coalesce(tp.photo_url, pp.photo_url),
        'public_slug', pp.public_slug, 'profile_id', tp.profile_id, 'position', private.share_position_group(tp.position)),
      'stats', (select jsonb_build_object('apps', count(*) filter (where coalesce(r.minutes_played, 0) > 0 or coalesce(r.appearance, false)), 'starts', count(*) filter (where r.is_starter),
          'minutes', coalesce(sum(r.minutes_played), 0), 'goals', coalesce(sum(r.goals), 0), 'assists', coalesce(sum(r.assists), 0), 'clean_sheets', count(*) filter (where r.clean_sheet),
          'motm', count(*) filter (where r.player_of_match), 'yellow', coalesce(sum(r.yellow_cards), 0), 'red', coalesce(sum(r.red_cards), 0), 'saves', coalesce(sum(r.goalkeeper_saves), 0),
          'rating', round(avg(r.rating)::numeric, 2))
        from public.player_match_records r where r.tournament_player_id = tp.id),
      'best', (select jsonb_build_object('home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'goals', r.goals, 'assists', r.assists, 'rating', r.rating, 'date', m.match_date)
        from public.player_match_records r join public.matches m on m.id = r.match_id where r.tournament_player_id = tp.id
        order by coalesce(r.goals, 0) * 3 + coalesce(r.assists, 0) * 2 + coalesce(r.rating, 0) desc limit 1),
      'scorer_rank', (select 1 + count(*) from public.tournament_players o where o.tournament_id = tp.tournament_id and coalesce(o.goals, 0) > coalesce(tp.goals, 0)),
      'awards', coalesce((select jsonb_agg(a.label) from public.tournament_awards a where a.tournament_player_id = tp.id), '[]'::jsonb))
    into v_out from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id left join public.player_profiles pp on pp.id = tp.profile_id
    where tp.id = p_player_id and tp.tournament_id = p_tournament_id;
    return v_out;
  end if;
  if p_team_id is not null then
    select jsonb_build_object('tournament', jsonb_build_object('id', v_t.id, 'name', v_t.name, 'logo', v_t.logo, 'competition_slug', v_t.competition_slug),
      'team', jsonb_build_object('team_id', tm.id, 'name', tm.name, 'logo', tm.logo_url),
      'stats', (select jsonb_build_object('played', count(*), 'won', count(*) filter (where gf > ga), 'drawn', count(*) filter (where gf = ga), 'lost', count(*) filter (where gf < ga),
          'gf', coalesce(sum(gf), 0), 'ga', coalesce(sum(ga), 0), 'clean_sheets', count(*) filter (where ga = 0))
        from (select case when m.home_team_id = tm.id then m.home_score else m.away_score end gf, case when m.home_team_id = tm.id then m.away_score else m.home_score end ga
              from public.matches m where m.tournament_id = p_tournament_id and lower(m.status) = 'completed' and tm.id in (m.home_team_id, m.away_team_id)) x),
      'position', (select st.rank_position from public.standings st where st.tournament_id = p_tournament_id and st.team_id = tm.id and st.stage_id is null limit 1),
      'points', (select st.points from public.standings st where st.tournament_id = p_tournament_id and st.team_id = tm.id and st.stage_id is null limit 1),
      'top_scorer', (select jsonb_build_object('name', tp.display_name, 'goals', tp.goals) from public.tournament_players tp where tp.team_id = tm.id and tp.tournament_id = p_tournament_id and coalesce(tp.goals, 0) > 0 order by tp.goals desc limit 1),
      'most_motm', (select jsonb_build_object('name', coalesce(tp.display_name, a.player_name), 'count', count(*)) from public.match_player_awards a left join public.tournament_players tp on tp.id = a.tournament_player_id
          where a.tournament_id = p_tournament_id and a.team_id = tm.id and a.award_type in ('motm', 'man_of_the_match') group by coalesce(tp.display_name, a.player_name) order by count(*) desc limit 1),
      'biggest_win', (select jsonb_build_object('home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score)
          from public.matches m where m.tournament_id = p_tournament_id and lower(m.status) = 'completed' and tm.id in (m.home_team_id, m.away_team_id)
            and (case when m.home_team_id = tm.id then m.home_score - m.away_score else m.away_score - m.home_score end) > 0
          order by abs(m.home_score - m.away_score) desc, greatest(m.home_score, m.away_score) desc limit 1),
      'players_used', (select count(distinct r.tournament_player_id) from public.player_match_records r where r.tournament_id = p_tournament_id and r.team_id = tm.id))
    into v_out from public.teams tm where tm.id = p_team_id;
    return v_out;
  end if;
  -- Candidates: every team, and the players with the most goals, assists and awards.
  return jsonb_build_object('tournament', jsonb_build_object('id', v_t.id, 'name', v_t.name, 'logo', v_t.logo),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('team_id', tm.id, 'name', tm.name, 'logo', tm.logo_url) order by tm.name) from public.teams tm where tm.tournament_id = p_tournament_id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(x) from (select jsonb_build_object('player_id', tp.id, 'name', tp.display_name, 'team', tm.name, 'goals', coalesce(tp.goals, 0)) x
        from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id
        where tp.tournament_id = p_tournament_id and (coalesce(tp.goals, 0) > 0 or exists (select 1 from public.match_player_awards a where a.tournament_player_id = tp.id))
        order by coalesce(tp.goals, 0) desc, tp.display_name limit 40) y), '[]'::jsonb));
end $$;

-- Recaps the signed-in user can make for themselves: claimed player registrations and managed teams.
create or replace function public.skor_my_recap_options() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'players', coalesce((select jsonb_agg(jsonb_build_object('tournament_id', tp.tournament_id, 'tournament', t.name, 'player_id', tp.id, 'name', tp.display_name) order by t.created_at desc)
      from public.tournament_players tp join public.tournaments t on t.id = tp.tournament_id where tp.claimed_by_user_id = auth.uid()), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('tournament_id', tm.tournament_id, 'tournament', t.name, 'team_id', tm.id, 'name', tm.name) order by t.created_at desc)
      from public.teams tm join public.tournaments t on t.id = tm.tournament_id where tm.manager_user_id = auth.uid()::text), '[]'::jsonb));
$$;

-- ---------- Attribution and rewards ----------
create table if not exists public.share_card_attributions (
  user_id uuid primary key,
  card_id uuid references public.share_cards(id) on delete set null,
  card_owner uuid,
  attributed_at timestamptz not null default now(),
  tournament_id text,
  converted_at timestamptz
);
alter table public.share_card_attributions enable row level security;

create table if not exists public.share_card_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  months integer not null check (months between 1 and 24),
  reason text,
  granted_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.share_card_rewards enable row level security;

-- Called once by a new account that arrived through a card link (within 30 days of the visit; new accounts only).
create or replace function public.skor_card_attribute(p_card uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_owner uuid; v_created timestamptz;
begin
  if auth.uid() is null or p_card is null then return jsonb_build_object('ok', false); end if;
  select created_by into v_owner from public.share_cards where id = p_card;
  if v_owner is null or v_owner = auth.uid() then return jsonb_build_object('ok', false); end if;
  select created_at into v_created from auth.users where id = auth.uid();
  if v_created is null or v_created < now() - interval '30 days' then return jsonb_build_object('ok', false, 'reason', 'existing_account'); end if;
  insert into public.share_card_attributions (user_id, card_id, card_owner) values (auth.uid(), p_card, v_owner) on conflict (user_id) do nothing;
  -- A competition created before this call still counts.
  update public.share_card_attributions a set tournament_id = t.id, converted_at = t.created_at
  from (select id, created_at from public.tournaments where created_by = auth.uid() order by created_at limit 1) t
  where a.user_id = auth.uid() and a.tournament_id is null;
  return jsonb_build_object('ok', true);
end $$;

create or replace function private.share_card_convert() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  update public.share_card_attributions set tournament_id = new.id, converted_at = now() where user_id = new.created_by and tournament_id is null;
  return new;
exception when others then return new;
end $$;
drop trigger if exists zz_share_card_convert on public.tournaments;
create trigger zz_share_card_convert after insert on public.tournaments for each row execute function private.share_card_convert();

-- My card rewards: sign-ups and competitions my cards brought in, months earned (1 per new competition) and granted.
create or replace function public.skor_my_card_rewards() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'cards', (select count(*) from public.share_cards where created_by = auth.uid()),
    'views', (select coalesce(sum(views), 0) from public.share_cards where created_by = auth.uid()),
    'shares', (select coalesce(sum(shares), 0) from public.share_cards where created_by = auth.uid()),
    'signups', (select count(*) from public.share_card_attributions where card_owner = auth.uid()),
    'competitions', (select count(*) from public.share_card_attributions where card_owner = auth.uid() and tournament_id is not null),
    'months_earned', (select count(*) from public.share_card_attributions where card_owner = auth.uid() and tournament_id is not null),
    'months_granted', (select coalesce(sum(months), 0) from public.share_card_rewards where user_id = auth.uid()));
$$;

-- Ambassador board for a month: players and clubs whose cards were seen most, and organisers whose cards brought most.
create or replace function public.skor_ambassador_board(p_month date default null, p_limit int default 10) returns jsonb
language sql stable security definer set search_path to '' as $$
  with win as (select date_trunc('month', coalesce(p_month, current_date))::date s, (date_trunc('month', coalesce(p_month, current_date)) + interval '1 month')::date e),
  cards as (select c.* from public.share_cards c, win where c.created_at >= win.s and c.created_at < win.e)
  select jsonb_build_object('month', (select s from win),
    'players', coalesce((select jsonb_agg(x) from (select jsonb_build_object('player_id', tp.id, 'name', tp.display_name, 'team', tm.name, 'photo', coalesce(tp.photo_url, pp.photo_url),
          'public_slug', pp.public_slug, 'profile_id', tp.profile_id, 'views', sum(c.views), 'shares', sum(c.shares), 'cards', count(*)) x
        from cards c cross join lateral unnest(c.player_ids) p(id) join public.tournament_players tp on tp.id = p.id
        left join public.teams tm on tm.id = tp.team_id left join public.player_profiles pp on pp.id = tp.profile_id
        group by tp.id, tp.display_name, tm.name, tp.photo_url, pp.photo_url, pp.public_slug, tp.profile_id order by sum(c.views) + 3 * sum(c.shares) desc limit coalesce(p_limit, 10)) y), '[]'::jsonb),
    'clubs', coalesce((select jsonb_agg(x) from (select jsonb_build_object('team_id', tm.id, 'name', tm.name, 'logo', tm.logo_url, 'views', sum(c.views), 'shares', sum(c.shares), 'cards', count(*)) x
        from cards c cross join lateral unnest(c.team_ids) p(id) join public.teams tm on tm.id = p.id
        group by tm.id, tm.name, tm.logo_url order by sum(c.views) + 3 * sum(c.shares) desc limit coalesce(p_limit, 10)) y), '[]'::jsonb),
    'competitions', coalesce((select jsonb_agg(x) from (select jsonb_build_object('tournament_id', t.id, 'name', t.name, 'logo', t.logo_url, 'views', sum(c.views), 'shares', sum(c.shares), 'cards', count(*),
          'signups', (select count(*) from public.share_card_attributions a join public.share_cards c2 on c2.id = a.card_id where c2.tournament_id = t.id)) x
        from cards c join public.tournaments t on t.id = c.tournament_id
        group by t.id, t.name, t.logo_url order by sum(c.views) + 3 * sum(c.shares) desc limit coalesce(p_limit, 10)) y), '[]'::jsonb));
$$;

-- Admin: organisers with rewards earned and granted; grant months (record only; apply the free months in billing).
create or replace function public.skor_card_rewards_admin() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'months_due')::int desc, (x->>'signups')::int desc) from (
    select jsonb_build_object('user_id', o.owner, 'name', coalesce(au.full_name, au.email), 'email', au.email,
      'signups', count(*), 'competitions', count(*) filter (where a.tournament_id is not null),
      'months_granted', (select coalesce(sum(r.months), 0) from public.share_card_rewards r where r.user_id = o.owner),
      'months_due', count(*) filter (where a.tournament_id is not null) - (select coalesce(sum(r.months), 0) from public.share_card_rewards r where r.user_id = o.owner)) x
    from (select distinct card_owner owner from public.share_card_attributions where card_owner is not null) o
    join public.share_card_attributions a on a.card_owner = o.owner left join public.app_users au on au.id = o.owner
    group by o.owner, au.full_name, au.email) y), '[]'::jsonb);
end $$;

create or replace function public.skor_card_reward_grant(p_user uuid, p_months int, p_reason text default null) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Admins only'; end if;
  insert into public.share_card_rewards (user_id, months, reason) values (p_user, p_months, left(p_reason, 300));
end $$;

-- Pack: add competition slug, sponsor and player lines to each result.
create or replace function public.skor_share_pack_extras(p_tournament_id text, p_results_date date default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'competition_slug', (select c.slug from public.tournaments t join public.competitions c on c.id = t.competition_id where t.id = p_tournament_id),
    'sponsor', (select jsonb_build_object('name', s.sponsor_name, 'logo', s.sponsor_logo_url) from public.share_card_settings s where s.tournament_id = p_tournament_id and s.sponsor_name is not null),
    'match_players', coalesce((select jsonb_object_agg(m.id, private.share_match_players(m.id)) from public.matches m
      where m.tournament_id = p_tournament_id and lower(m.status) = 'completed'
        and m.match_date = coalesce(p_results_date, (select max(x.match_date) from public.matches x where x.tournament_id = p_tournament_id and lower(x.status) = 'completed'))), '{}'::jsonb));
$$;

grant execute on function public.skor_card_settings(text) to authenticated;
grant execute on function public.skor_card_settings_save(text, jsonb) to authenticated;
grant execute on function public.skor_card_jobs_claim(int) to authenticated;
grant execute on function public.skor_card_job_finish(uuid, text, jsonb, text) to authenticated;
grant execute on function public.skor_card_match(text) to anon, authenticated;
grant execute on function public.skor_team_of_week(text, date, int) to anon, authenticated;
grant execute on function public.skor_season_recap(text, text, text) to anon, authenticated;
grant execute on function public.skor_my_recap_options() to authenticated;
grant execute on function public.skor_card_attribute(uuid) to authenticated;
grant execute on function public.skor_my_card_rewards() to authenticated;
grant execute on function public.skor_ambassador_board(date, int) to anon, authenticated;
grant execute on function public.skor_card_rewards_admin() to authenticated;
grant execute on function public.skor_card_reward_grant(uuid, int, text) to authenticated;
grant execute on function public.skor_share_pack_extras(text, date) to anon, authenticated;
revoke execute on function private.share_match_players(text) from public, anon;
