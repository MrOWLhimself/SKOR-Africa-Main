-- SKOR Predict: football picks are scored automatically from official results, with
-- stake-style confidence, weekly/season leaderboards, private leagues and organiser analytics.
-- Points only, no money. WAUG matches keep their own scoring (waug_score_match_predictions).

alter table public.tournaments add column if not exists predictions_enabled boolean not null default true;

create table if not exists public.prediction_leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 60),
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  tournament_id text references public.tournaments(id) on delete cascade,
  owner_id uuid not null,
  created_at timestamptz not null default now()
);
create table if not exists public.prediction_league_members (
  league_id uuid not null references public.prediction_leagues(id) on delete cascade,
  user_id uuid not null,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index if not exists prediction_league_members_user_idx on public.prediction_league_members(user_id);
alter table public.prediction_leagues enable row level security;
alter table public.prediction_league_members enable row level security;
-- No direct access: leagues are read and written through the skor_*_prediction_league functions.

create table if not exists public.prediction_engagement_events (
  id bigint generated always as identity primary key,
  match_id text,
  tournament_id text,
  event_type text not null check (event_type in ('view', 'share')),
  channel text,
  session_id text,
  user_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists prediction_engagement_tournament_idx on public.prediction_engagement_events(tournament_id, event_type, created_at);
create index if not exists prediction_engagement_match_idx on public.prediction_engagement_events(match_id, event_type);
alter table public.prediction_engagement_events enable row level security;

-- Kickoff in Lagos time; null when the date or time is not set.
create or replace function private.match_kickoff_at(m public.matches)
returns timestamptz language sql immutable set search_path to '' as $function$
  select case when m.match_date is null then null
              when coalesce(m.match_time, '') ~ '^\d{1,2}:\d{2}' then (m.match_date + substring(m.match_time from '^\d{1,2}:\d{2}')::time) at time zone 'Africa/Lagos'
              else (m.match_date + time '23:59') at time zone 'Africa/Lagos' end;
$function$;

-- Points for one football pick. Main result: outcome 3, exact score +4.
-- Confidence is a stake on the main result: HIGH doubles it (or -2 if the outcome is wrong), MAX triples it (or -5).
-- Side picks: both teams score +1, over/under 2.5 +1, first goalscorer +3, player of the match +2.
create or replace function private.football_pick_points(
  p_home int, p_away int, p_extras jsonb, p_confidence text,
  a_home int, a_away int, a_first_scorer text, a_motm text)
returns jsonb language plpgsql immutable set search_path to '' as $function$
declare items jsonb := '[]'::jsonb; main int := 0; total int := 0; mult int; po text; ao text; pick text;
begin
  po := case when p_home > p_away then 'home' when p_away > p_home then 'away' else 'draw' end;
  ao := case when a_home > a_away then 'home' when a_away > a_home then 'away' else 'draw' end;
  if po = ao then main := 3; items := items || jsonb_build_object('key', 'outcome', 'label', 'Correct result', 'points', 3); end if;
  if p_home = a_home and p_away = a_away then main := main + 4; items := items || jsonb_build_object('key', 'exact', 'label', 'Exact score', 'points', 4); end if;
  mult := case lower(coalesce(p_confidence, 'normal')) when 'max' then 3 when 'high' then 2 else 1 end;
  if mult > 1 then
    if po = ao then items := items || jsonb_build_object('key', 'boost', 'label', mult || '× confidence', 'points', main * (mult - 1)); main := main * mult;
    else main := case mult when 3 then -5 else -2 end; items := items || jsonb_build_object('key', 'boost', 'label', mult || '× confidence missed', 'points', main); end if;
  end if;
  total := main;
  pick := lower(coalesce(p_extras->>'btts', ''));
  if pick in ('yes', 'no') and (pick = 'yes') = (a_home > 0 and a_away > 0) then total := total + 1; items := items || jsonb_build_object('key', 'btts', 'label', 'Both teams to score', 'points', 1); end if;
  pick := lower(coalesce(p_extras->>'over_under', ''));
  if pick in ('over', 'under') and (pick = 'over') = (a_home + a_away > 2) then total := total + 1; items := items || jsonb_build_object('key', 'over_under', 'label', 'Over/under 2.5', 'points', 1); end if;
  pick := lower(trim(coalesce(p_extras->>'first_scorer', '')));
  if pick <> '' and a_first_scorer is not null and pick = lower(trim(a_first_scorer)) then total := total + 3; items := items || jsonb_build_object('key', 'first_scorer', 'label', 'First goalscorer', 'points', 3); end if;
  pick := lower(trim(coalesce(p_extras->>'motm', '')));
  if pick <> '' and a_motm is not null and pick = lower(trim(a_motm)) then total := total + 2; items := items || jsonb_build_object('key', 'motm', 'label', 'Player of the match', 'points', 2); end if;
  return jsonb_build_object('points', total, 'outcome', ao, 'items', items);
end $function$;

-- Score (or void, or reopen) every football pick on one match.
create or replace function private.settle_football_predictions(p_match_id text)
returns int language plpgsql security definer set search_path to '' as $function$
declare m public.matches; fp public.fan_predictions; first_scorer text; r jsonb; n int := 0; st text; flag text;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null or m.waug_event_id is not null or lower(coalesce(m.sport, 'football')) <> 'football' then return 0; end if;
  st := lower(coalesce(m.status, ''));
  select e.player_name into first_scorer from public.match_events e
   where e.match_id = m.id and lower(e.event_type) in ('goal', 'penalty_goal')
     and lower(coalesce(e.status, 'confirmed')) not in ('rejected', 'deleted', 'void', 'voided', 'cancelled')
     and coalesce(trim(e.player_name), '') <> ''
   order by e.minute nulls last, e.created_at limit 1;
  flag := coalesce(current_setting('skor.football_settle', true), '');
  perform set_config('skor.football_settle', 'on', true);
  for fp in select * from public.fan_predictions where match_id = m.id and pick_format is null for update loop
    if st in ('cancelled', 'postponed', 'abandoned') then
      update public.fan_predictions set is_settled = true, points_awarded = 0, actual_outcome = 'void', scored_at = now(),
        actual_payload = jsonb_build_object('void', true, 'reason', st) where id = fp.id and (not coalesce(is_settled, false) or actual_outcome is distinct from 'void');
    elsif st in ('completed', 'ft', 'finished', 'ended', 'full_time', 'full time') and m.home_score is not null and m.away_score is not null then
      r := private.football_pick_points(fp.predicted_home_score, fp.predicted_away_score, coalesce(fp.extras, '{}'::jsonb), fp.confidence_level,
                                        m.home_score, m.away_score, first_scorer, nullif(trim(m.man_of_match_name), ''));
      r := r || jsonb_build_object('home', m.home_score, 'away', m.away_score, 'first_scorer', first_scorer, 'motm', nullif(trim(m.man_of_match_name), ''));
      update public.fan_predictions set is_settled = true, points_awarded = (r->>'points')::int, actual_outcome = r->>'outcome',
        actual_payload = r, scored_at = coalesce(scored_at, now())
       where id = fp.id and (not coalesce(is_settled, false) or points_awarded is distinct from (r->>'points')::int or actual_payload is distinct from r);
    elsif coalesce(fp.is_settled, false) then
      -- Match reopened: picks go back to pending until the result is final again.
      update public.fan_predictions set is_settled = false, points_awarded = 0, actual_outcome = null, actual_payload = null, scored_at = null where id = fp.id;
    end if;
    n := n + 1;
  end loop;
  perform set_config('skor.football_settle', flag, true);
  return n;
end $function$;

-- Picks cannot be changed after kickoff and points cannot be written by fans (or edited by hand).
create or replace function private.football_prediction_guard()
returns trigger language plpgsql set search_path to '' as $function$
declare m public.matches; k timestamptz;
begin
  if new.pick_format is not null then return new; end if;
  if coalesce(current_setting('skor.football_settle', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      new.points_awarded := 0; new.is_settled := false; new.actual_outcome := null; new.actual_payload := null; new.scored_at := null;
    else
      new.points_awarded := old.points_awarded; new.is_settled := old.is_settled; new.actual_outcome := old.actual_outcome;
      new.actual_payload := old.actual_payload; new.scored_at := old.scored_at;
    end if;
    if tg_op = 'INSERT' or (new.predicted_home_score, new.predicted_away_score, new.extras, new.confidence_level)
                         is distinct from (old.predicted_home_score, old.predicted_away_score, old.extras, old.confidence_level) then
      select * into m from public.matches where id = new.match_id;
      k := private.match_kickoff_at(m);
      if m.id is not null and m.waug_event_id is null and (lower(coalesce(m.status, 'scheduled')) not in ('scheduled', 'upcoming', 'not started', 'not_started') or (k is not null and k <= now())) then
        raise exception 'Predictions closed at kickoff' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $function$;
drop trigger if exists trg_football_prediction_guard on public.fan_predictions;
create trigger trg_football_prediction_guard before insert or update on public.fan_predictions
  for each row execute function private.football_prediction_guard();

create or replace function private.trg_match_settle_football_predictions()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if exists (select 1 from public.fan_predictions where match_id = new.id and pick_format is null) then
    perform private.settle_football_predictions(new.id);
  end if;
  return null;
end $function$;
drop trigger if exists trg_settle_football_predictions on public.matches;
create trigger trg_settle_football_predictions after update of status, home_score, away_score, man_of_match_name on public.matches
  for each row execute function private.trg_match_settle_football_predictions();

-- A goal added or corrected after full time updates the first-goalscorer points.
create or replace function private.trg_goal_settle_football_predictions()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare mid text := coalesce(new.match_id, old.match_id);
begin
  if lower(coalesce(new.event_type, old.event_type, '')) in ('goal', 'penalty_goal')
     and exists (select 1 from public.fan_predictions f where f.match_id = mid and f.pick_format is null and f.is_settled) then
    perform private.settle_football_predictions(mid);
  end if;
  return null;
end $function$;
drop trigger if exists trg_goal_settle_football_predictions on public.match_events;
create trigger trg_goal_settle_football_predictions after insert or update or delete on public.match_events
  for each row execute function private.trg_goal_settle_football_predictions();

-- Save or change a pick before kickoff.
create or replace function public.skor_save_match_prediction(p_match text, p_home int, p_away int, p_extras jsonb default '{}'::jsonb,
  p_confidence text default 'normal', p_referral text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; t public.tournaments; k timestamptz; clean jsonb := '{}'::jsonb; p public.fan_predictions;
begin
  if auth.uid() is null then raise exception 'Sign in to predict' using errcode = '42501'; end if;
  select * into m from public.matches where id = p_match for update;
  if m.id is null then raise exception 'Match not found'; end if;
  if m.waug_event_id is not null then raise exception 'Use the WAUG 2026 prediction page for this match'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if t.id is not null and not t.predictions_enabled then raise exception 'The organiser has turned predictions off for this competition'; end if;
  k := private.match_kickoff_at(m);
  if lower(coalesce(m.status, 'scheduled')) not in ('scheduled', 'upcoming', 'not started', 'not_started') or (k is not null and k <= now()) then
    raise exception 'Predictions closed at kickoff';
  end if;
  if p_home is null or p_away is null or p_home not between 0 and 30 or p_away not between 0 and 30 then raise exception 'Enter a score between 0 and 30'; end if;
  if coalesce(p_confidence, 'normal') not in ('normal', 'high', 'max') then raise exception 'Choose a confidence level'; end if;
  if p_extras is not null and jsonb_typeof(p_extras) = 'object' then
    if lower(coalesce(p_extras->>'btts', '')) in ('yes', 'no') then clean := clean || jsonb_build_object('btts', initcap(p_extras->>'btts')); end if;
    if lower(coalesce(p_extras->>'over_under', '')) in ('over', 'under') then clean := clean || jsonb_build_object('over_under', initcap(p_extras->>'over_under')); end if;
    if coalesce(trim(p_extras->>'first_scorer'), '') <> '' then clean := clean || jsonb_build_object('first_scorer', left(trim(p_extras->>'first_scorer'), 80)); end if;
    if coalesce(trim(p_extras->>'motm'), '') <> '' then clean := clean || jsonb_build_object('motm', left(trim(p_extras->>'motm'), 80)); end if;
  end if;
  insert into public.fan_predictions (user_id, created_by, match_id, tournament_id, predicted_home_score, predicted_away_score, predicted_outcome,
    extras, confidence_level, confidence_multiplier, combo_size, referral_token, prediction_type)
  values (auth.uid()::text, auth.uid(), m.id, m.tournament_id, p_home, p_away,
    case when p_home > p_away then 'home' when p_away > p_home then 'away' else 'draw' end,
    clean, coalesce(p_confidence, 'normal'), case p_confidence when 'max' then 3 when 'high' then 2 else 1 end,
    (select count(*) from jsonb_object_keys(clean)), left(p_referral, 200), 'match_winner')
  on conflict (user_id, match_id) do update set predicted_home_score = excluded.predicted_home_score, predicted_away_score = excluded.predicted_away_score,
    predicted_outcome = excluded.predicted_outcome, extras = excluded.extras, confidence_level = excluded.confidence_level,
    confidence_multiplier = excluded.confidence_multiplier, combo_size = excluded.combo_size
  where public.fan_predictions.pick_format is null and not coalesce(public.fan_predictions.is_settled, false)
  returning * into p;
  if p.id is null then raise exception 'This prediction can no longer be changed'; end if;
  return to_jsonb(p);
end $function$;

-- Public name: fan display name, else "First L." from the account name.
create or replace function private.predictor_name(p_user text)
returns text language sql stable security definer set search_path to '' as $function$
  select coalesce(
    (select nullif(trim(f.display_name), '') from public.fan_profiles f where f.user_id = p_user limit 1),
    (select case when array_length(regexp_split_to_array(trim(a.full_name), '\s+'), 1) > 1
                 then split_part(trim(a.full_name), ' ', 1) || ' ' || left(regexp_replace(trim(a.full_name), '^.*\s', ''), 1) || '.'
                 else nullif(trim(a.full_name), '') end from public.app_users a where a.id = p_user limit 1),
    'SKOR fan');
$function$;

-- Leaderboard: all-time, this week, or this season; optionally one competition or one private league.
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
      select f.user_id, f.points_awarded, f.actual_outcome, f.predicted_outcome, f.actual_payload, f.is_settled
      from public.fan_predictions f left join public.matches m on m.id = f.match_id
      where f.pick_format is null and f.user_id not like 'guest:%'
        and (p_tournament_id is null or f.tournament_id = p_tournament_id)
        and (since is null or coalesce(m.match_date, f.created_at::date) >= since)
        and (lg.id is null or f.user_id in (select pm.user_id::text from public.prediction_league_members pm where pm.league_id = lg.id))
    ), agg as (
      select user_id, coalesce(sum(points_awarded) filter (where is_settled), 0)::int points, count(*)::int picks,
        count(*) filter (where is_settled and actual_outcome <> 'void')::int settled,
        count(*) filter (where is_settled and actual_outcome = predicted_outcome)::int correct,
        count(*) filter (where is_settled and actual_payload->'items' @> '[{"key":"exact"}]')::int exact
      from base group by user_id
    ), ranked as (
      select a.*, rank() over (order by points desc, exact desc, correct desc) pos from agg a
    )
    select jsonb_build_object(
      'period', coalesce(p_period, 'all'), 'league', case when lg.id is not null then jsonb_build_object('id', lg.id, 'name', lg.name, 'code', lg.code) end,
      'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', pos, 'name', private.predictor_name(user_id), 'points', points, 'picks', picks,
                  'correct', correct, 'exact', exact, 'accuracy', case when settled > 0 then round(100.0 * correct / settled) else 0 end,
                  'me', auth.uid() is not null and user_id = auth.uid()::text) order by pos, user_id)
                from (select * from ranked order by pos limit greatest(1, least(coalesce(p_limit, 50), 200))) x), '[]'::jsonb),
      'me', (select jsonb_build_object('rank', pos, 'points', points, 'picks', picks, 'correct', correct, 'exact', exact,
                  'accuracy', case when settled > 0 then round(100.0 * correct / settled) else 0 end)
             from ranked where auth.uid() is not null and user_id = auth.uid()::text),
      'players', (select count(*) from agg)));
