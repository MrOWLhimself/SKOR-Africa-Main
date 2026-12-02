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