end $function$;

-- Private leagues.
create or replace function public.skor_create_prediction_league(p_name text, p_tournament_id text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare lg public.prediction_leagues;
begin
  if auth.uid() is null then raise exception 'Sign in to create a league' using errcode = '42501'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Give your league a name'; end if;
  if (select count(*) from public.prediction_leagues where owner_id = auth.uid()) >= 20 then raise exception 'You can run up to 20 leagues'; end if;
  insert into public.prediction_leagues (name, tournament_id, owner_id) values (left(trim(p_name), 60), nullif(p_tournament_id, ''), auth.uid()) returning * into lg;
  insert into public.prediction_league_members (league_id, user_id) values (lg.id, auth.uid());
  return jsonb_build_object('id', lg.id, 'name', lg.name, 'code', lg.code, 'tournament_id', lg.tournament_id);
end $function$;

create or replace function public.skor_join_prediction_league(p_code text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare lg public.prediction_leagues;
begin
  if auth.uid() is null then raise exception 'Sign in to join a league' using errcode = '42501'; end if;
  select * into lg from public.prediction_leagues where code = upper(trim(coalesce(p_code, '')));
  if lg.id is null then raise exception 'No league has that code'; end if;
  if (select count(*) from public.prediction_league_members where league_id = lg.id) >= 500 then raise exception 'This league is full'; end if;
  insert into public.prediction_league_members (league_id, user_id) values (lg.id, auth.uid()) on conflict do nothing;
  return jsonb_build_object('id', lg.id, 'name', lg.name, 'code', lg.code, 'tournament_id', lg.tournament_id);
end $function$;

create or replace function public.skor_leave_prediction_league(p_league uuid)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  delete from public.prediction_league_members where league_id = p_league and user_id = auth.uid();
  delete from public.prediction_leagues l where l.id = p_league and not exists (select 1 from public.prediction_league_members m where m.league_id = l.id);
end $function$;

create or replace function public.skor_my_prediction_leagues()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'code', l.code, 'tournament_id', l.tournament_id,
           'tournament_name', t.name, 'is_owner', l.owner_id = auth.uid(),
           'members', (select count(*) from public.prediction_league_members x where x.league_id = l.id)) order by l.created_at desc), '[]'::jsonb)
  from public.prediction_leagues l join public.prediction_league_members m on m.league_id = l.id and m.user_id = auth.uid()
  left join public.tournaments t on t.id = l.tournament_id;
$function$;

-- Reach tracking (one view per device per match per hour).
create or replace function public.skor_track_prediction_event(p_match text, p_event text, p_session text default null, p_channel text default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare tid text;
begin
  if p_event not in ('view', 'share') then return; end if;
  select tournament_id into tid from public.matches where id = p_match;
  if tid is null then return; end if;
  if p_event = 'view' and p_session is not null and exists (select 1 from public.prediction_engagement_events e where e.match_id = p_match
       and e.event_type = 'view' and e.session_id = p_session and e.created_at > now() - interval '1 hour') then return; end if;
  insert into public.prediction_engagement_events (match_id, tournament_id, event_type, channel, session_id, user_id)
  values (p_match, tid, p_event, left(p_channel, 40), left(p_session, 80), auth.uid());
end $function$;

-- Crowd split for one match (public).
create or replace function public.skor_match_prediction_split(p_match text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('total', count(*), 'home', count(*) filter (where predicted_outcome = 'home'),
    'draw', count(*) filter (where predicted_outcome = 'draw'), 'away', count(*) filter (where predicted_outcome = 'away'),
    'top_scores', (select coalesce(jsonb_agg(jsonb_build_object('score', s, 'n', n) order by n desc), '[]'::jsonb) from (
        select predicted_home_score || '-' || predicted_away_score s, count(*) n from public.fan_predictions
        where match_id = p_match and pick_format is null group by 1 order by 2 desc limit 3) z))
  from public.fan_predictions where match_id = p_match and pick_format is null;
$function$;

-- Organiser analytics for one competition edition.
create or replace function public.skor_prediction_analytics(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return (with f as (
      select * from public.fan_predictions where tournament_id = p_tournament_id and pick_format is null
    ), ev as (
      select * from public.prediction_engagement_events where tournament_id = p_tournament_id
    ), sc as (
      select c.* from public.prediction_share_cards c where c.tournament_id = p_tournament_id
    )
    select jsonb_build_object(
      'enabled', (select predictions_enabled from public.tournaments where id = p_tournament_id),
      'totals', jsonb_build_object(
        'predictions', (select count(*) from f),
        'predictors', (select count(distinct user_id) from f),
        'views', (select count(*) from ev where event_type = 'view'),
        'reach', (select count(distinct coalesce(user_id::text, session_id)) from ev where event_type = 'view'),
        'shares', coalesce((select sum(share_count) from sc), 0) + (select count(*) from ev where event_type = 'share'),
        'share_clicks', coalesce((select sum(click_count) from sc), 0),
        'conversions', coalesce((select sum(conversion_count) from sc), 0),
        'settled', (select count(*) from f where is_settled and actual_outcome <> 'void'),
        'correct', (select count(*) from f where is_settled and actual_outcome = predicted_outcome),
        'exact', (select count(*) from f where is_settled and actual_payload->'items' @> '[{"key":"exact"}]'),
        'points', coalesce((select sum(points_awarded) from f where is_settled), 0),
        'side_pick_rate', (select case when count(*) > 0 then round(100.0 * count(*) filter (where coalesce(combo_size, 0) > 0) / count(*)) else 0 end from f),
        'leagues', (select count(*) from public.prediction_leagues where tournament_id = p_tournament_id)),
      'confidence', (select coalesce(jsonb_object_agg(c, n), '{}'::jsonb) from (select coalesce(confidence_level, 'normal') c, count(*) n from f group by 1) z),
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'predictions', n) order by d), '[]'::jsonb) from (
          select created_at::date d, count(*) n from f where created_at > now() - interval '60 days' group by 1) z),
      'matches', (select coalesce(jsonb_agg(x order by x->>'date' desc nulls last), '[]'::jsonb) from (
          select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time,
            'status', m.status, 'score', case when m.home_score is not null then m.home_score || '-' || m.away_score end,
            'predictions', count(f.id), 'home_pct', round(100.0 * count(f.id) filter (where f.predicted_outcome = 'home') / nullif(count(f.id), 0)),
            'draw_pct', round(100.0 * count(f.id) filter (where f.predicted_outcome = 'draw') / nullif(count(f.id), 0)),
            'away_pct', round(100.0 * count(f.id) filter (where f.predicted_outcome = 'away') / nullif(count(f.id), 0)),
            'top_score', (select z.predicted_home_score || '-' || z.predicted_away_score from f z where z.match_id = m.id group by 1 order by count(*) desc limit 1),
            'correct_pct', round(100.0 * count(f.id) filter (where f.is_settled and f.actual_outcome = f.predicted_outcome) / nullif(count(f.id) filter (where f.is_settled and f.actual_outcome <> 'void'), 0)),
            'exact', count(f.id) filter (where f.is_settled and f.actual_payload->'items' @> '[{"key":"exact"}]'),
            'views', (select count(*) from ev where ev.match_id = m.id and ev.event_type = 'view')) x
          from public.matches m left join f on f.match_id = m.id
          where m.tournament_id = p_tournament_id
          group by m.id having count(f.id) > 0 or exists (select 1 from ev where ev.match_id = m.id)) z),
      'top', (select coalesce(jsonb_agg(jsonb_build_object('name', private.predictor_name(user_id), 'points', pts, 'picks', n, 'exact', ex) order by pts desc, ex desc), '[]'::jsonb) from (
          select user_id, sum(points_awarded) filter (where is_settled) pts, count(*) n,
            count(*) filter (where actual_payload->'items' @> '[{"key":"exact"}]') ex
          from f group by user_id order by 2 desc nulls last, 4 desc limit 10) z)));
end $function$;

create or replace function public.skor_set_predictions_enabled(p_tournament_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set predictions_enabled = coalesce(p_enabled, true) where id = p_tournament_id;
end $function$;

revoke all on function private.match_kickoff_at(public.matches), private.football_pick_points(int, int, jsonb, text, int, int, text, text),
  private.settle_football_predictions(text), private.predictor_name(text) from public, anon, authenticated;
grant execute on function public.skor_save_match_prediction(text, int, int, jsonb, text, text) to authenticated;
grant execute on function public.skor_prediction_leaderboard(text, text, uuid, int) to anon, authenticated;
grant execute on function public.skor_create_prediction_league(text, text), public.skor_join_prediction_league(text),
  public.skor_leave_prediction_league(uuid), public.skor_my_prediction_leagues() to authenticated;
grant execute on function public.skor_track_prediction_event(text, text, text, text), public.skor_match_prediction_split(text) to anon, authenticated;
grant execute on function public.skor_prediction_analytics(text), public.skor_set_predictions_enabled(text, boolean) to authenticated;
revoke execute on function public.skor_save_match_prediction(text, int, int, jsonb, text, text), public.skor_create_prediction_league(text, text),
  public.skor_join_prediction_league(text), public.skor_leave_prediction_league(uuid), public.skor_my_prediction_leagues(),
  public.skor_prediction_analytics(text), public.skor_set_predictions_enabled(text, boolean) from anon;

-- Score every football pick on matches that have already finished (or were cancelled).
do $$ declare r record; begin
  for r in select distinct f.match_id from public.fan_predictions f join public.matches m on m.id = f.match_id
           where f.pick_format is null and m.waug_event_id is null loop
    perform private.settle_football_predictions(r.match_id);
  end loop;
end $$;
-- Banter: a live thread per match and a fan wall per competition, with team colours, reactions,
-- replies, reporting, automatic hiding, organiser/moderator tools and engagement analytics.

alter table public.tournaments add column if not exists banter_enabled boolean not null default true;

create table if not exists public.banter_messages (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  match_id text references public.matches(id) on delete cascade,
  user_id uuid not null,
  side text check (side in ('home', 'away')),
  body text not null check (length(body) between 1 and 280),
  reply_to uuid references public.banter_messages(id) on delete set null,
  status text not null default 'visible' check (status in ('visible', 'hidden', 'removed')),
  hidden_reason text,
  moderated_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists banter_messages_thread_idx on public.banter_messages(tournament_id, match_id, created_at desc);
create index if not exists banter_messages_user_idx on public.banter_messages(user_id, created_at desc);

create table if not exists public.banter_reactions (
  message_id uuid not null references public.banter_messages(id) on delete cascade,
  user_id uuid not null,
  emoji text not null check (emoji in ('fire', 'laugh', 'clap', 'shock', 'cry')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create table if not exists public.banter_reports (
  message_id uuid not null references public.banter_messages(id) on delete cascade,
  reporter_id uuid not null,
  reason text not null default 'abuse' check (reason in ('abuse', 'hate', 'spam', 'other')),
  created_at timestamptz not null default now(),
  primary key (message_id, reporter_id)
);
create table if not exists public.banter_mutes (
  tournament_id text not null references public.tournaments(id) on delete cascade,
  user_id uuid not null,
  muted_until timestamptz not null,
  muted_by uuid,
  created_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
alter table public.banter_messages enable row level security;
alter table public.banter_reactions enable row level security;
alter table public.banter_reports enable row level security;
alter table public.banter_mutes enable row level security;
-- No direct table access: everything goes through the skor_banter_* functions below.

create or replace function private.predictor_name(p_user text)
returns text language sql stable security definer set search_path to '' as $function$
  select coalesce(
    (select nullif(trim(f.display_name), '') from public.fan_profiles f where f.user_id = p_user limit 1),
    (select case when array_length(regexp_split_to_array(trim(a.full_name), '\s+'), 1) > 1
                 then split_part(trim(a.full_name), ' ', 1) || ' ' || left(regexp_replace(trim(a.full_name), '^.*\s', ''), 1) || '.'
                 else nullif(trim(a.full_name), '') end from public.app_users a where a.id = p_user limit 1),
    'SKOR fan');
$function$;

create or replace function private.can_moderate_banter(p_tournament_id text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select auth.uid() is not null and (private.can_manage_tournament(p_tournament_id) or exists (
    select 1 from public.tournament_moderators m where m.tournament_id = p_tournament_id and m.user_id = auth.uid()::text
      and lower(coalesce(m.status, 'active')) in ('active', 'accepted', 'approved')));
$function$;

-- Masks strong swear words and slurs; organisers handle the rest through reports.
create or replace function private.banter_clean(p_text text)
returns text language sql immutable set search_path to '' as $function$
  select regexp_replace(trim(regexp_replace(p_text, '\s+', ' ', 'g')),
    '\m(f+u+c+k+\w*|s+h+i+t+\w*|b+i+t+c+h+\w*|c+u+n+t+\w*|n+i+g+g+\w*|w+h+o+r+e+\w*|b+a+s+t+a+r+d+\w*|d+i+c+k+h+e+a+d+\w*|m+o+t+h+e+r+f+\w*|a+s+s+h+o+l+e+\w*|o+l+o+s+h+o+\w*|a+s+h+a+w+o+\w*)\M',
    '****', 'gi');
$function$;

create or replace function private.banter_row(b public.banter_messages, p_moderator boolean)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object(
    'id', b.id, 'match_id', b.match_id, 'side', b.side, 'created_at', b.created_at, 'status', b.status,
    'body', case when b.status = 'visible' or p_moderator then b.body end,
    'hidden_reason', case when p_moderator then b.hidden_reason end,
    'name', private.predictor_name(b.user_id::text), 'mine', b.user_id = auth.uid(),
    'reply', (select jsonb_build_object('id', r.id, 'name', private.predictor_name(r.user_id::text), 'body', case when r.status = 'visible' then left(r.body, 90) end)
              from public.banter_messages r where r.id = b.reply_to),
    'reactions', (select coalesce(jsonb_object_agg(emoji, n), '{}'::jsonb) from (select emoji, count(*) n from public.banter_reactions x where x.message_id = b.id group by 1) z),
    'my_reactions', (select coalesce(jsonb_agg(emoji), '[]'::jsonb) from public.banter_reactions x where x.message_id = b.id and x.user_id = auth.uid()),
    'reports', case when p_moderator then (select count(*) from public.banter_reports x where x.message_id = b.id) end);
$function$;

-- Thread: one match (p_match) or the competition wall (p_match null). Newest first, paged with p_before.
create or replace function public.skor_banter_feed(p_tournament_id text, p_match text default null, p_before timestamptz default null, p_limit int default 40)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare t public.tournaments; m public.matches; modr boolean;
begin
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  if p_match is not null then select * into m from public.matches where id = p_match and tournament_id = t.id; end if;
  modr := private.can_moderate_banter(t.id);
  return jsonb_build_object(
    'enabled', t.banter_enabled, 'can_moderate', modr, 'signed_in', auth.uid() is not null,
    'muted_until', (select muted_until from public.banter_mutes x where x.tournament_id = t.id and x.user_id = auth.uid() and x.muted_until > now()),
    'match', case when m.id is not null then jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'status', m.status,
               'home_score', m.home_score, 'away_score', m.away_score) end,
    'counts', (select jsonb_build_object('home', count(*) filter (where side = 'home'), 'away', count(*) filter (where side = 'away'), 'total', count(*))
               from public.banter_messages x where x.tournament_id = t.id and x.match_id is not distinct from p_match and x.status = 'visible'),
    'messages', coalesce((select jsonb_agg(private.banter_row(x, modr) order by x.created_at desc) from (
        select * from public.banter_messages x where x.tournament_id = t.id and x.match_id is not distinct from p_match
          and (x.status = 'visible' or (modr and x.status = 'hidden') or (x.user_id = auth.uid() and x.status = 'hidden'))
          and (p_before is null or x.created_at < p_before)
        order by x.created_at desc limit greatest(1, least(coalesce(p_limit, 40), 100))) x), '[]'::jsonb));
end $function$;

create or replace function public.skor_banter_post(p_tournament_id text, p_match text, p_body text, p_side text default null, p_reply_to uuid default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments; b public.banter_messages; txt text;
begin
  if auth.uid() is null then raise exception 'Sign in to join the banter' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  if not t.banter_enabled then raise exception 'The organiser has turned banter off'; end if;
  if p_match is not null and not exists (select 1 from public.matches where id = p_match and tournament_id = t.id) then raise exception 'Match not found'; end if;
  if exists (select 1 from public.banter_mutes x where x.tournament_id = t.id and x.user_id = auth.uid() and x.muted_until > now()) then
    raise exception 'You are muted in this competition for now'; end if;
  txt := private.banter_clean(coalesce(p_body, ''));
  if length(txt) = 0 then raise exception 'Write something first'; end if;
  if length(txt) > 280 then raise exception 'Keep it under 280 characters'; end if;
  if txt ~* '(https?://|www\.|\.com\M|wa\.me|t\.me)' and not private.can_moderate_banter(t.id) then raise exception 'Links are not allowed in banter'; end if;
  if (select count(*) from public.banter_messages x where x.user_id = auth.uid() and x.created_at > now() - interval '30 seconds') >= 5 then
    raise exception 'Slow down a little, then post again'; end if;
  if exists (select 1 from public.banter_messages x where x.user_id = auth.uid() and x.tournament_id = t.id and x.body = txt and x.created_at > now() - interval '5 minutes') then
    raise exception 'You already posted that'; end if;
  if p_reply_to is not null and not exists (select 1 from public.banter_messages x where x.id = p_reply_to and x.tournament_id = t.id) then p_reply_to := null; end if;
  insert into public.banter_messages (tournament_id, match_id, user_id, side, body, reply_to)
  values (t.id, p_match, auth.uid(), case when p_side in ('home', 'away') then p_side end, txt, p_reply_to) returning * into b;
  return private.banter_row(b, false);
end $function$;

create or replace function public.skor_banter_react(p_message uuid, p_emoji text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare b public.banter_messages;
begin
  if auth.uid() is null then raise exception 'Sign in to react' using errcode = '42501'; end if;
  select * into b from public.banter_messages where id = p_message and status = 'visible';
  if b.id is null then raise exception 'Message not found'; end if;
  if p_emoji not in ('fire', 'laugh', 'clap', 'shock', 'cry') then raise exception 'Unknown reaction'; end if;
  if exists (select 1 from public.banter_reactions where message_id = b.id and user_id = auth.uid() and emoji = p_emoji) then
    delete from public.banter_reactions where message_id = b.id and user_id = auth.uid() and emoji = p_emoji;
  else
    insert into public.banter_reactions (message_id, user_id, emoji) values (b.id, auth.uid(), p_emoji);
  end if;
  return private.banter_row(b, false);
end $function$;

-- Three reports from different fans hide a message until a moderator reviews it.
create or replace function public.skor_banter_report(p_message uuid, p_reason text default 'abuse')
returns void language plpgsql security definer set search_path to '' as $function$
declare b public.banter_messages;
begin
  if auth.uid() is null then raise exception 'Sign in to report' using errcode = '42501'; end if;
  select * into b from public.banter_messages where id = p_message;
  if b.id is null then raise exception 'Message not found'; end if;
  if b.user_id = auth.uid() then raise exception 'You cannot report your own message'; end if;
  insert into public.banter_reports (message_id, reporter_id, reason)
  values (b.id, auth.uid(), case when p_reason in ('abuse', 'hate', 'spam', 'other') then p_reason else 'other' end) on conflict do nothing;
  if b.status = 'visible' and (select count(*) from public.banter_reports where message_id = b.id) >= 3 then
    update public.banter_messages set status = 'hidden', hidden_reason = 'Hidden after fan reports' where id = b.id;
  end if;
end $function$;

create or replace function public.skor_banter_delete(p_message uuid)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  update public.banter_messages set status = 'removed', hidden_reason = 'Deleted by author' where id = p_message and user_id = auth.uid();
  if not found then raise exception 'You can only delete your own messages'; end if;
end $function$;

-- Moderator actions: hide, restore, remove; optionally mute the author for some hours.
create or replace function public.skor_banter_moderate(p_message uuid, p_action text, p_mute_hours int default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare b public.banter_messages;
begin
  select * into b from public.banter_messages where id = p_message;
  if b.id is null then raise exception 'Message not found'; end if;
  if not private.can_moderate_banter(b.tournament_id) then raise exception 'Moderator access required' using errcode = '42501'; end if;
  if p_action = 'hide' then update public.banter_messages set status = 'hidden', hidden_reason = 'Hidden by moderator', moderated_by = auth.uid() where id = b.id;
  elsif p_action = 'restore' then update public.banter_messages set status = 'visible', hidden_reason = null, moderated_by = auth.uid() where id = b.id; delete from public.banter_reports where message_id = b.id;
  elsif p_action = 'remove' then update public.banter_messages set status = 'removed', hidden_reason = 'Removed by moderator', moderated_by = auth.uid() where id = b.id;
  elsif p_action is distinct from 'mute' then raise exception 'Unknown action'; end if;
  if coalesce(p_mute_hours, 0) > 0 then
    insert into public.banter_mutes (tournament_id, user_id, muted_until, muted_by) values (b.tournament_id, b.user_id, now() + make_interval(hours => least(p_mute_hours, 24 * 90)), auth.uid())
    on conflict (tournament_id, user_id) do update set muted_until = excluded.muted_until, muted_by = excluded.muted_by;
  end if;
end $function$;

create or replace function public.skor_set_banter_enabled(p_tournament_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set banter_enabled = coalesce(p_enabled, true) where id = p_tournament_id;
end $function$;

-- Organiser dashboard: activity, team split, busiest matches, top fans, and the review queue.
create or replace function public.skor_banter_analytics(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if not private.can_moderate_banter(p_tournament_id) then raise exception 'Moderator access required' using errcode = '42501'; end if;
  return (with b as (select * from public.banter_messages where tournament_id = p_tournament_id)
    select jsonb_build_object(
      'enabled', (select banter_enabled from public.tournaments where id = p_tournament_id),
      'totals', jsonb_build_object(
        'messages', (select count(*) from b where status <> 'removed'),
        'fans', (select count(distinct user_id) from b),
        'reactions', (select count(*) from public.banter_reactions r join b on b.id = r.message_id),
        'replies', (select count(*) from b where reply_to is not null),
        'reports', (select count(*) from public.banter_reports r join b on b.id = r.message_id),
        'hidden', (select count(*) from b where status = 'hidden'),
        'muted', (select count(*) from public.banter_mutes where tournament_id = p_tournament_id and muted_until > now()),
        'last_7_days', (select count(*) from b where created_at > now() - interval '7 days')),
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'messages', n) order by d), '[]'::jsonb) from (
          select created_at::date d, count(*) n from b where created_at > now() - interval '30 days' group by 1) z),
      'matches', (select coalesce(jsonb_agg(x order by (x->>'messages')::int desc), '[]'::jsonb) from (
          select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date,
            'messages', count(*), 'home_fans', count(*) filter (where b.side = 'home'), 'away_fans', count(*) filter (where b.side = 'away'),
            'fans', count(distinct b.user_id)) x
          from b join public.matches m on m.id = b.match_id where b.status <> 'removed' group by m.id order by count(*) desc limit 15) z),
      'top_fans', (select coalesce(jsonb_agg(jsonb_build_object('name', private.predictor_name(user_id::text), 'messages', n, 'reactions', r) order by n desc), '[]'::jsonb) from (
          select b.user_id, count(*) n, (select count(*) from public.banter_reactions x join public.banter_messages y on y.id = x.message_id where y.user_id = b.user_id and y.tournament_id = p_tournament_id) r
          from b where status = 'visible' group by b.user_id order by 2 desc limit 10) z),
      'queue', (select coalesce(jsonb_agg(private.banter_row(q, true) order by q.created_at desc), '[]'::jsonb) from (
          select * from b where status = 'hidden' or (status = 'visible' and exists (select 1 from public.banter_reports r where r.message_id = b.id))
          order by created_at desc limit 50) q)));
end $function$;

revoke all on function private.can_moderate_banter(text), private.banter_clean(text), private.banter_row(public.banter_messages, boolean) from public, anon, authenticated;
grant execute on function public.skor_banter_feed(text, text, timestamptz, int) to anon, authenticated;
grant execute on function public.skor_banter_post(text, text, text, text, uuid), public.skor_banter_react(uuid, text), public.skor_banter_report(uuid, text),
  public.skor_banter_delete(uuid), public.skor_banter_moderate(uuid, text, int), public.skor_set_banter_enabled(text, boolean),
  public.skor_banter_analytics(text) to authenticated;
revoke execute on function public.skor_banter_post(text, text, text, text, uuid), public.skor_banter_react(uuid, text), public.skor_banter_report(uuid, text),
  public.skor_banter_delete(uuid), public.skor_banter_moderate(uuid, text, int), public.skor_set_banter_enabled(text, boolean),
  public.skor_banter_analytics(text) from anon;
-- SKOR Fantasy: pick 11 players from a competition, captain doubles, points come from the
-- official player match records (goals, assists, clean sheets, saves, cards, MOTM).
-- A round is a matchday (matches.round_number, or the match date when no round is set).
-- Changes are free until the first kickoff of the next round; each round keeps the squad that was set at its deadline.
-- Run after 20261103120000_prediction_platform.sql (private leagues are shared with SKOR Predict).

alter table public.tournaments add column if not exists fantasy_enabled boolean not null default true;

create table if not exists public.fantasy_teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  user_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, user_id)
);
create table if not exists public.fantasy_picks (
  team_id uuid not null references public.fantasy_teams(id) on delete cascade,
  round_no int not null,
  player_id text not null,
  slot text not null check (slot in ('GK', 'DEF', 'MID', 'FWD')),
  is_captain boolean not null default false,
  is_vice boolean not null default false,
  primary key (team_id, round_no, player_id)
);
create index if not exists fantasy_picks_player_idx on public.fantasy_picks(player_id);
alter table public.fantasy_teams enable row level security;
alter table public.fantasy_picks enable row level security;
-- No direct access: read and written through the skor_fantasy_* functions.

create or replace function private.match_kickoff_at(m public.matches)
returns timestamptz language sql immutable set search_path to '' as $function$
  select case when m.match_date is null then null
              when coalesce(m.match_time, '') ~ '^\d{1,2}:\d{2}' then (m.match_date + substring(m.match_time from '^\d{1,2}:\d{2}')::time) at time zone 'Africa/Lagos'
              else (m.match_date + time '23:59') at time zone 'Africa/Lagos' end;
$function$;

create or replace function private.fantasy_round_no(m public.matches)
returns int language sql immutable set search_path to '' as $function$
  select coalesce(m.round_number, case when m.match_date is not null then 100000 + (m.match_date - date '2000-01-01') end);
$function$;

create or replace function private.fantasy_slot(p_position text)
returns text language sql immutable set search_path to '' as $function$
  select case when p_position ~* '^\s*(gk|goal|keeper)' then 'GK'
              when p_position ~* '(def|back|\mcb\M|\mrb\M|\mlb\M|wb\M|sweeper|stopper)' then 'DEF'
              when p_position ~* '(forw|wing|strik|attack|\mst\M|\mcf\M|\mfw\M|\mrw\M|\mlw\M|\mss\M)' then 'FWD'
              else 'MID' end;
$function$;

create or replace function private.predictor_name(p_user text)
returns text language sql stable security definer set search_path to '' as $function$
  select coalesce(
    (select nullif(trim(f.display_name), '') from public.fan_profiles f where f.user_id = p_user limit 1),
    (select case when array_length(regexp_split_to_array(trim(a.full_name), '\s+'), 1) > 1
                 then split_part(trim(a.full_name), ' ', 1) || ' ' || left(regexp_replace(trim(a.full_name), '^.*\s', ''), 1) || '.'
                 else nullif(trim(a.full_name), '') end from public.app_users a where a.id = p_user limit 1),
    'SKOR fan');
$function$;

-- Points per player per round, from finished matches.
create or replace function private.fantasy_player_points(p_tournament_id text)
returns table (round_no int, player_id text, pts int, played boolean, detail jsonb)
language sql stable security definer set search_path to '' as $function$
  with rec as (
    select private.fantasy_round_no(m) rn, tp.id pid, private.fantasy_slot(tp.position) slot, r.*
    from public.player_match_records r
    join public.matches m on m.id = r.match_id
    join public.tournament_players tp on tp.id = r.tournament_player_id
    where m.tournament_id = p_tournament_id and lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time')
  ), scored as (
    select rn, pid, slot,
      (coalesce(appearance, false) or coalesce(appearance_confirmed, false) or coalesce(is_starter, false) or coalesce(minutes_played, 0) > 0) played,
      (coalesce(minutes_played, 0) >= 60 or (minutes_played is null and coalesce(is_starter, false))) long_game,
      coalesce(goals, 0) g, coalesce(assists, 0) a, coalesce(clean_sheet, false) cs, coalesce(goals_conceded, 0) gc,
      coalesce(goalkeeper_saves, 0) sv, coalesce(penalties_saved, 0) ps, coalesce(penalties_missed, 0) pm,
      coalesce(yellow_cards, 0) yc, coalesce(red_cards, 0) rc, coalesce(own_goals, 0) og, coalesce(player_of_match, false) motm
    from rec
  ), pts as (
    select rn, pid, played,
      jsonb_strip_nulls(jsonb_build_object(
        'appearance', case when played then case when long_game then 2 else 1 end end,
        'goals', nullif(g * case slot when 'GK' then 6 when 'DEF' then 6 when 'MID' then 5 else 4 end, 0),
        'assists', nullif(a * 3, 0),
        'clean_sheet', case when cs and played and long_game then nullif(case slot when 'GK' then 4 when 'DEF' then 4 when 'MID' then 1 else 0 end, 0) end,
        'conceded', case when slot in ('GK', 'DEF') and played then nullif(-(gc / 2), 0) end,
        'saves', nullif(sv / 3, 0), 'penalty_saves', nullif(ps * 5, 0), 'penalty_misses', nullif(pm * -2, 0),
        'yellow', nullif(yc * -1, 0), 'red', nullif(rc * -3, 0), 'own_goals', nullif(og * -2, 0),
        'motm', case when motm then 3 end)) d
    from scored
  )
  select rn, pid, sum((select coalesce(sum(value::int), 0) from jsonb_each_text(d)))::int, bool_or(played),
    (select jsonb_object_agg(k, s) from (select e.key k, sum(e.value::int) s from pts p2, jsonb_each_text(p2.d) e where p2.rn = pts.rn and p2.pid = pts.pid group by 1) z)
  from pts group by rn, pid;
$function$;

-- Team points per round. Each round uses the latest squad saved on or before it. Captain doubles;
-- if the captain did not play, the vice-captain doubles instead.
create or replace function private.fantasy_team_scores(p_tournament_id text)
returns table (team_id uuid, round_no int, pts int)
language sql stable security definer set search_path to '' as $function$
  with pp as (select * from private.fantasy_player_points(p_tournament_id)),
  rounds as (select distinct pp.round_no from pp),
  squad as (
    select t.id tid, r.round_no rn, p.player_id, p.is_captain, p.is_vice
    from public.fantasy_teams t cross join rounds r
    join lateral (select max(x.round_no) snap from public.fantasy_picks x where x.team_id = t.id and x.round_no <= r.round_no) s on s.snap is not null
    join public.fantasy_picks p on p.team_id = t.id and p.round_no = s.snap
    where t.tournament_id = p_tournament_id
  ), scored as (
    select s.*, coalesce(pp.pts, 0) pts, coalesce(pp.played, false) played
    from squad s left join pp on pp.round_no = s.rn and pp.player_id = s.player_id
  ), cap as (select tid, rn, bool_or(is_captain and played) cap_played from scored group by 1, 2)
  select s.tid, s.rn, sum(s.pts * case when (s.is_captain and c.cap_played) or (s.is_vice and not c.cap_played and s.played) then 2 else 1 end)::int
  from scored s join cap c on c.tid = s.tid and c.rn = s.rn group by 1, 2;
$function$;

-- The next round that has not kicked off, with its deadline (first kickoff).
create or replace function private.fantasy_open_round(p_tournament_id text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  with r as (
    select private.fantasy_round_no(m) rn, min(private.match_kickoff_at(m)) deadline, min(m.round_name) round_name, min(m.match_date) first_date,
      bool_and(lower(coalesce(m.status, 'scheduled')) in ('scheduled', 'upcoming', 'not started', 'not_started') and private.match_kickoff_at(m) > now()) all_open
    from public.matches m where m.tournament_id = p_tournament_id and m.match_date is not null
    group by 1
  )
  select jsonb_build_object('round_no', rn, 'deadline', deadline,
    'label', case when rn < 100000 then coalesce(round_name, 'Round ' || rn) else 'Matchday ' || to_char(first_date, 'DD Mon') end)
  from r where all_open order by rn limit 1;
$function$;

create or replace function private.fantasy_pool(p_tournament_id text)
returns table (id text, name text, team_id text, team_name text, slot text, jersey int)
language sql stable security definer set search_path to '' as $function$
  select tp.id, tp.display_name, tp.team_id, t.name, private.fantasy_slot(tp.position), tp.jersey_number
  from public.tournament_players tp left join public.teams t on t.id = tp.team_id
  where tp.tournament_id = p_tournament_id and tp.team_id is not null and coalesce(trim(tp.display_name), '') <> ''
    and lower(coalesce(tp.status, 'approved')) not in ('pending', 'pending_approval', 'submitted', 'rejected', 'removed', 'withdrawn');
$function$;

create or replace function public.skor_fantasy_state(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare t public.tournaments; team public.fantasy_teams; open_round jsonb; snap int;
begin
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  open_round := private.fantasy_open_round(t.id);
  if auth.uid() is not null then select * into team from public.fantasy_teams where tournament_id = t.id and user_id = auth.uid(); end if;
  if team.id is not null then select max(round_no) into snap from public.fantasy_picks where team_id = team.id; end if;
  return (with pp as (select * from private.fantasy_player_points(t.id)),
    totals as (select player_id, sum(pts)::int pts, count(*) filter (where played)::int apps from pp group by 1),
    owners as (select p.player_id, count(distinct p.team_id) n from public.fantasy_picks p join public.fantasy_teams ft on ft.id = p.team_id
               where ft.tournament_id = t.id and p.round_no = (select max(x.round_no) from public.fantasy_picks x where x.team_id = p.team_id) group by 1),
    managers as (select count(*) n from public.fantasy_teams where tournament_id = t.id),
    scores as (select * from private.fantasy_team_scores(t.id)),
    ranked as (select s.team_id, sum(s.pts)::int total, rank() over (order by sum(s.pts) desc) pos from scores s group by 1)
  select jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url),
    'enabled', t.fantasy_enabled, 'signed_in', auth.uid() is not null, 'open_round', open_round,
    'rules', jsonb_build_object('squad', 11, 'GK', jsonb_build_array(1, 1), 'DEF', jsonb_build_array(3, 5), 'MID', jsonb_build_array(2, 5), 'FWD', jsonb_build_array(1, 3), 'per_team', 3),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'team_id', p.team_id, 'team', p.team_name, 'slot', p.slot, 'jersey', p.jersey,
                  'points', coalesce(tt.pts, 0), 'apps', coalesce(tt.apps, 0),
                  'owned_pct', case when (select n from managers) > 0 then round(100.0 * coalesce(o.n, 0) / (select n from managers)) else 0 end) order by coalesce(tt.pts, 0) desc, p.name)
                from private.fantasy_pool(t.id) p left join totals tt on tt.player_id = p.id left join owners o on o.player_id = p.id), '[]'::jsonb),
    'team', case when team.id is not null then jsonb_build_object('id', team.id, 'name', team.name,
              'saved_round', snap, 'picks', (select coalesce(jsonb_agg(jsonb_build_object('player_id', player_id, 'slot', slot, 'captain', is_captain, 'vice', is_vice)), '[]'::jsonb) from public.fantasy_picks where team_id = team.id and round_no = snap),
              'total', coalesce((select total from ranked where team_id = team.id), 0), 'rank', (select pos from ranked where team_id = team.id),
              'history', (select coalesce(jsonb_agg(jsonb_build_object('round_no', round_no, 'points', pts) order by round_no), '[]'::jsonb) from scores where scores.team_id = team.id)) end,
    'managers', (select n from managers)));
end $function$;

-- Save the squad for the open round. p_players: [{ "id": "<tournament_player id>", "captain": true, "vice": false }, ...]
create or replace function public.skor_fantasy_save_team(p_tournament_id text, p_name text, p_players jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments; team public.fantasy_teams; r jsonb; rn int; ids text[]; cap text; vice text; c record;
begin
  if auth.uid() is null then raise exception 'Sign in to play fantasy' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  if not t.fantasy_enabled then raise exception 'The organiser has turned fantasy off'; end if;
  r := private.fantasy_open_round(t.id);
  if r is null then raise exception 'No upcoming round is open for changes'; end if;
  rn := (r->>'round_no')::int;
  if jsonb_typeof(p_players) <> 'array' then raise exception 'Choose your players'; end if;
  select array_agg(distinct x->>'id'), max(x->>'id') filter (where (x->>'captain')::boolean), max(x->>'id') filter (where (x->>'vice')::boolean)
    into ids, cap, vice from jsonb_array_elements(p_players) x;
  if coalesce(array_length(ids, 1), 0) <> 11 then raise exception 'Pick exactly 11 different players'; end if;
  if (select count(*) from private.fantasy_pool(t.id) p where p.id = any(ids)) <> 11 then raise exception 'Some players are not approved in this competition'; end if;
  select count(*) filter (where slot = 'GK') gk, count(*) filter (where slot = 'DEF') def, count(*) filter (where slot = 'MID') mid, count(*) filter (where slot = 'FWD') fwd
    into c from private.fantasy_pool(t.id) p where p.id = any(ids);
  if c.gk <> 1 then raise exception 'Pick exactly 1 goalkeeper'; end if;
  if c.def not between 3 and 5 then raise exception 'Pick 3 to 5 defenders'; end if;
  if c.mid not between 2 and 5 then raise exception 'Pick 2 to 5 midfielders'; end if;
  if c.fwd not between 1 and 3 then raise exception 'Pick 1 to 3 forwards'; end if;
  if exists (select 1 from private.fantasy_pool(t.id) p where p.id = any(ids) group by p.team_id having count(*) > 3) then raise exception 'No more than 3 players from one team'; end if;
  if cap is null or not cap = any(ids) then raise exception 'Choose a captain'; end if;
  if vice is null or not vice = any(ids) or vice = cap then raise exception 'Choose a different vice-captain'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Name your team'; end if;
  insert into public.fantasy_teams (tournament_id, user_id, name) values (t.id, auth.uid(), left(trim(p_name), 40))
  on conflict (tournament_id, user_id) do update set name = excluded.name, updated_at = now() returning * into team;
  delete from public.fantasy_picks where team_id = team.id and round_no = rn;
  insert into public.fantasy_picks (team_id, round_no, player_id, slot, is_captain, is_vice)
  select team.id, rn, p.id, p.slot, p.id = cap, p.id = vice from private.fantasy_pool(t.id) p where p.id = any(ids);
  return jsonb_build_object('team_id', team.id, 'round', r);
end $function$;

-- Table for a competition, optionally one round or one private league (shared with SKOR Predict).
create or replace function public.skor_fantasy_leaderboard(p_tournament_id text, p_league uuid default null, p_round int default null, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if p_league is not null and (auth.uid() is null or not exists (select 1 from public.prediction_league_members where league_id = p_league and user_id = auth.uid())) then
    raise exception 'Join this league to see its table' using errcode = '42501';
  end if;
  return (with s as (select * from private.fantasy_team_scores(p_tournament_id) where p_round is null or round_no = p_round),
    agg as (select ft.id, ft.name, ft.user_id, coalesce(sum(s.pts), 0)::int total, (select s2.pts from s s2 where s2.team_id = ft.id order by s2.round_no desc limit 1) last_round
            from public.fantasy_teams ft left join s on s.team_id = ft.id
            where ft.tournament_id = p_tournament_id
              and (p_league is null or ft.user_id in (select user_id from public.prediction_league_members where league_id = p_league))
            group by ft.id),
    ranked as (select a.*, rank() over (order by total desc) pos from agg a)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', pos, 'team', name, 'manager', private.predictor_name(user_id::text), 'points', total,
                'last_round', last_round, 'me', user_id = auth.uid()) order by pos, name) from (select * from ranked order by pos limit greatest(1, least(coalesce(p_limit, 50), 200))) x), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', pos, 'points', total, 'team', name) from ranked where user_id = auth.uid()),
    'teams', (select count(*) from agg)));
end $function$;

create or replace function public.skor_set_fantasy_enabled(p_tournament_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set fantasy_enabled = coalesce(p_enabled, true) where id = p_tournament_id;
end $function$;

create or replace function public.skor_fantasy_analytics(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return (with ft as (select * from public.fantasy_teams where tournament_id = p_tournament_id),
    cur as (select p.* from public.fantasy_picks p join ft on ft.id = p.team_id where p.round_no = (select max(x.round_no) from public.fantasy_picks x where x.team_id = p.team_id)),
    pool as (select * from private.fantasy_pool(p_tournament_id)),
    pp as (select * from private.fantasy_player_points(p_tournament_id)),
    sc as (select * from private.fantasy_team_scores(p_tournament_id))
  select jsonb_build_object(
    'enabled', (select fantasy_enabled from public.tournaments where id = p_tournament_id),
    'open_round', private.fantasy_open_round(p_tournament_id),
    'totals', jsonb_build_object('teams', (select count(*) from ft), 'new_7_days', (select count(*) from ft where created_at > now() - interval '7 days'),
      'updated_7_days', (select count(*) from ft where updated_at > now() - interval '7 days'),
      'avg_points', (select round(avg(t)) from (select sum(pts) t from sc group by team_id) z), 'rounds_scored', (select count(distinct round_no) from sc)),
    'most_picked', (select coalesce(jsonb_agg(jsonb_build_object('name', pool.name, 'team', pool.team_name, 'slot', pool.slot, 'teams', n, 'captain', c) order by n desc), '[]'::jsonb) from (
        select player_id, count(*) n, count(*) filter (where is_captain) c from cur group by 1 order by 2 desc limit 10) z join pool on pool.id = z.player_id),
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object('round_no', round_no, 'avg', a, 'best', b) order by round_no), '[]'::jsonb) from (
        select round_no, round(avg(pts)) a, max(pts) b from sc group by 1) z),
    'top_players', (select coalesce(jsonb_agg(jsonb_build_object('name', pool.name, 'team', pool.team_name, 'slot', pool.slot, 'points', t) order by t desc), '[]'::jsonb) from (
        select player_id, sum(pts) t from pp group by 1 order by 2 desc limit 10) z join pool on pool.id = z.player_id),
    'top_teams', (select coalesce(jsonb_agg(jsonb_build_object('team', ft.name, 'manager', private.predictor_name(ft.user_id::text), 'points', t) order by t desc), '[]'::jsonb) from (
        select team_id, sum(pts) t from sc group by 1 order by 2 desc limit 10) z join ft on ft.id = z.team_id)));
end $function$;

revoke all on function private.fantasy_round_no(public.matches), private.fantasy_slot(text), private.fantasy_player_points(text), private.fantasy_team_scores(text),
  private.fantasy_open_round(text), private.fantasy_pool(text) from public, anon, authenticated;
grant execute on function public.skor_fantasy_state(text), public.skor_fantasy_leaderboard(text, uuid, int, int) to anon, authenticated;
grant execute on function public.skor_fantasy_save_team(text, text, jsonb), public.skor_set_fantasy_enabled(text, boolean), public.skor_fantasy_analytics(text) to authenticated;
revoke execute on function public.skor_fantasy_save_team(text, text, jsonb), public.skor_set_fantasy_enabled(text, boolean), public.skor_fantasy_analytics(text) from anon;
-- Team of the Week: SKOR proposes a stats XI from the round's player match records, fans vote
-- from a shortlist per position, the final XI blends both (organiser sets the weight and can
-- override), then it is published with a Player of the Week.
-- Automatic mode (default on): 20 minutes after the last match of a round finishes, the shortlist is
-- built and voting opens for 48 hours; when voting closes the blended XI is published.

alter table public.tournaments add column if not exists totw_auto boolean not null default true;

create table if not exists public.totw_rounds (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  round_no int not null,
  label text not null,
  formation text not null default '4-3-3',
  stats_weight int not null default 60 check (stats_weight between 0 and 100),
  status text not null default 'draft' check (status in ('draft', 'voting', 'published')),
  voting_closes_at timestamptz,
  final jsonb,
  potw_player_id text,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (tournament_id, round_no)
);
create table if not exists public.totw_nominees (
  round_id uuid not null references public.totw_rounds(id) on delete cascade,
  player_id text not null,
  slot text not null check (slot in ('GK', 'DEF', 'MID', 'FWD')),
  team_id text,
  stats_score numeric not null,
  detail jsonb not null default '{}'::jsonb,
  primary key (round_id, player_id)
);
create table if not exists public.totw_votes (
  id bigint generated always as identity primary key,
  round_id uuid not null references public.totw_rounds(id) on delete cascade,
  user_id uuid,
  session_id text,
  picks jsonb not null,
  channel text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists totw_votes_user_once on public.totw_votes(round_id, user_id) where user_id is not null;
create unique index if not exists totw_votes_guest_once on public.totw_votes(round_id, session_id) where user_id is null;
alter table public.totw_rounds enable row level security;
alter table public.totw_nominees enable row level security;
alter table public.totw_votes enable row level security;
-- No direct access: everything goes through the skor_totw_* functions.

-- Shared helpers (same definitions as the fantasy migration, safe to re-run).
create or replace function private.match_kickoff_at(m public.matches)
returns timestamptz language sql immutable set search_path to '' as $function$
  select case when m.match_date is null then null
              when coalesce(m.match_time, '') ~ '^\d{1,2}:\d{2}' then (m.match_date + substring(m.match_time from '^\d{1,2}:\d{2}')::time) at time zone 'Africa/Lagos'
              else (m.match_date + time '23:59') at time zone 'Africa/Lagos' end;
$function$;
create or replace function private.fantasy_round_no(m public.matches)
returns int language sql immutable set search_path to '' as $function$
  select coalesce(m.round_number, case when m.match_date is not null then 100000 + (m.match_date - date '2000-01-01') end);
$function$;
create or replace function private.fantasy_slot(p_position text)
returns text language sql immutable set search_path to '' as $function$
  select case when p_position ~* '^\s*(gk|goal|keeper)' then 'GK'
              when p_position ~* '(def|back|\mcb\M|\mrb\M|\mlb\M|wb\M|sweeper|stopper)' then 'DEF'
              when p_position ~* '(forw|wing|strik|attack|\mst\M|\mcf\M|\mfw\M|\mrw\M|\mlw\M|\mss\M)' then 'FWD'
              else 'MID' end;
$function$;

-- '4-3-3' -> {"GK":1,"DEF":4,"MID":3,"FWD":3}; middle lines count as midfield (4-2-3-1 -> 4 DEF, 5 MID, 1 FWD).
create or replace function private.totw_slots(p_formation text)
returns jsonb language plpgsql immutable set search_path to '' as $function$
declare parts int[];
begin
  if p_formation !~ '^[1-6](-[1-6]){2,3}$' then return null; end if;
  parts := string_to_array(p_formation, '-')::int[];
  if (select sum(x) from unnest(parts) x) <> 10 then return null; end if;
  return jsonb_build_object('GK', 1, 'DEF', parts[1], 'FWD', parts[array_length(parts, 1)],
    'MID', (select sum(parts[i]) from generate_subscripts(parts, 1) i where i > 1 and i < array_length(parts, 1)));
end $function$;

create or replace function private.totw_round_label(p_tournament_id text, p_round_no int)
returns text language sql stable security definer set search_path to '' as $function$
  select case when p_round_no < 100000 then coalesce((select min(m.round_name) from public.matches m where m.tournament_id = p_tournament_id and m.round_number = p_round_no), 'Round ' || p_round_no)
              else 'Matchday ' || to_char(date '2000-01-01' + (p_round_no - 100000), 'DD Mon') end;
$function$;

-- Score every player who played in the round. Uses the SKOR rating when there is one; otherwise a simple
-- contribution score. Players with two matches in the round get their average.
create or replace function private.totw_candidates(p_tournament_id text, p_round_no int)
returns table (player_id text, slot text, team_id text, stats_score numeric, detail jsonb)
language sql stable security definer set search_path to '' as $function$
  -- slot is null when neither the registration, the match record nor the lineup says where the player plays.
  with rec as (
    select tp.id pid,
      case when exists (select 1 from public.match_player_participation pp where pp.match_id = m.id and pp.tournament_player_id = tp.id and pp.is_goalkeeper) then 'GK'
           when coalesce(nullif(trim(tp.position), ''), nullif(trim(r.position_played), '')) is null then null
           else private.fantasy_slot(coalesce(nullif(trim(tp.position), ''), r.position_played)) end slot,
      tp.team_id tid, m.id mid,
      case when tp.team_id = m.home_team_id then m.away_team_name else m.home_team_name end opponent,
      case when tp.team_id = m.home_team_id then m.home_score || '-' || m.away_score else m.away_score || '-' || m.home_score end score_line,
      r.rating, coalesce(r.goals, 0) g, coalesce(r.assists, 0) a, coalesce(r.clean_sheet, false) cs, coalesce(r.goalkeeper_saves, 0) sv,
      coalesce(r.player_of_match, false) motm, coalesce(r.yellow_cards, 0) yc, coalesce(r.red_cards, 0) rc, coalesce(r.own_goals, 0) og, r.minutes_played
    from public.player_match_records r
    join public.matches m on m.id = r.match_id
    join public.tournament_players tp on tp.id = r.tournament_player_id
    where m.tournament_id = p_tournament_id and private.fantasy_round_no(m) = p_round_no
      and lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time')
      and (coalesce(r.appearance, false) or coalesce(r.appearance_confirmed, false) or coalesce(r.is_starter, false) or coalesce(r.minutes_played, 0) > 0)
  ), scored as (
    select *, least(10, greatest(3, coalesce(rating,
      6.0 + g * 1.0 + a * 0.6 + case when cs and coalesce(slot, 'MID') in ('GK', 'DEF') then 0.8 else 0 end + (sv / 3) * 0.2
          + case when motm then 0.7 else 0 end - yc * 0.2 - rc * 1.0 - og * 0.5))) s
    from rec
  )
  select pid, min(slot), min(tid), round(avg(s)::numeric, 2),
    jsonb_build_object('position_known', min(slot) is not null, 'goals', sum(g), 'assists', sum(a), 'clean_sheets', count(*) filter (where cs), 'saves', sum(sv), 'motm', bool_or(motm),
      'rating', round(avg(rating)::numeric, 1), 'matches', count(*), 'minutes', sum(minutes_played),
      'line', string_agg('vs ' || coalesce(opponent, '?') || coalesce(' ' || score_line, ''), ', '))
  from scored group by pid;
$function$;

-- Build (or rebuild) the shortlist and stats XI for a round.
create or replace function private.totw_generate(p_tournament_id text, p_round_no int, p_formation text default null, p_status text default 'draft', p_hours int default 48, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds; slots jsonb; s text; need int; pass int;
begin
  select * into r from public.totw_rounds where tournament_id = p_tournament_id and round_no = p_round_no;
  if r.status = 'published' then raise exception 'This Team of the Week is already published'; end if;
  if r.id is not null and exists (select 1 from public.totw_votes v where v.round_id = r.id) and p_formation is distinct from r.formation and p_formation is not null then
    raise exception 'Fans have already voted; the formation can no longer change';
  end if;
  slots := private.totw_slots(coalesce(p_formation, r.formation, '4-3-3'));
  if slots is null then raise exception 'Unknown formation'; end if;
  if not exists (select 1 from private.totw_candidates(p_tournament_id, p_round_no)) then raise exception 'No player match records for this round yet'; end if;
  insert into public.totw_rounds (tournament_id, round_no, label, formation, status, voting_closes_at, created_by)
  values (p_tournament_id, p_round_no, private.totw_round_label(p_tournament_id, p_round_no), coalesce(p_formation, '4-3-3'), p_status,
          case when p_status = 'voting' then now() + make_interval(hours => greatest(1, least(coalesce(p_hours, 48), 336))) end, p_actor)
  on conflict (tournament_id, round_no) do update set formation = coalesce(p_formation, totw_rounds.formation),
    status = case when totw_rounds.status = 'voting' then 'voting' else excluded.status end,
    voting_closes_at = coalesce(totw_rounds.voting_closes_at, excluded.voting_closes_at)
  returning * into r;
  -- Shortlist: about twice the places per position, at least 3 nominees. Players whose position is unknown
  -- fill positions that are short (goalkeeper first), best score first.
  delete from public.totw_nominees where round_id = r.id;
  create temp table if not exists skor_totw_pool (player_id text, slot text, team_id text, stats_score numeric, detail jsonb) on commit drop;
  truncate skor_totw_pool;
  insert into skor_totw_pool select * from private.totw_candidates(p_tournament_id, p_round_no);
  foreach s in array array['GK', 'DEF', 'MID', 'FWD'] loop
    need := (slots->>s)::int;
    insert into public.totw_nominees (round_id, player_id, slot, team_id, stats_score, detail)
    select r.id, c.player_id, c.slot, c.team_id, c.stats_score, c.detail from skor_totw_pool c
    where c.slot = s order by c.stats_score desc, (c.detail->>'goals')::int desc, (c.detail->>'assists')::int desc, (c.detail->>'motm')::boolean desc limit greatest(3, need * 2 + 1);
  end loop;
  -- Pass 1 fills the places in the formation, pass 2 the rest of the shortlist. Saves decide assumed goalkeepers.
  for pass in 1..2 loop
    foreach s in array array['GK', 'DEF', 'MID', 'FWD'] loop
      need := case when pass = 1 then (slots->>s)::int else greatest(3, (slots->>s)::int * 2 + 1) end
              - (select count(*) from public.totw_nominees where round_id = r.id and slot = s);
      if need > 0 then
        insert into public.totw_nominees (round_id, player_id, slot, team_id, stats_score, detail)
        select r.id, c.player_id, s, c.team_id, c.stats_score, c.detail || jsonb_build_object('position_assumed', true) from skor_totw_pool c
        where c.slot is null and not exists (select 1 from public.totw_nominees x where x.round_id = r.id and x.player_id = c.player_id)
        order by case when s = 'GK' then (c.detail->>'saves')::int else 0 end desc, c.stats_score desc, (c.detail->>'goals')::int desc, (c.detail->>'assists')::int desc limit need;
      end if;
    end loop;
  end loop;
  return r.id;
end $function$;

create or replace function private.totw_player(p_player_id text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('id', tp.id, 'name', tp.display_name, 'jersey', tp.jersey_number, 'photo_url', tp.photo_url, 'profile_id', tp.profile_id,
    'team_id', tp.team_id, 'team', t.name, 'team_short', t.short_code, 'team_logo', t.logo_url, 'team_color', t.home_color)
  from public.tournament_players tp left join public.teams t on t.id = tp.team_id where tp.id = p_player_id;
$function$;

-- Nominees with stats, votes and blended score; the suggested XI picks the top blended players per position.
create or replace function private.totw_board(p_round_id uuid)
returns jsonb language sql stable security definer set search_path to '' as $function$
  with r as (select * from public.totw_rounds where id = p_round_id),
  slots as (select private.totw_slots(r.formation) j from r),
  v as (select picks from public.totw_votes where round_id = p_round_id),
  votes as (select x player_id, count(*) n from v, jsonb_each(v.picks) e, jsonb_array_elements_text(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) x where e.key in ('GK', 'DEF', 'MID', 'FWD') group by 1),
  potw as (select v.picks->>'POTW' player_id, count(*) n from v where v.picks ? 'POTW' group by 1),
  n as (
    select nm.*, coalesce(vo.n, 0) votes, coalesce(pw.n, 0) potw_votes,
      max(nm.stats_score) over (partition by nm.slot) smax, min(nm.stats_score) over (partition by nm.slot) smin,
      max(coalesce(vo.n, 0)) over (partition by nm.slot) vmax,
      max(nm.stats_score) over () omax, min(nm.stats_score) over () omin, max(coalesce(pw.n, 0)) over () pmax
    from public.totw_nominees nm left join votes vo on vo.player_id = nm.player_id left join potw pw on pw.player_id = nm.player_id
    where nm.round_id = p_round_id
  ),
  b as (
    select n.*, (select stats_weight from r) / 100.0 w,
      case when smax = smin then 1 else (stats_score - smin) / (smax - smin) end stats_norm,
      case when vmax = 0 then 0 else votes::numeric / vmax end vote_norm,
      case when omax = omin then 1 else (stats_score - omin) / (omax - omin) end overall_norm,
      case when pmax = 0 then 0 else potw_votes::numeric / pmax end potw_norm
    from n
  ),
  bl as (
    select b.*, round(case when (select count(*) from v) = 0 then stats_norm else w * stats_norm + (1 - w) * vote_norm end, 4) blended,
      round(case when (select count(*) from v) = 0 then overall_norm else w * overall_norm + (1 - w) * potw_norm end, 4) potw_score,
      row_number() over (partition by slot order by stats_score desc, player_id) stats_rank,
      row_number() over (partition by slot order by votes desc, stats_score desc, player_id) vote_rank
    from b
  ),
  ranked as (select bl.*, row_number() over (partition by slot order by blended desc, stats_score desc, player_id) blend_rank from bl)
  select jsonb_build_object(
    'total_votes', (select count(*) from v),
    'nominees', coalesce((select jsonb_agg(private.totw_player(player_id) || jsonb_build_object('slot', slot, 'stats_score', stats_score, 'detail', detail,
         'votes', votes, 'potw_votes', potw_votes, 'blended', blended, 'potw_score', potw_score,
         'in_stats_xi', stats_rank <= ((select j from slots)->>slot)::int, 'in_fans_xi', vote_rank <= ((select j from slots)->>slot)::int and votes > 0,
         'suggested', blend_rank <= ((select j from slots)->>slot)::int) order by slot, blended desc) from ranked), '[]'::jsonb),
    'suggested_potw', (select player_id from ranked where blend_rank <= ((select j from slots)->>slot)::int order by potw_score desc, stats_score desc limit 1));
$function$;

create or replace function private.totw_publish(p_round_id uuid, p_final jsonb default null, p_potw text default null, p_note text default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds; board jsonb; slots jsonb; ids text[]; c record;
begin
  select * into r from public.totw_rounds where id = p_round_id for update;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  board := private.totw_board(r.id);
  slots := private.totw_slots(r.formation);
  if p_final is null or jsonb_typeof(p_final) <> 'array' or jsonb_array_length(p_final) = 0 then
    select array_agg(x->>'id') into ids from jsonb_array_elements(board->'nominees') x where (x->>'suggested')::boolean;
  else
    select array_agg(distinct x) into ids from jsonb_array_elements_text(p_final) x;
  end if;
  if coalesce(array_length(ids, 1), 0) = 0 then raise exception 'Choose the players for the team'; end if;
  if exists (select 1 from unnest(ids) x where not exists (select 1 from public.tournament_players tp where tp.id = x and tp.tournament_id = r.tournament_id)) then
    raise exception 'Every player must be registered in this competition'; end if;
  select count(*) filter (where s = 'GK') gk, count(*) filter (where s = 'DEF') def, count(*) filter (where s = 'MID') mid, count(*) filter (where s = 'FWD') fwd
    into c from (select coalesce(nm.slot, private.fantasy_slot(tp.position)) s from unnest(ids) x join public.tournament_players tp on tp.id = x
                 left join public.totw_nominees nm on nm.round_id = r.id and nm.player_id = x) z;
  if array_length(ids, 1) > 11 or c.gk > 1 or c.def > (slots->>'DEF')::int or c.mid > (slots->>'MID')::int or c.fwd > (slots->>'FWD')::int then
    raise exception 'The team does not fit the % formation', r.formation; end if;
  p_potw := coalesce(p_potw, case when (board->>'suggested_potw') = any(ids) then board->>'suggested_potw' end, ids[1]);
  if not p_potw = any(ids) then raise exception 'Player of the Week must be in the team'; end if;
  update public.totw_rounds set status = 'published', published_at = now(), potw_player_id = p_potw, note = nullif(trim(coalesce(p_note, note, '')), ''),
    voting_closes_at = least(coalesce(voting_closes_at, now()), now()),
    final = (select jsonb_agg(jsonb_build_object('player_id', x, 'slot', coalesce(nm.slot, private.fantasy_slot(tp.position)))) from unnest(ids) x
             join public.tournament_players tp on tp.id = x left join public.totw_nominees nm on nm.round_id = r.id and nm.player_id = x)
  where id = r.id;
end $function$;

-- Automatic mode: open voting 20 minutes after a round finishes, publish when voting closes.
create or replace function private.totw_auto_tick()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare x record; opened int := 0; published int := 0;
begin
  for x in
    select m.tournament_id, private.fantasy_round_no(m) rn from public.matches m join public.tournaments t on t.id = m.tournament_id
    where t.totw_auto and lower(coalesce(t.sport, 'football')) = 'football' and m.match_date > current_date - 14
    group by 1, 2
    having bool_and(lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned'))
       and bool_or(lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time'))
       and max(coalesce(m.actual_full_time_at, m.updated_at)) < now() - interval '20 minutes'
       and not exists (select 1 from public.totw_rounds r where r.tournament_id = m.tournament_id and r.round_no = private.fantasy_round_no(m))
  loop
    begin perform private.totw_generate(x.tournament_id, x.rn, null, 'voting', 48, null); opened := opened + 1;
    exception when others then null; end;
  end loop;
  for x in select r.id from public.totw_rounds r join public.tournaments t on t.id = r.tournament_id
           where r.status = 'voting' and r.voting_closes_at <= now() and t.totw_auto loop
    begin perform private.totw_publish(x.id); published := published + 1;
    exception when others then null; end;
  end loop;
  return jsonb_build_object('opened', opened, 'published', published);
end $function$;

-- Public page: the chosen round (default: open vote, else latest published), shortlist, my vote, final XI and season counts.
create or replace function public.skor_totw_public(p_tournament_id text, p_round_no int default null, p_session text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare t public.tournaments; r public.totw_rounds; mine jsonb; board jsonb; open boolean;
begin
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  select * into r from public.totw_rounds x where x.tournament_id = t.id and x.status in ('voting', 'published')
    and (p_round_no is null or x.round_no = p_round_no)
    order by (p_round_no is null and x.status = 'voting' and x.voting_closes_at > now()) desc, x.round_no desc limit 1;
  if r.id is not null then
    select v.picks into mine from public.totw_votes v where v.round_id = r.id
      and ((auth.uid() is not null and v.user_id = auth.uid()) or (auth.uid() is null and p_session is not null and v.user_id is null and v.session_id = p_session));
    board := private.totw_board(r.id);
  end if;
  open := r.status = 'voting' and coalesce(r.voting_closes_at > now(), false);
  return jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url),
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object('round_no', x.round_no, 'label', x.label, 'status', x.status) order by x.round_no desc), '[]'::jsonb)
               from public.totw_rounds x where x.tournament_id = t.id and x.status in ('voting', 'published')),
    'round', case when r.id is not null then jsonb_build_object('id', r.id, 'round_no', r.round_no, 'label', r.label, 'formation', r.formation, 'status', r.status,
               'open', open, 'closes_at', r.voting_closes_at, 'stats_weight', r.stats_weight, 'note', r.note, 'slots', private.totw_slots(r.formation)) end,
    'my_vote', mine, 'signed_in', auth.uid() is not null,
    'total_votes', board->'total_votes',
    'nominees', case when r.id is not null then (select jsonb_agg(case when open and mine is null then x - 'votes' - 'potw_votes' - 'blended' - 'potw_score' - 'suggested' - 'in_fans_xi' else x - 'blended' - 'potw_score' - 'suggested' end)
                   from jsonb_array_elements(board->'nominees') x) end,
    'final', case when r.status = 'published' then (select jsonb_agg(private.totw_player(f->>'player_id') || jsonb_build_object('slot', f->>'slot',
                   'detail', (select nm.detail from public.totw_nominees nm where nm.round_id = r.id and nm.player_id = f->>'player_id'),
                   'stats_score', (select nm.stats_score from public.totw_nominees nm where nm.round_id = r.id and nm.player_id = f->>'player_id')))
                 from jsonb_array_elements(r.final) f) end,
    'potw', case when r.status = 'published' then private.totw_player(r.potw_player_id) end,
    'most_selected', (select coalesce(jsonb_agg(private.totw_player(pid) || jsonb_build_object('selections', n) order by n desc), '[]'::jsonb) from (
        select f->>'player_id' pid, count(*) n from public.totw_rounds x, jsonb_array_elements(x.final) f
        where x.tournament_id = t.id and x.status = 'published' group by 1 order by 2 desc limit 8) z));
end $function$;

-- Vote: picks = {"GK":["id"],"DEF":[...],"MID":[...],"FWD":[...],"POTW":"id"}. Votes can be changed until voting closes.
create or replace function public.skor_totw_vote(p_round_id uuid, p_picks jsonb, p_session text default null, p_channel text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds; slots jsonb; s text; clean jsonb := '{}'::jsonb; ids text[]; all_ids text[] := '{}';
begin
  select * into r from public.totw_rounds where id = p_round_id;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  if r.status <> 'voting' or r.voting_closes_at <= now() then raise exception 'Voting has closed'; end if;
  if auth.uid() is null and coalesce(p_session, '') = '' then raise exception 'Sign in to vote'; end if;
  if jsonb_typeof(p_picks) <> 'object' then raise exception 'Choose your team'; end if;
  slots := private.totw_slots(r.formation);
  foreach s in array array['GK', 'DEF', 'MID', 'FWD'] loop
    select array_agg(distinct x) into ids from jsonb_array_elements_text(case when jsonb_typeof(p_picks->s) = 'array' then p_picks->s else '[]'::jsonb end) x
      where exists (select 1 from public.totw_nominees nm where nm.round_id = r.id and nm.player_id = x and nm.slot = s);
    if coalesce(array_length(ids, 1), 0) <> (slots->>s)::int then
      raise exception 'Pick % % from the shortlist', (slots->>s)::int, case s when 'GK' then 'goalkeeper' when 'DEF' then 'defenders' when 'MID' then 'midfielders' else 'forwards' end;
    end if;
    clean := clean || jsonb_build_object(s, to_jsonb(ids));
    all_ids := all_ids || ids;
  end loop;
  if not coalesce(p_picks->>'POTW' = any(all_ids), false) then raise exception 'Choose your Player of the Week from your team'; end if;
  clean := clean || jsonb_build_object('POTW', p_picks->>'POTW');
  if auth.uid() is not null then
    insert into public.totw_votes (round_id, user_id, session_id, picks, channel) values (r.id, auth.uid(), left(p_session, 80), clean, left(p_channel, 40))
    on conflict (round_id, user_id) where user_id is not null do update set picks = excluded.picks, updated_at = now();
  else
    insert into public.totw_votes (round_id, user_id, session_id, picks, channel) values (r.id, null, left(p_session, 80), clean, left(p_channel, 40))
    on conflict (round_id, session_id) where user_id is null do update set picks = excluded.picks, updated_at = now();
  end if;
  return public.skor_totw_public(r.tournament_id, r.round_no, p_session);
end $function$;

-- Organiser: finished rounds and their Team of the Week status.
create or replace function public.skor_totw_admin(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'auto', (select totw_auto from public.tournaments where id = p_tournament_id),
    'rounds', (select coalesce(jsonb_agg(x order by (x->>'round_no')::int desc), '[]'::jsonb) from (
      select jsonb_build_object('round_no', rn, 'label', coalesce(tr.label, private.totw_round_label(p_tournament_id, rn)), 'matches', matches, 'finished', finished,
        'complete', finished = matches, 'last_date', last_date,
        'totw', case when tr.id is not null then jsonb_build_object('id', tr.id, 'status', tr.status, 'formation', tr.formation, 'closes_at', tr.voting_closes_at,
                  'published_at', tr.published_at, 'votes', (select count(*) from public.totw_votes v where v.round_id = tr.id)) end) x
      from (select private.fantasy_round_no(m) rn, count(*) matches, max(m.match_date) last_date,
              count(*) filter (where lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned')) finished
            from public.matches m where m.tournament_id = p_tournament_id and m.match_date is not null group by 1) g
      left join public.totw_rounds tr on tr.tournament_id = p_tournament_id and tr.round_no = g.rn
      where g.finished > 0) z));
end $function$;

create or replace function public.skor_totw_round_admin(p_round_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare r public.totw_rounds;
begin
  select * into r from public.totw_rounds where id = p_round_id;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(r.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return jsonb_build_object('round', to_jsonb(r) || jsonb_build_object('slots', private.totw_slots(r.formation)),
    'board', private.totw_board(r.id),
    'channels', (select coalesce(jsonb_object_agg(ch, n), '{}'::jsonb) from (select coalesce(channel, 'direct') ch, count(*) n from public.totw_votes where round_id = r.id group by 1) z),
    'final_players', case when r.final is not null then (select jsonb_agg(private.totw_player(f->>'player_id') || jsonb_build_object('slot', f->>'slot')) from jsonb_array_elements(r.final) f) end);
end $function$;

create or replace function public.skor_totw_generate(p_tournament_id text, p_round_no int, p_formation text default '4-3-3', p_open_voting boolean default true, p_hours int default 48)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare rid uuid;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  rid := private.totw_generate(p_tournament_id, p_round_no, p_formation, case when p_open_voting then 'voting' else 'draft' end, p_hours, auth.uid());
  return public.skor_totw_round_admin(rid);
end $function$;

-- Change the vote weight, open or close voting, or extend it.
create or replace function public.skor_totw_update(p_round_id uuid, p_stats_weight int default null, p_open_hours int default null, p_close boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds;
begin
  select * into r from public.totw_rounds where id = p_round_id;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(r.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if r.status = 'published' and (p_open_hours is not null or p_close) then raise exception 'Already published'; end if;
  update public.totw_rounds set stats_weight = coalesce(least(100, greatest(0, p_stats_weight)), stats_weight),
    status = case when p_open_hours is not null then 'voting' when p_close then 'draft' else status end,
    voting_closes_at = case when p_open_hours is not null then now() + make_interval(hours => greatest(1, least(p_open_hours, 336))) when p_close then now() else voting_closes_at end
  where id = r.id;
  return public.skor_totw_round_admin(r.id);
end $function$;

create or replace function public.skor_totw_publish(p_round_id uuid, p_final jsonb default null, p_potw text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds;
begin
  select * into r from public.totw_rounds where id = p_round_id;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(r.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  perform private.totw_publish(r.id, p_final, p_potw, p_note);
  return public.skor_totw_round_admin(r.id);
end $function$;

create or replace function public.skor_set_totw_auto(p_tournament_id text, p_auto boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set totw_auto = coalesce(p_auto, true) where id = p_tournament_id;
end $function$;

revoke all on function private.totw_slots(text), private.totw_round_label(text, int), private.totw_candidates(text, int),
  private.totw_generate(text, int, text, text, int, uuid), private.totw_player(text), private.totw_board(uuid),
  private.totw_publish(uuid, jsonb, text, text), private.totw_auto_tick() from public, anon, authenticated;
grant execute on function public.skor_totw_public(text, int, text), public.skor_totw_vote(uuid, jsonb, text, text) to anon, authenticated;
grant execute on function public.skor_totw_admin(text), public.skor_totw_round_admin(uuid), public.skor_totw_generate(text, int, text, boolean, int),
  public.skor_totw_update(uuid, int, int, boolean), public.skor_totw_publish(uuid, jsonb, text, text), public.skor_set_totw_auto(text, boolean) to authenticated;
revoke execute on function public.skor_totw_admin(text), public.skor_totw_round_admin(uuid), public.skor_totw_generate(text, int, text, boolean, int),
  public.skor_totw_update(uuid, int, int, boolean), public.skor_totw_publish(uuid, jsonb, text, text), public.skor_set_totw_auto(text, boolean) from anon;

-- Every 10 minutes: open voting for newly finished rounds and publish closed ones.
do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-team-of-the-week-10m') then perform cron.unschedule('skor-team-of-the-week-10m'); end if;
  perform cron.schedule('skor-team-of-the-week-10m', '3,13,23,33,43,53 * * * *', 'select private.totw_auto_tick()');
end $$;
-- 1) Fan Man of the Match: opens at full time for 2 hours (organiser can extend or close), shown next to the official MOTM.
-- 2) Match Day Check-in:
--    a) Every registered player gets a secure pass code. The QR on the pass opens /pass/<code>, a public verification page.
--       Officials scan it at the gate: SKOR checks the competition, team, registration approval, active suspensions and the
--       submitted lineup, then records the entry (existing match_checkins table).
--    b) Fans scan the match QR shown at the venue to check in ("I was there"); organisers see attendance.

-- ---------- Fan Man of the Match ----------
alter table public.matches add column if not exists fan_motm_closes_at timestamptz;
alter table public.matches add column if not exists fan_motm_player_id text;
alter table public.tournaments add column if not exists fan_motm_enabled boolean not null default true;

create table if not exists public.fan_motm_votes (
  id bigint generated always as identity primary key,
  match_id text not null references public.matches(id) on delete cascade,
  player_id text not null,
  user_id uuid,
  session_id text,
  channel text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists fan_motm_votes_user_once on public.fan_motm_votes(match_id, user_id) where user_id is not null;
create unique index if not exists fan_motm_votes_guest_once on public.fan_motm_votes(match_id, session_id) where user_id is null;
create index if not exists fan_motm_votes_match_idx on public.fan_motm_votes(match_id, player_id);
alter table public.fan_motm_votes enable row level security;

-- Voting opens when the match is marked finished.
create or replace function private.trg_open_fan_motm()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if lower(coalesce(new.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time')
     and lower(coalesce(old.status, '')) not in ('completed', 'ft', 'finished', 'ended', 'full_time')
     and new.fan_motm_closes_at is null and lower(coalesce(new.sport, 'football')) = 'football' and new.waug_event_id is null then
    new.fan_motm_closes_at := now() + interval '2 hours';
  end if;
  return new;
exception when others then return new;
end $function$;
drop trigger if exists trg_open_fan_motm on public.matches;
create trigger trg_open_fan_motm before update of status on public.matches for each row execute function private.trg_open_fan_motm();

-- Players who played: participation, then the approved/submitted lineup, then match records.
create or replace function private.fan_motm_candidates(p_match_id text)
returns table (player_id text, team_id text)
language sql stable security definer set search_path to '' as $function$
  with part as (
    select distinct pp.tournament_player_id pid, pp.team_id from public.match_player_participation pp
    where pp.match_id = p_match_id and pp.tournament_player_id is not null
      and (pp.started or pp.entered_minute is not null or coalesce(pp.appearance_confirmed, false))
  ), lineup as (
    select distinct lp.tournament_player_id pid, lp.team_id from public.match_lineup_players lp
    join public.match_lineup_submissions s on s.match_id = lp.match_id and s.team_id = lp.team_id
    where lp.match_id = p_match_id and lp.tournament_player_id is not null and upper(s.status) in ('APPROVED', 'FINALIZED', 'SUBMITTED', 'LOCKED')
  ), recs as (
    select distinct r.tournament_player_id pid, r.team_id from public.player_match_records r
    where r.match_id = p_match_id and r.tournament_player_id is not null
      and (coalesce(r.appearance, false) or coalesce(r.is_starter, false) or coalesce(r.minutes_played, 0) > 0)
  )
  select pid, team_id from part
  union select pid, team_id from lineup where not exists (select 1 from part)
  union select pid, team_id from recs where not exists (select 1 from part) and not exists (select 1 from lineup);
$function$;

create or replace function public.skor_fan_motm(p_match text, p_session text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.matches; t public.tournaments; mine text; total int; open boolean; finished boolean; manage boolean;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  finished := lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time');
  open := coalesce(t.fan_motm_enabled, true) and finished and m.fan_motm_closes_at is not null and m.fan_motm_closes_at > now();
  manage := auth.uid() is not null and private.can_manage_tournament(m.tournament_id);
  select v.player_id into mine from public.fan_motm_votes v where v.match_id = m.id
    and ((auth.uid() is not null and v.user_id = auth.uid()) or (auth.uid() is null and p_session is not null and v.user_id is null and v.session_id = p_session));
  select count(*) into total from public.fan_motm_votes where match_id = m.id;
  return jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status, 'tournament_id', m.tournament_id),
    'enabled', coalesce(t.fan_motm_enabled, true), 'finished', finished, 'open', open, 'closes_at', m.fan_motm_closes_at, 'can_manage', manage,
    'official', case when nullif(trim(m.man_of_match_name), '') is not null then jsonb_build_object('name', m.man_of_match_name, 'player_id', m.man_of_match_player_id) end,
    'my_vote', mine, 'total_votes', total,
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'jersey', tp.jersey_number, 'photo_url', tp.photo_url,
          'team_id', c.team_id, 'side', case when c.team_id = m.home_team_id then 'home' else 'away' end,
          'goals', (select count(*) from public.match_events e where e.match_id = m.id and lower(e.event_type) in ('goal', 'penalty_goal') and e.player_id in (tp.id, tp.profile_id) and lower(coalesce(e.status, 'confirmed')) not in ('rejected', 'deleted', 'void')),
          'votes', case when mine is not null or not open or manage then (select count(*) from public.fan_motm_votes v where v.match_id = m.id and v.player_id = tp.id) end)
        order by (c.team_id = m.home_team_id) desc, tp.jersey_number nulls last, tp.display_name)
      from private.fan_motm_candidates(m.id) c join public.tournament_players tp on tp.id = c.player_id), '[]'::jsonb),
    'fan_winner', case when not open and total > 0 then (select jsonb_build_object('id', tp.id, 'name', tp.display_name, 'photo_url', tp.photo_url, 'votes', n,
        'share', round(100.0 * n / total)) from (select v.player_id, count(*) n from public.fan_motm_votes v where v.match_id = m.id group by 1 order by 2 desc limit 1) z
        join public.tournament_players tp on tp.id = z.player_id) end,
    'channels', case when manage then (select coalesce(jsonb_object_agg(ch, n), '{}'::jsonb) from (select coalesce(channel, 'direct') ch, count(*) n from public.fan_motm_votes where match_id = m.id group by 1) z) end);
end $function$;

create or replace function public.skor_fan_motm_vote(p_match text, p_player text, p_session text default null, p_channel text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; t public.tournaments;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if not coalesce(t.fan_motm_enabled, true) or m.fan_motm_closes_at is null or m.fan_motm_closes_at <= now()
     or lower(coalesce(m.status, '')) not in ('completed', 'ft', 'finished', 'ended', 'full_time') then raise exception 'Fan voting is closed for this match'; end if;
  if auth.uid() is null and coalesce(p_session, '') = '' then raise exception 'Sign in to vote'; end if;
  if not exists (select 1 from private.fan_motm_candidates(m.id) c where c.player_id = p_player) then raise exception 'Choose a player who played in this match'; end if;
  if auth.uid() is not null then
    insert into public.fan_motm_votes (match_id, player_id, user_id, session_id, channel) values (m.id, p_player, auth.uid(), left(p_session, 80), left(p_channel, 40))
    on conflict (match_id, user_id) where user_id is not null do update set player_id = excluded.player_id, updated_at = now();
  else
    insert into public.fan_motm_votes (match_id, player_id, user_id, session_id, channel) values (m.id, p_player, null, left(p_session, 80), left(p_channel, 40))
    on conflict (match_id, session_id) where user_id is null do update set player_id = excluded.player_id, updated_at = now();
  end if;
  return public.skor_fan_motm(m.id, p_session);
end $function$;

-- Organiser: open for N hours (also for older matches) or close now.
create or replace function public.skor_fan_motm_control(p_match text, p_open_hours int default null, p_close boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(m.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.matches set fan_motm_closes_at = case when p_close then now() when p_open_hours is not null then now() + make_interval(hours => greatest(1, least(p_open_hours, 72))) else fan_motm_closes_at end,
    fan_motm_player_id = case when p_close then null else fan_motm_player_id end
  where id = m.id;
  return public.skor_fan_motm(m.id, null);
end $function$;

-- ---------- Player passes ----------
-- Adding the column with a volatile default fills every existing row during the rewrite, without firing row
-- triggers (WAUG write guards), and gives each row its own code.
alter table public.tournament_players add column if not exists pass_code text default upper(substr(md5(gen_random_uuid()::text), 1, 10));
create unique index if not exists tournament_players_pass_code_key on public.tournament_players(pass_code);

-- Eligibility for one player at one match (null match = general standing in the competition).
create or replace function private.pass_verdict(p_tp public.tournament_players, p_match public.matches)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare reasons jsonb := '[]'::jsonb; warnings jsonb := '[]'::jsonb; st text := lower(coalesce(p_tp.status, '')); rs text := lower(coalesce(p_tp.registration_status, ''));
  susp record; lineup_exists boolean; in_lineup boolean; starting boolean;
begin
  if st in ('pending', 'pending_approval', 'submitted', 'rejected', 'declined', 'inactive', 'released', 'transferred_out', 'withdrawn', 'removed')
     or rs in ('pending', 'pending_approval', 'submitted', 'rejected', 'declined') then
    reasons := reasons || jsonb_build_array('Registration not approved (' || coalesce(nullif(st, ''), rs) || ')');
  end if;
  if st = 'suspended' then reasons := reasons || jsonb_build_array('Player is suspended'); end if;
  select d.reason, d.matches_suspended, d.matches_served into susp from public.season_player_discipline d
   where d.tournament_id = p_tp.tournament_id and d.player_profile_id = p_tp.profile_id and lower(d.status) = 'active'
     and coalesce(d.matches_served, 0) < coalesce(d.matches_suspended, 1) and (p_match.id is null or d.source_match_id is distinct from p_match.id)
   order by d.created_at desc limit 1;
  if susp.reason is not null then reasons := reasons || jsonb_build_array('Suspended: ' || susp.reason || ' (' || coalesce(susp.matches_served, 0) || '/' || coalesce(susp.matches_suspended, 1) || ' served)'); end if;
  if p_match.id is not null then
    if p_tp.tournament_id is distinct from p_match.tournament_id then reasons := reasons || jsonb_build_array('Registered for a different competition'); end if;
    if p_tp.team_id is distinct from p_match.home_team_id and p_tp.team_id is distinct from p_match.away_team_id then reasons := reasons || jsonb_build_array('Not registered with either team in this match'); end if;
    select exists (select 1 from public.match_lineup_submissions s where s.match_id = p_match.id and s.team_id = p_tp.team_id and upper(s.status) in ('SUBMITTED', 'APPROVED', 'FINALIZED', 'LOCKED')) into lineup_exists;
    select true, bool_or(coalesce(lp.is_starting, false)) into in_lineup, starting from public.match_lineup_players lp where lp.match_id = p_match.id and lp.tournament_player_id = p_tp.id;
    if lineup_exists and not coalesce(in_lineup, false) then warnings := warnings || jsonb_build_array('Not in the submitted lineup'); end if;
  end if;
  return jsonb_build_object('verdict', case when jsonb_array_length(reasons) > 0 then 'deny' when jsonb_array_length(warnings) > 0 then 'warn' else 'ok' end,
    'reasons', reasons, 'warnings', warnings, 'in_lineup', coalesce(in_lineup, false), 'starting', coalesce(starting, false));
end $function$;

create or replace function private.pass_person(p_tp public.tournament_players)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('id', p_tp.id, 'name', p_tp.display_name, 'photo_url', p_tp.photo_url, 'jersey', p_tp.jersey_number, 'position', p_tp.position,
    'team_id', p_tp.team_id, 'team', t.name, 'team_logo', t.logo_url, 'tournament_id', p_tp.tournament_id, 'competition', tr.name, 'competition_logo', tr.logo_url,
    'competition_slug', tr.slug, 'pass_code', p_tp.pass_code)
  from public.tournaments tr left join public.teams t on t.id = p_tp.team_id where tr.id = p_tp.tournament_id;
$function$;

-- Public verification page behind the QR. Shows only what is already public on SKOR plus the eligibility result.
create or replace function public.skor_player_pass(p_code text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare tp public.tournament_players; v jsonb; nm public.matches;
begin
  select * into tp from public.tournament_players where pass_code = upper(trim(coalesce(p_code, '')));
  if tp.id is null then return jsonb_build_object('valid', false, 'reason', 'Unknown pass'); end if;
  v := private.pass_verdict(tp, null);
  select * into nm from public.matches m where m.tournament_id = tp.tournament_id and tp.team_id in (m.home_team_id, m.away_team_id)
    and lower(coalesce(m.status, 'scheduled')) in ('scheduled', 'upcoming', 'live', '1st half', '2nd half', 'half time') order by m.match_date nulls last, m.match_time limit 1;
  return jsonb_build_object('valid', v->>'verdict' <> 'deny', 'player', private.pass_person(tp) - 'pass_code', 'eligibility', v,
    'next_match', case when nm.id is not null then jsonb_build_object('id', nm.id, 'home', nm.home_team_name, 'away', nm.away_team_name, 'date', nm.match_date, 'time', nm.match_time) end,
    'checked_at', now());
end $function$;

-- Passes the signed-in player owns (through their claimed SKOR profile).
create or replace function public.skor_my_player_passes()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(private.pass_person(tp) || jsonb_build_object('profile_id', tp.profile_id, 'eligibility', private.pass_verdict(tp, null)) order by tr.start_date desc nulls last), '[]'::jsonb)
  from public.tournament_players tp join public.profiles p on p.id = tp.profile_id join public.tournaments tr on tr.id = tp.tournament_id
  where auth.uid() is not null and p.user_id = auth.uid()::text and lower(coalesce(tr.status, '')) not in ('completed', 'archived', 'cancelled');
$function$;

-- Printable passes for a team (club manager) or a whole competition (organiser).
create or replace function public.skor_team_passes(p_tournament_id text, p_team_id text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not (private.can_manage_tournament(p_tournament_id) or (p_team_id is not null and private.can_manage_team(p_team_id))) then
    raise exception 'Organiser or club manager access required' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(private.pass_person(tp) || jsonb_build_object('eligibility', private.pass_verdict(tp, null)) order by t.name, tp.jersey_number nulls last, tp.display_name), '[]'::jsonb)
    from public.tournament_players tp left join public.teams t on t.id = tp.team_id
    where tp.tournament_id = p_tournament_id and (p_team_id is null or tp.team_id = p_team_id)
      and lower(coalesce(tp.status, '')) not in ('rejected', 'removed', 'withdrawn', 'released', 'transferred_out'));
end $function$;

-- Officials who may run the gate: organisers, competition moderators and match managers.
create or replace function private.can_run_gate(p_match public.matches)
returns boolean language sql stable security definer set search_path to '' as $function$
  select auth.uid() is not null and (private.can_manage_tournament(p_match.tournament_id) or private.can_manage_match(p_match.id) or exists (
    select 1 from public.tournament_moderators m where m.tournament_id = p_match.tournament_id and m.user_id = auth.uid()::text
      and lower(coalesce(m.status, 'active')) in ('active', 'accepted', 'approved')));
$function$;

-- Scan at the gate: accepts the pass URL, the bare code, or the old JSON QR (by player id).
create or replace function public.skor_gate_scan(p_match text, p_scan text, p_record boolean default true, p_override boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; tp public.tournament_players; code text; v jsonb; prior record; status text;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if not private.can_run_gate(m) then raise exception 'Gate access is for competition officials' using errcode = '42501'; end if;
  code := upper(coalesce(substring(p_scan from '(?i)/pass/([A-Z0-9]{6,16})'), substring(trim(p_scan) from '^([A-Za-z0-9]{6,16})$')));
  if code is not null then select * into tp from public.tournament_players where pass_code = code; end if;
  if tp.id is null and p_scan ~ '^\s*\{' then
    begin select * into tp from public.tournament_players where id = (p_scan::jsonb->>'player_id'); exception when others then null; end;
  end if;
  if tp.id is null then return jsonb_build_object('verdict', 'deny', 'reasons', jsonb_build_array('Pass not recognised'), 'player', null); end if;
  v := private.pass_verdict(tp, m);
  select c.entry_status, c.checked_in_at into prior from public.match_checkins c where c.match_id = m.id and c.player_id = tp.id;
  if p_record then
    -- Denied scans are recorded too, so the match file shows who was turned away and why.
    status := case when v->>'verdict' = 'deny' and not p_override then 'denied' else 'entered' end;
    if exists (select 1 from public.match_checkins where match_id = m.id and player_id = tp.id) then
      update public.match_checkins set entry_status = status, checked_in_by = auth.uid()::text, checked_in_at = now()::text,
        denial_reason = case when status = 'denied' then (select string_agg(x, '; ') from jsonb_array_elements_text(v->'reasons') x) end,
        starting_xi = (v->>'starting')::boolean,
        description = case when p_override and v->>'verdict' = 'deny' then 'Entry allowed by official override' end, updated_at = now()
      where match_id = m.id and player_id = tp.id;
    else
      insert into public.match_checkins (match_id, tournament_id, team_id, player_id, player_name, checked_in_by, checked_in_at, entry_status, denial_reason, starting_xi, jersey_number_worn, created_by, description)
      values (m.id, m.tournament_id, tp.team_id, tp.id, tp.display_name, auth.uid()::text, now()::text, status,
        case when status = 'denied' then (select string_agg(x, '; ') from jsonb_array_elements_text(v->'reasons') x) end,
        (v->>'starting')::boolean, tp.jersey_number, auth.uid(), case when p_override and v->>'verdict' = 'deny' then 'Entry allowed by official override' end);
    end if;
  end if;
  return v || jsonb_build_object('player', private.pass_person(tp) - 'pass_code', 'side', case when tp.team_id = m.home_team_id then 'home' when tp.team_id = m.away_team_id then 'away' end,
    'already', case when prior.entry_status is not null then jsonb_build_object('status', prior.entry_status, 'at', prior.checked_in_at) end,
    'recorded', case when p_record then status end);
end $function$;

-- Manual marking from the squad list (no QR): entered, absent or denied.
create or replace function public.skor_gate_mark(p_match text, p_player text, p_status text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; tp public.tournament_players;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if not private.can_run_gate(m) then raise exception 'Gate access is for competition officials' using errcode = '42501'; end if;
  if p_status not in ('entered', 'absent', 'denied', 'pending') then raise exception 'Unknown status'; end if;
  select * into tp from public.tournament_players where id = p_player and team_id in (m.home_team_id, m.away_team_id) and tournament_id = m.tournament_id;
  if tp.id is null then raise exception 'Player is not in either squad'; end if;
  if exists (select 1 from public.match_checkins where match_id = m.id and player_id = tp.id) then
    update public.match_checkins set entry_status = p_status, denial_reason = case when p_status = 'denied' then left(p_reason, 200) end,
      checked_in_by = auth.uid()::text, checked_in_at = now()::text, updated_at = now() where match_id = m.id and player_id = tp.id;
  else
    insert into public.match_checkins (match_id, tournament_id, team_id, player_id, player_name, checked_in_by, checked_in_at, entry_status, denial_reason, jersey_number_worn, created_by)
    values (m.id, m.tournament_id, tp.team_id, tp.id, tp.display_name, auth.uid()::text, now()::text, p_status, case when p_status = 'denied' then left(p_reason, 200) end, tp.jersey_number, auth.uid());
  end if;
  return public.skor_gate_board(m.id);
end $function$;

-- ---------- Fan check-in ----------
-- Filled for every existing match during the column add (no UPDATE, so WAUG-linked matches are untouched by guards).
alter table public.matches add column if not exists fan_checkin_key text default upper(substr(md5(gen_random_uuid()::text), 1, 8));

create table if not exists public.fan_match_checkins (
  id bigint generated always as identity primary key,
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  user_id uuid,
  session_id text,
  side text check (side in ('home', 'away')),
  created_at timestamptz not null default now()
);
create unique index if not exists fan_match_checkins_user_once on public.fan_match_checkins(match_id, user_id) where user_id is not null;
create unique index if not exists fan_match_checkins_guest_once on public.fan_match_checkins(match_id, session_id) where user_id is null;
create index if not exists fan_match_checkins_tournament_idx on public.fan_match_checkins(tournament_id, match_id);
alter table public.fan_match_checkins enable row level security;

-- Check-in opens 3 hours before kickoff and closes 4 hours after.
create or replace function public.skor_fan_checkin(p_match text, p_key text, p_session text default null, p_side text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches; k timestamptz; n int;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if upper(coalesce(p_key, '')) <> m.fan_checkin_key then raise exception 'This check-in code is not valid. Scan the QR at the venue.'; end if;
  k := private.match_kickoff_at(m);
  if k is not null and (now() < k - interval '3 hours' or now() > k + interval '4 hours') then raise exception 'Check-in is open from 3 hours before kickoff until 4 hours after'; end if;
  if lower(coalesce(m.status, '')) in ('cancelled', 'postponed') then raise exception 'This match is not being played'; end if;
  if auth.uid() is null and coalesce(p_session, '') = '' then raise exception 'Sign in to check in'; end if;
  if auth.uid() is not null then
    insert into public.fan_match_checkins (match_id, tournament_id, user_id, session_id, side) values (m.id, m.tournament_id, auth.uid(), left(p_session, 80), case when p_side in ('home', 'away') then p_side end)
    on conflict (match_id, user_id) where user_id is not null do update set side = coalesce(excluded.side, fan_match_checkins.side);
    select count(*) into n from public.fan_match_checkins where user_id = auth.uid();
  else
    insert into public.fan_match_checkins (match_id, tournament_id, user_id, session_id, side) values (m.id, m.tournament_id, null, left(p_session, 80), case when p_side in ('home', 'away') then p_side end)
    on conflict (match_id, session_id) where user_id is null do nothing;
    select count(*) into n from public.fan_match_checkins where user_id is null and session_id = p_session;
  end if;
  return jsonb_build_object('ok', true, 'signed_in', auth.uid() is not null, 'matches_attended', n,
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'tournament_id', m.tournament_id, 'date', m.match_date),
    'fans_here', (select count(*) from public.fan_match_checkins where match_id = m.id));
end $function$;

-- Gate dashboard for one match: both squads with eligibility and entry status, fans checked in, and the fan QR key.
create or replace function public.skor_gate_board(p_match text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if not private.can_run_gate(m) then raise exception 'Gate access is for competition officials' using errcode = '42501'; end if;
  return jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'date', m.match_date, 'time', m.match_time, 'status', m.status, 'venue', m.venue, 'tournament_id', m.tournament_id),
    'fan_key', m.fan_checkin_key,
    'fans', jsonb_build_object('total', (select count(*) from public.fan_match_checkins where match_id = m.id),
      'home', (select count(*) from public.fan_match_checkins where match_id = m.id and side = 'home'),
      'away', (select count(*) from public.fan_match_checkins where match_id = m.id and side = 'away'),
      'signed_in', (select count(*) from public.fan_match_checkins where match_id = m.id and user_id is not null)),
    'players', coalesce((select jsonb_agg(private.pass_person(tp) - 'pass_code' || jsonb_build_object(
        'side', case when tp.team_id = m.home_team_id then 'home' else 'away' end,
        'eligibility', private.pass_verdict(tp, m),
        'entry', (select jsonb_build_object('status', c.entry_status, 'at', c.checked_in_at, 'reason', c.denial_reason, 'note', c.description)
                  from public.match_checkins c where c.match_id = m.id and c.player_id = tp.id order by c.updated_at desc nulls last limit 1))
        order by (tp.team_id = m.home_team_id) desc, tp.jersey_number nulls last, tp.display_name)
      from public.tournament_players tp where tp.tournament_id = m.tournament_id and tp.team_id in (m.home_team_id, m.away_team_id)
        and lower(coalesce(tp.status, '')) not in ('rejected', 'removed', 'withdrawn', 'released', 'transferred_out')), '[]'::jsonb));
end $function$;

-- Organiser attendance report for a competition.
create or replace function public.skor_attendance_report(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'fans_total', (select count(*) from public.fan_match_checkins where tournament_id = p_tournament_id),
    'unique_fans', (select count(distinct coalesce(user_id::text, session_id)) from public.fan_match_checkins where tournament_id = p_tournament_id),
    'returning_fans', (select count(*) from (select coalesce(user_id::text, session_id) k from public.fan_match_checkins where tournament_id = p_tournament_id group by 1 having count(*) > 1) z),
    'players_entered', (select count(*) from public.match_checkins where tournament_id = p_tournament_id and entry_status = 'entered'),
    'players_denied', (select count(*) from public.match_checkins where tournament_id = p_tournament_id and entry_status = 'denied'),
    'fan_motm_votes', (select count(*) from public.fan_motm_votes v join public.matches m on m.id = v.match_id where m.tournament_id = p_tournament_id),
    'matches', coalesce((select jsonb_agg(x order by x->>'date' desc nulls last, x->>'time' desc nulls last) from (
      select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time, 'status', m.status,
        'fans', (select count(*) from public.fan_match_checkins f where f.match_id = m.id),
        'players_entered', (select count(*) from public.match_checkins c where c.match_id = m.id and c.entry_status = 'entered'),
        'players_denied', (select count(*) from public.match_checkins c where c.match_id = m.id and c.entry_status = 'denied'),
        'motm_votes', (select count(*) from public.fan_motm_votes v where v.match_id = m.id),
        'fan_motm', (select tp.display_name from (select v.player_id, count(*) n from public.fan_motm_votes v where v.match_id = m.id group by 1 order by 2 desc limit 1) z join public.tournament_players tp on tp.id = z.player_id),
        'official_motm', m.man_of_match_name) x
      from public.matches m where m.tournament_id = p_tournament_id and m.match_date between current_date - 120 and current_date + 14) z), '[]'::jsonb));
end $function$;

create or replace function public.skor_set_fan_motm_enabled(p_tournament_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set fan_motm_enabled = coalesce(p_enabled, true) where id = p_tournament_id;
end $function$;

-- Store the fan winner once voting closes (used for history and notifications).
create or replace function private.fan_motm_tick()
returns int language plpgsql security definer set search_path to '' as $function$
declare x record; n int := 0;
begin
  for x in select m.id, (select v.player_id from public.fan_motm_votes v where v.match_id = m.id group by 1 order by count(*) desc, min(v.created_at) limit 1) winner
           from public.matches m
           where m.fan_motm_closes_at <= now() and m.fan_motm_closes_at > now() - interval '7 days' and m.fan_motm_player_id is null
             and m.waug_event_id is null and exists (select 1 from public.fan_motm_votes v where v.match_id = m.id)
  loop
    begin
      update public.matches set fan_motm_player_id = x.winner where id = x.id;
      n := n + 1;
    exception when others then null; -- a protected (e.g. WAUG-linked) match is skipped, never blocks the others
    end;
  end loop;
  return n;
end $function$;

revoke all on function private.fan_motm_candidates(text), private.pass_verdict(public.tournament_players, public.matches), private.pass_person(public.tournament_players),
  private.can_run_gate(public.matches), private.fan_motm_tick() from public, anon, authenticated;
grant execute on function public.skor_fan_motm(text, text), public.skor_fan_motm_vote(text, text, text, text), public.skor_player_pass(text),
  public.skor_fan_checkin(text, text, text, text) to anon, authenticated;
grant execute on function public.skor_fan_motm_control(text, int, boolean), public.skor_my_player_passes(), public.skor_team_passes(text, text),
  public.skor_gate_scan(text, text, boolean, boolean), public.skor_gate_mark(text, text, text, text), public.skor_gate_board(text),
  public.skor_attendance_report(text), public.skor_set_fan_motm_enabled(text, boolean) to authenticated;
revoke execute on function public.skor_fan_motm_control(text, int, boolean), public.skor_my_player_passes(), public.skor_team_passes(text, text),
  public.skor_gate_scan(text, text, boolean, boolean), public.skor_gate_mark(text, text, text, text), public.skor_gate_board(text),
  public.skor_attendance_report(text), public.skor_set_fan_motm_enabled(text, boolean) from anon;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-fan-motm-10m') then perform cron.unschedule('skor-fan-motm-10m'); end if;
  perform cron.schedule('skor-fan-motm-10m', '6,16,26,36,46,56 * * * *', 'select private.fan_motm_tick()');
end $$;
-- Fan alerts: in-app notification + phone push (job kind 'fan_push', sent by skor-communications-worker) for
--   * prediction scored            -> the predictor
--   * Fan Man of the Match open    -> fans who predicted, checked in or talked banter on that match
--   * Team of the Week vote open   -> competition followers
--   * Team of the Week published   -> followers and voters; "You made the Team of the Week" to selected players
--   * banter reply                 -> the author of the message replied to
--   * fantasy deadline (2 hours)   -> fantasy managers in that competition
-- Every alert has a unique key, so nobody gets the same alert twice. Phone push only goes to people with an
-- active push subscription who have not switched web push off.
-- Run after the prediction, banter, fantasy, Team of the Week and match day migrations.

create or replace function private.skor_fan_notify(p_users uuid[], p_type text, p_title text, p_body text, p_path text, p_key text,
  p_entity_type text default null, p_entity_id text default null)
returns int language plpgsql security definer set search_path to '' as $function$
declare n int := 0; url text := 'https://skor.africa' || coalesce(p_path, '/');
begin
  if p_users is null or cardinality(p_users) = 0 then return 0; end if;
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
  select u, p_type, left(p_title, 140), left(p_body, 400), coalesce(p_path, '/'), p_entity_type, p_entity_id, jsonb_build_object('key', p_key)
  from (select distinct unnest(p_users) u) z
  where u is not null and not exists (select 1 from public.app_notifications a where a.user_id = z.u and a.type = p_type and a.metadata->>'key' = p_key);
  get diagnostics n = row_count;
  insert into private.communication_jobs (event_key, kind, recipient_user_id, subject, body, action_url, status, due_at)
  select p_key || ':' || u, 'fan_push', u, left(p_title, 120), left(p_body, 240), url, 'pending', now()
  from (select distinct unnest(p_users) u) z
  where u is not null
    and exists (select 1 from public.push_subscriptions s where s.user_id = z.u and s.provider = 'webpush' and s.is_active)
    and coalesce((select np.web_push from public.notification_preferences np where np.user_id = z.u), true)
  on conflict (event_key) do nothing;
  return n;
exception when others then
  -- Alerts must never block match, prediction or award updates.
  raise warning 'skor_fan_notify(%): %', p_key, sqlerrm;
  return 0;
end $function$;

create or replace function private.as_uuid(p text)
returns uuid language sql immutable set search_path to '' as $function$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end;
$function$;

create or replace function private.tournament_follower_ids(p_tournament_id text)
returns uuid[] language sql stable security definer set search_path to '' as $function$
  select coalesce(array_agg(distinct private.as_uuid(f.user_id)) filter (where private.as_uuid(f.user_id) is not null), '{}')
  from public.tournament_followers f left join public.tournaments t on t.id = p_tournament_id
  where (f.tournament_id = p_tournament_id or (f.competition_id is not null and f.competition_id = t.competition_id))
    and coalesce(f.notify_in_app, true) and coalesce(f.notify_push, true);
$function$;

-- 1) Prediction scored
create or replace function private.trg_alert_prediction_scored()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare m public.matches; pts int := coalesce(new.points_awarded, 0); exact boolean;
begin
  if new.pick_format is not null or not coalesce(new.is_settled, false) or coalesce(old.is_settled, false) or new.actual_outcome = 'void' then return null; end if;
  select * into m from public.matches where id = new.match_id;
  exact := coalesce(new.actual_payload->'items' @> '[{"key":"exact"}]', false);
  perform private.skor_fan_notify(array[private.as_uuid(new.user_id)], 'prediction_scored',
    case when exact then 'Exact score! +' || pts || ' points' when pts > 0 then 'Prediction scored: +' || pts || ' points' else 'Prediction scored: ' || pts || ' points' end,
    coalesce(m.home_team_name, 'Home') || ' ' || coalesce(m.home_score::text, '') || '-' || coalesce(m.away_score::text, '') || ' ' || coalesce(m.away_team_name, 'Away')
      || ' · you picked ' || new.predicted_home_score || '-' || new.predicted_away_score || '. See the leaderboard.',
    '/predict?tab=mine', 'prediction-scored:' || new.id, 'match', new.match_id);
  return null;
end $function$;
drop trigger if exists trg_alert_prediction_scored on public.fan_predictions;
create trigger trg_alert_prediction_scored after update of is_settled on public.fan_predictions
  for each row execute function private.trg_alert_prediction_scored();

-- 2) Fan Man of the Match open
create or replace function private.trg_alert_fan_motm_open()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare users uuid[];
begin
  if new.fan_motm_closes_at is null or old.fan_motm_closes_at is not null or new.fan_motm_closes_at <= now() then return null; end if;
  select coalesce(array_agg(distinct u) filter (where u is not null), '{}') into users from (
    select private.as_uuid(f.user_id) u from public.fan_predictions f where f.match_id = new.id
    union select c.user_id from public.fan_match_checkins c where c.match_id = new.id
    union select b.user_id from public.banter_messages b where b.match_id = new.id and b.status = 'visible') z;
  perform private.skor_fan_notify(users, 'fan_motm_open', 'Vote Fan Man of the Match',
    coalesce(new.home_team_name, '') || ' ' || coalesce(new.home_score::text, '') || '-' || coalesce(new.away_score::text, '') || ' ' || coalesce(new.away_team_name, '') || '. Who was the best player? Voting closes in 2 hours.',
    '/matches/' || new.id || '?view=result&tab=fan', 'fan-motm-open:' || new.id, 'match', new.id);
  return null;
end $function$;
drop trigger if exists trg_alert_fan_motm_open on public.matches;
-- Not "update of fan_motm_closes_at": the column is set by a BEFORE trigger, which "update of" does not see.
create trigger trg_alert_fan_motm_open after update on public.matches
  for each row when (old.fan_motm_closes_at is null and new.fan_motm_closes_at is not null)
  execute function private.trg_alert_fan_motm_open();

-- 3) Team of the Week: vote open and published
create or replace function private.trg_alert_totw()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments; users uuid[]; potw text; selected record;
begin
  select * into t from public.tournaments where id = new.tournament_id;
  if new.status = 'voting' and (tg_op = 'INSERT' or old.status is distinct from 'voting') then
    perform private.skor_fan_notify(private.tournament_follower_ids(new.tournament_id), 'totw_voting', 'Vote for the Team of the Week',
      coalesce(t.name, 'Your competition') || ' · ' || new.label || '. Pick your XI and Player of the Week.',
      '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-voting:' || new.id, 'totw', new.id::text);
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    select coalesce(array_agg(distinct u) filter (where u is not null), '{}') into users from (
      select unnest(private.tournament_follower_ids(new.tournament_id)) u
      union select v.user_id from public.totw_votes v where v.round_id = new.id) z;
    select tp.display_name into potw from public.tournament_players tp where tp.id = new.potw_player_id;
    perform private.skor_fan_notify(users, 'totw_published', 'Team of the Week is out',
      coalesce(t.name, 'Your competition') || ' · ' || new.label || coalesce('. Player of the Week: ' || potw, '') || '.',
      '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-published:' || new.id, 'totw', new.id::text);
    -- Players with a SKOR account who made the team.
    for selected in
      select distinct private.as_uuid(p.user_id) uid, tp.id pid from jsonb_array_elements(coalesce(new.final, '[]'::jsonb)) f
      join public.tournament_players tp on tp.id = f->>'player_id' join public.profiles p on p.id = tp.profile_id
      where private.as_uuid(p.user_id) is not null
    loop
      perform private.skor_fan_notify(array[selected.uid], 'totw_selected',
        case when selected.pid = new.potw_player_id then 'You are Player of the Week!' else 'You made the Team of the Week!' end,
        coalesce(t.name, '') || ' · ' || new.label || '. Share it with your fans.',
        '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-selected:' || new.id || ':' || selected.pid, 'totw', new.id::text);
    end loop;
  end if;
  return null;
end $function$;
drop trigger if exists trg_alert_totw on public.totw_rounds;
create trigger trg_alert_totw after insert or update of status on public.totw_rounds
  for each row execute function private.trg_alert_totw();

-- 4) Banter reply (at most one alert per replied message every 10 minutes)
create or replace function private.trg_alert_banter_reply()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare parent public.banter_messages; m public.matches;
begin
  if new.reply_to is null or new.status <> 'visible' then return null; end if;
  select * into parent from public.banter_messages where id = new.reply_to;
  if parent.id is null or parent.user_id = new.user_id or parent.status <> 'visible' then return null; end if;
  if new.match_id is not null then select * into m from public.matches where id = new.match_id; end if;
  perform private.skor_fan_notify(array[parent.user_id], 'banter_reply', private.predictor_name(new.user_id::text) || ' replied to you',
    left(new.body, 140), case when m.id is not null then '/matches/' || m.id || '?view=result&tab=fan' else '/competition/' || coalesce((select slug from public.tournaments where id = new.tournament_id), '') end,
    'banter-reply:' || parent.id || ':' || to_char(date_trunc('hour', now()) + floor(extract(minute from now()) / 10) * interval '10 minutes', 'YYYYMMDDHH24MI'),
    'banter', parent.id::text);
  return null;
end $function$;
drop trigger if exists trg_alert_banter_reply on public.banter_messages;
create trigger trg_alert_banter_reply after insert on public.banter_messages
  for each row execute function private.trg_alert_banter_reply();

-- 5) Fantasy deadline in about 2 hours (checked every hour)
create or replace function private.fantasy_deadline_tick()
returns int language plpgsql security definer set search_path to '' as $function$
declare x record; r jsonb; users uuid[]; total int := 0;
begin
  for x in select distinct ft.tournament_id from public.fantasy_teams ft join public.tournaments t on t.id = ft.tournament_id where t.fantasy_enabled loop
    r := private.fantasy_open_round(x.tournament_id);
    if r is null or (r->>'deadline')::timestamptz not between now() + interval '90 minutes' and now() + interval '150 minutes' then continue; end if;
    select coalesce(array_agg(distinct user_id), '{}') into users from public.fantasy_teams where tournament_id = x.tournament_id;
    total := total + private.skor_fan_notify(users, 'fantasy_deadline', 'Fantasy deadline in 2 hours',
      (r->>'label') || ' locks at the first kickoff. Check your XI and captain.',
      '/fantasy/' || x.tournament_id, 'fantasy-deadline:' || x.tournament_id || ':' || (r->>'round_no'), 'fantasy', x.tournament_id);
  end loop;
  return total;
end $function$;

revoke all on function private.skor_fan_notify(uuid[], text, text, text, text, text, text, text), private.as_uuid(text),
  private.tournament_follower_ids(text), private.fantasy_deadline_tick() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-fantasy-deadline-1h') then perform cron.unschedule('skor-fantasy-deadline-1h'); end if;
  perform cron.schedule('skor-fantasy-deadline-1h', '20 * * * *', 'select private.fantasy_deadline_tick()');
end $$;
