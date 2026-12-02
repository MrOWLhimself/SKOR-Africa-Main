-- SKOR Fan League (competition-based fan engagement). First deployment: IHFL Season 6.
-- A Fan League belongs to one tournament (competition edition). Fans join with their SKOR account, optionally pick a
-- group (the competition's teams: hostels for IHFL), check in at matches through ONE reusable QR per league, predict
-- scores, and earn points recorded in an auditable ledger. Global fan XP is separate and not counted here.
-- All writes go through the functions below; tables have RLS on and no direct client access.

create table if not exists public.fan_leagues (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null unique,
  competition_id text,
  slug text not null unique,
  name text not null,
  description text,
  logo_url text,
  cover_url text,
  status text not null default 'draft' check (status in ('draft', 'published', 'paused', 'completed', 'archived')),
  registration text not null default 'open' check (registration in ('open', 'invite')),
  group_label text not null default 'Team',
  group_required boolean not null default false,
  features jsonb not null default '{"attendance": true, "predictions": true, "banta": true, "challenges": false, "voting": false}',
  points jsonb not null default '{"attendance": 10, "exact": 10, "outcome": 5, "photo": 3, "video": 10, "report": 10, "quiz": 5, "challenge_win": 15, "creator_week": 25}',
  checkin jsonb not null default '{"second_half_minutes": 15, "location": "flag", "radius_m": 600}',
  awards jsonb not null default '["fan_of_week", "prediction_champion", "most_active", "creator_of_week", "best_group"]',
  week_start smallint not null default 1,
  qr_version int not null default 1,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create table if not exists public.fan_league_members (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  user_id uuid not null,
  display_name text not null,
  group_team_id text,
  group_locked_at timestamptz,
  rules_accepted_at timestamptz,
  status text not null default 'active' check (status in ('active', 'suspended')),
  joined_at timestamptz not null default now(),
  unique (league_id, user_id)
);
create index if not exists fan_league_members_group_idx on public.fan_league_members(league_id, group_team_id);

create table if not exists public.fan_league_points (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  user_id uuid not null,
  activity text not null,               -- attendance | prediction | adjustment | reversal | photo | video | ...
  ref_id text not null,                 -- match id for attendance/prediction; entry id for reversal
  points int not null,
  status text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  group_team_id text,                   -- the fan's group when the points were earned (never moves later)
  description text,
  verification text,                    -- qr | staff | result | admin
  verified_by uuid,
  reversal_of uuid references public.fan_league_points(id),
  reversed_at timestamptz,
  created_at timestamptz not null default now()
);
-- One live reward per fan per activity per reference (reversed rewards and reversal rows are excluded).
create unique index if not exists fan_league_points_once on public.fan_league_points(league_id, user_id, activity, ref_id)
  where reversal_of is null and reversed_at is null;
create index if not exists fan_league_points_board_idx on public.fan_league_points(league_id, status, created_at);

create table if not exists public.fan_league_checkins (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  match_id text not null,
  user_id uuid not null,
  method text not null default 'qr' check (method in ('qr', 'staff')),
  lat double precision, lng double precision, accuracy_m double precision,
  flagged boolean not null default false,
  flag_reason text,
  verified_by uuid,
  created_at timestamptz not null default now(),
  unique (league_id, match_id, user_id)
);

create table if not exists public.fan_league_predictions (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  match_id text not null,
  user_id uuid not null,
  home_score int not null check (home_score between 0 and 30),
  away_score int not null check (away_score between 0 and 30),
  status text not null default 'open' check (status in ('open', 'scored', 'void')),
  result text,                           -- exact | outcome | wrong
  points int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_id, match_id, user_id)
);

create table if not exists public.fan_league_audit (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.fan_leagues(id) on delete cascade,
  actor uuid, action text not null, target_user uuid, details jsonb,
  created_at timestamptz not null default now()
);

-- When each match's second half started (the check-in window closes N minutes after it).
create table if not exists private.fl_match_phase (match_id text primary key, second_half_at timestamptz);

alter table public.fan_leagues enable row level security;
alter table public.fan_league_members enable row level security;
alter table public.fan_league_points enable row level security;
alter table public.fan_league_checkins enable row level security;
alter table public.fan_league_predictions enable row level security;
alter table public.fan_league_audit enable row level security;

-- ---------- helpers ----------
create or replace function private.fl_can_manage(p_league uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (select 1 from public.fan_leagues l where l.id = p_league
    and (private.can_manage_tournament(l.tournament_id) or private.current_user_is_admin()));
$$;

create or replace function private.fl_kickoff(m public.matches) returns timestamptz
language sql immutable set search_path to '' as $$
  select case when m.match_date is not null and m.match_time ~ '^\d{1,2}:\d{2}'
    then ((m.match_date::text || ' ' || substring(m.match_time from '^\d{1,2}:\d{2}'))::timestamp at time zone 'Africa/Lagos') end;
$$;

create or replace function private.fl_is_live(m public.matches) returns boolean
language sql immutable set search_path to '' as $$
  select lower(coalesce(m.status, '')) in ('live', 'half time', 'halftime', '1st half', '2nd half', 'in progress', 'in_progress');
$$;

create or replace function private.fl_is_final(m public.matches) returns boolean
language sql immutable set search_path to '' as $$
  select lower(coalesce(m.status, '')) in ('completed', 'finished', 'ft', 'full time', 'ended');
$$;

-- Check-in open: match is live, from kick-off through half-time until N minutes into the second half.
create or replace function private.fl_checkin_open(m public.matches, p_minutes int) returns boolean
language plpgsql stable security definer set search_path to '' as $$
declare per text := upper(replace(coalesce(m.match_period, ''), ' ', '_')); started timestamptz;
begin
  if not private.fl_is_live(m) then return false; end if;
  if per like 'EXTRA%' or per like 'PENALT%' then return false; end if;
  if per in ('SECOND_HALF', '2ND_HALF') or lower(coalesce(m.status, '')) = '2nd half' then
    select second_half_at into started from private.fl_match_phase where match_id = m.id;
    started := coalesce(started, m.match_clock_anchor_at);
    return started is null or now() <= started + make_interval(mins => greatest(0, coalesce(p_minutes, 15)));
  end if;
  return true;
end $$;

create or replace function private.fl_member(p_league uuid) returns public.fan_league_members
language sql stable security definer set search_path to '' as $$
  select * from public.fan_league_members where league_id = p_league and user_id = auth.uid();
$$;

create or replace function private.fl_award(p_league uuid, p_user uuid, p_activity text, p_ref text, p_points int, p_desc text, p_verif text, p_by uuid)
returns uuid language plpgsql security definer set search_path to '' as $$
declare grp text; nid uuid;
begin
  if coalesce(p_points, 0) = 0 then return null; end if;
  select group_team_id into grp from public.fan_league_members where league_id = p_league and user_id = p_user;
  insert into public.fan_league_points (league_id, user_id, activity, ref_id, points, group_team_id, description, verification, verified_by)
  values (p_league, p_user, p_activity, p_ref, p_points, grp, p_desc, p_verif, p_by)
  on conflict do nothing returning id into nid;
  if nid is not null then
    update public.fan_league_members set group_locked_at = coalesce(group_locked_at, now()) where league_id = p_league and user_id = p_user and group_team_id is not null;
  end if;
  return nid;
end $$;

create or replace function private.fl_reverse(p_entry uuid, p_reason text, p_by uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare e public.fan_league_points;
begin
  select * into e from public.fan_league_points where id = p_entry and reversal_of is null and reversed_at is null for update;
  if e.id is null then return; end if;
  update public.fan_league_points set reversed_at = now() where id = e.id;
  insert into public.fan_league_points (league_id, user_id, activity, ref_id, points, group_team_id, description, verification, verified_by, reversal_of)
  values (e.league_id, e.user_id, 'reversal', e.id::text, -e.points, e.group_team_id, coalesce(p_reason, 'Reversed'), 'admin', p_by, e.id);
end $$;

-- ---------- organiser: create / update ----------
create or replace function public.skor_fl_save(p_tournament text, p_patch jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.tournaments; l public.fan_leagues; base text; s text; n int := 1; p jsonb := coalesce(p_patch, '{}'::jsonb);
begin
  if auth.uid() is null then raise exception 'Sign in as the organiser' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Competition not found'; end if;
  if not (private.can_manage_tournament(t.id) or private.current_user_is_admin()) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where tournament_id = t.id for update;
  if l.id is null then
    base := trim(both '-' from regexp_replace(lower(coalesce(nullif(p->>'slug', ''), t.name)), '[^a-z0-9]+', '-', 'g'));
    base := left(coalesce(nullif(base, ''), 'fan-league'), 60); s := base;
    while exists (select 1 from public.fan_leagues where slug = s) loop n := n + 1; s := base || '-' || n; end loop;
    insert into public.fan_leagues (tournament_id, competition_id, slug, name, logo_url, created_by)
    values (t.id, t.competition_id, s, coalesce(nullif(p->>'name', ''), t.name || ' Fan League'), t.logo_url, auth.uid()) returning * into l;
    insert into public.fan_league_audit (league_id, actor, action) values (l.id, auth.uid(), 'created');
  end if;
  update public.fan_leagues set
    name = coalesce(nullif(p->>'name', ''), name),
    description = case when p ? 'description' then nullif(p->>'description', '') else description end,
    logo_url = case when p ? 'logo_url' then nullif(p->>'logo_url', '') else logo_url end,
    cover_url = case when p ? 'cover_url' then nullif(p->>'cover_url', '') else cover_url end,
    registration = coalesce(nullif(p->>'registration', ''), registration),
    group_label = coalesce(nullif(p->>'group_label', ''), group_label),
    group_required = coalesce((p->>'group_required')::boolean, group_required),
    features = case when jsonb_typeof(p->'features') = 'object' then features || (p->'features') else features end,
    points = case when jsonb_typeof(p->'points') = 'object' then points || (select coalesce(jsonb_object_agg(k, greatest(0, least(1000, (v #>> '{}')::int))), '{}'::jsonb) from jsonb_each(p->'points') x(k, v) where (v #>> '{}') ~ '^\d+$') else points end,
    checkin = case when jsonb_typeof(p->'checkin') = 'object' then checkin || (p->'checkin') else checkin end,
    awards = case when jsonb_typeof(p->'awards') = 'array' then p->'awards' else awards end,
    status = coalesce(nullif(p->>'status', ''), status),
    published_at = case when p->>'status' = 'published' and published_at is null then now() else published_at end,
    updated_at = now()
  where id = l.id returning * into l;
  if p ? 'status' then insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'status', jsonb_build_object('status', l.status)); end if;
  if p ? 'points' then insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'points_rules', l.points); end if;
  return to_jsonb(l);
end $$;

-- ---------- public page ----------
create or replace function public.skor_fl_get(p_ref text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; t public.tournaments; me public.fan_league_members; manage boolean; my_points int; my_rank int;
begin
  select * into l from public.fan_leagues where slug = p_ref or id::text = p_ref or tournament_id = p_ref limit 1;
  if l.id is null then return jsonb_build_object('found', false); end if;
  manage := private.fl_can_manage(l.id);
  if l.status = 'draft' and not manage then return jsonb_build_object('found', false); end if;
  select * into t from public.tournaments where id = l.tournament_id;
  me := private.fl_member(l.id);
  if me.id is not null then
    select coalesce(sum(points), 0) into my_points from public.fan_league_points where league_id = l.id and user_id = me.user_id and status = 'approved';
    select count(*) + 1 into my_rank from (select user_id, sum(points) s from public.fan_league_points where league_id = l.id and status = 'approved' group by user_id) z where z.s > my_points;
  end if;
  return jsonb_build_object('found', true, 'can_manage', manage,
    'league', to_jsonb(l) - 'created_by',
    'competition', jsonb_build_object('name', t.name, 'logo', t.logo_url, 'competition_id', t.competition_id, 'slug', t.slug),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'logo', x.logo_url) order by x.name) from public.teams x
                        where x.tournament_id = l.tournament_id and lower(coalesce(x.registration_status, '')) in ('approved', 'confirmed', 'registered')), '[]'::jsonb),
    'stats', jsonb_build_object('fans', (select count(*) from public.fan_league_members where league_id = l.id),
      'checkins', (select count(*) from public.fan_league_checkins where league_id = l.id),
      'predictions', (select count(*) from public.fan_league_predictions where league_id = l.id)),
    'me', case when me.id is null then null else jsonb_build_object('display_name', me.display_name, 'group_team_id', me.group_team_id,
      'group_locked', me.group_locked_at is not null, 'status', me.status, 'points', my_points, 'rank', my_rank,
      'attended', (select count(*) from public.fan_league_checkins where league_id = l.id and user_id = me.user_id),
      'exact', (select count(*) from public.fan_league_predictions where league_id = l.id and user_id = me.user_id and result = 'exact')) end);
end $$;

create or replace function public.skor_fl_join(p_league uuid, p_display text, p_group text default null, p_accept boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; nm text := left(trim(coalesce(p_display, '')), 40);
begin
  if auth.uid() is null then raise exception 'Sign in to join' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or l.status <> 'published' then raise exception 'This Fan League is not open'; end if;
  if l.registration <> 'open' then raise exception 'This Fan League is invitation only'; end if;
  if not coalesce(p_accept, false) then raise exception 'Accept the Fan League rules to join'; end if;
  if length(nm) < 2 then raise exception 'Choose a display name'; end if;
  if nullif(p_group, '') is not null and not exists (select 1 from public.teams where id = p_group and tournament_id = l.tournament_id) then raise exception 'Choose a valid %', lower(l.group_label); end if;
  if l.group_required and nullif(p_group, '') is null then raise exception 'Choose your %', lower(l.group_label); end if;
  insert into public.fan_league_members (league_id, user_id, display_name, group_team_id, rules_accepted_at)
  values (l.id, auth.uid(), nm, nullif(p_group, ''), now())
  on conflict (league_id, user_id) do update set display_name = excluded.display_name,
    group_team_id = case when public.fan_league_members.group_locked_at is null then excluded.group_team_id else public.fan_league_members.group_team_id end;
  return public.skor_fl_get(l.id::text);
end $$;

-- ---------- attendance (one reusable QR per league) ----------
create or replace function public.skor_fl_checkin_options(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; mins int;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null then raise exception 'Fan League not found'; end if;
  mins := coalesce((l.checkin->>'second_half_minutes')::int, 15);
  return jsonb_build_object('enabled', coalesce((l.features->>'attendance')::boolean, true) and l.status = 'published',
    'points', coalesce((l.points->>'attendance')::int, 10), 'second_half_minutes', mins,
    'live', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'venue', m.venue,
               'status', m.status, 'period', m.match_period, 'home_score', m.home_score, 'away_score', m.away_score,
               'open', private.fl_checkin_open(m, mins),
               'checked_in', exists (select 1 from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id and c.user_id = auth.uid())) order by m.match_time)
             from public.matches m where m.tournament_id = l.tournament_id and private.fl_is_live(m)), '[]'::jsonb),
    'next', (select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue)
             from public.matches m where m.tournament_id = l.tournament_id and lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', 'not started')
             and m.match_date >= (now() at time zone 'Africa/Lagos')::date order by m.match_date, m.match_time limit 1));
end $$;

create or replace function public.skor_fl_checkin(p_league uuid, p_match text, p_lat double precision default null, p_lng double precision default null, p_acc double precision default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; m public.matches; me public.fan_league_members; flag boolean := false; reason text; dist double precision; pts int;
begin
  if auth.uid() is null then raise exception 'Sign in to check in' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or l.status <> 'published' or not coalesce((l.features->>'attendance')::boolean, true) then raise exception 'Check-in is not open for this Fan League'; end if;
  me := private.fl_member(l.id);
  if me.id is null then raise exception 'Join the Fan League first'; end if;
  if me.status <> 'active' then raise exception 'Your Fan League account is suspended'; end if;
  select * into m from public.matches where id = p_match and tournament_id = l.tournament_id;
  if m.id is null then raise exception 'Match not found in this competition'; end if;
  if exists (select 1 from public.fan_league_checkins where league_id = l.id and match_id = m.id and user_id = auth.uid()) then
    return jsonb_build_object('ok', true, 'already', true, 'points', 0);
  end if;
  if not private.fl_checkin_open(m, coalesce((l.checkin->>'second_half_minutes')::int, 15)) then raise exception 'Check-in for this match is closed'; end if;
  -- Location: flag only (never blocks). Flag when no location, or further than the venue radius when a venue point is set.
  if p_lat is null or p_lng is null then flag := true; reason := 'No location shared';
  elsif (l.checkin->>'lat') is not null and (l.checkin->>'lng') is not null then
    dist := 6371000 * 2 * asin(sqrt(power(sin(radians(p_lat - (l.checkin->>'lat')::float8) / 2), 2)
             + cos(radians((l.checkin->>'lat')::float8)) * cos(radians(p_lat)) * power(sin(radians(p_lng - (l.checkin->>'lng')::float8) / 2), 2)));
    if dist > coalesce((l.checkin->>'radius_m')::float8, 600) then flag := true; reason := 'About ' || round(dist / 1000.0, 1) || ' km from the venue'; end if;
  end if;
  insert into public.fan_league_checkins (league_id, match_id, user_id, method, lat, lng, accuracy_m, flagged, flag_reason)
  values (l.id, m.id, auth.uid(), 'qr', p_lat, p_lng, p_acc, flag, reason) on conflict do nothing;
  pts := coalesce((l.points->>'attendance')::int, 10);
  perform private.fl_award(l.id, auth.uid(), 'attendance', m.id, pts, m.home_team_name || ' vs ' || m.away_team_name, 'qr', null);
  return jsonb_build_object('ok', true, 'already', false, 'points', pts, 'flagged', flag, 'match', m.home_team_name || ' vs ' || m.away_team_name);
end $$;

-- ---------- predictions ----------
create or replace function public.skor_fl_fixtures(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null then raise exception 'Fan League not found'; end if;
  return jsonb_build_object(
    'upcoming', coalesce((select jsonb_agg(f order by f->>'date', f->>'time') from (
        select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id,
          'home_logo', (select x.logo_url from public.teams x where x.id = m.home_team_id), 'away_logo', (select x.logo_url from public.teams x where x.id = m.away_team_id),
          'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'round', m.round_name, 'kickoff', private.fl_kickoff(m),
          'open', lower(coalesce(m.status, 'scheduled')) in ('scheduled', 'upcoming', 'not started') and (private.fl_kickoff(m) is null or now() < private.fl_kickoff(m)),
          'mine', (select jsonb_build_object('home', p.home_score, 'away', p.away_score) from public.fan_league_predictions p where p.league_id = l.id and p.match_id = m.id and p.user_id = auth.uid()),
          'count', (select count(*) from public.fan_league_predictions p where p.league_id = l.id and p.match_id = m.id)) f
        from public.matches m where m.tournament_id = l.tournament_id and not private.fl_is_final(m)
          and lower(coalesce(m.status, '')) not in ('cancelled', 'postponed', 'abandoned')
        order by m.match_date nulls last, m.match_time limit 30) z), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(f order by f->>'date' desc) from (
        select jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'home_score', m.home_score, 'away_score', m.away_score,
          'mine', (select jsonb_build_object('home', p.home_score, 'away', p.away_score, 'result', p.result, 'points', p.points, 'status', p.status) from public.fan_league_predictions p where p.league_id = l.id and p.match_id = m.id and p.user_id = auth.uid())) f
        from public.matches m where m.tournament_id = l.tournament_id and (private.fl_is_final(m) or private.fl_is_live(m))
        order by m.match_date desc nulls last, m.match_time desc limit 12) z), '[]'::jsonb));
end $$;

create or replace function public.skor_fl_predict(p_league uuid, p_match text, p_home int, p_away int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; m public.matches; me public.fan_league_members; ko timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in to predict' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or l.status <> 'published' or not coalesce((l.features->>'predictions')::boolean, true) then raise exception 'Predictions are not open'; end if;
  me := private.fl_member(l.id);
  if me.id is null then raise exception 'Join the Fan League first'; end if;
  if me.status <> 'active' then raise exception 'Your Fan League account is suspended'; end if;
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 or p_home > 30 or p_away > 30 then raise exception 'Enter a valid score'; end if;
  select * into m from public.matches where id = p_match and tournament_id = l.tournament_id;
  if m.id is null then raise exception 'Match not found in this competition'; end if;
  ko := private.fl_kickoff(m);
  if lower(coalesce(m.status, 'scheduled')) not in ('scheduled', 'upcoming', 'not started') or (ko is not null and now() >= ko) then raise exception 'Predictions for this match are closed'; end if;
  insert into public.fan_league_predictions (league_id, match_id, user_id, home_score, away_score)
  values (l.id, m.id, auth.uid(), p_home, p_away)
  on conflict (league_id, match_id, user_id) do update set home_score = excluded.home_score, away_score = excluded.away_score, updated_at = now()
    where public.fan_league_predictions.status = 'open';
  return jsonb_build_object('ok', true, 'home', p_home, 'away', p_away);
end $$;

-- Score (or re-score after a correction / void after cancellation) every Fan League prediction for a match.
create or replace function private.fl_score_match(p_match text) returns int
language plpgsql security definer set search_path to '' as $$
declare m public.matches; l public.fan_leagues; p public.fan_league_predictions; res text; pts int; cur public.fan_league_points; n int := 0;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then return 0; end if;
  for l in select * from public.fan_leagues where tournament_id = m.tournament_id loop
    for p in select * from public.fan_league_predictions where league_id = l.id and match_id = m.id loop
      if lower(coalesce(m.status, '')) in ('cancelled', 'abandoned') then
        res := null; pts := 0;
        update public.fan_league_predictions set status = 'void', result = null, points = 0, updated_at = now() where id = p.id;
      elsif private.fl_is_final(m) and m.home_score is not null and m.away_score is not null then
        res := case when p.home_score = m.home_score and p.away_score = m.away_score then 'exact'
                    when sign(p.home_score - p.away_score) = sign(m.home_score - m.away_score) then 'outcome' else 'wrong' end;
        pts := case res when 'exact' then coalesce((l.points->>'exact')::int, 10) when 'outcome' then coalesce((l.points->>'outcome')::int, 5) else 0 end;
        update public.fan_league_predictions set status = 'scored', result = res, points = pts, updated_at = now() where id = p.id;
      else
        continue;  -- not final yet (postponed / reopened): leave as is
      end if;
      select * into cur from public.fan_league_points where league_id = l.id and user_id = p.user_id and activity = 'prediction' and ref_id = m.id and reversal_of is null and reversed_at is null;
      if cur.id is not null and cur.points <> pts then perform private.fl_reverse(cur.id, 'Result changed: prediction re-scored', null); cur := null; end if;
      if (cur.id is null) and pts > 0 then
        perform private.fl_award(l.id, p.user_id, 'prediction', m.id, pts, initcap(res) || ' · ' || m.home_team_name || ' ' || m.home_score || '-' || m.away_score || ' ' || m.away_team_name, 'result', null);
      end if;
      n := n + 1;
    end loop;
  end loop;
  return n;
exception when others then
  raise warning 'fl_score_match %: %', p_match, sqlerrm; return 0;
end $$;

create or replace function private.trg_fl_match() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.fan_leagues where tournament_id = new.tournament_id) then return null; end if;
  if upper(replace(coalesce(new.match_period, ''), ' ', '_')) = 'SECOND_HALF' and upper(replace(coalesce(old.match_period, ''), ' ', '_')) is distinct from 'SECOND_HALF' then
    insert into private.fl_match_phase (match_id, second_half_at) values (new.id, now()) on conflict (match_id) do nothing;
  end if;
  if (new.status is distinct from old.status or new.home_score is distinct from old.home_score or new.away_score is distinct from old.away_score)
     and (private.fl_is_final(new) or private.fl_is_final(old) or lower(coalesce(new.status, '')) in ('cancelled', 'abandoned')) then
    perform private.fl_score_match(new.id);
  end if;
  return null;
end $$;
drop trigger if exists zz_fan_league_match on public.matches;
create trigger zz_fan_league_match after update of status, home_score, away_score, match_period on public.matches
  for each row execute function private.trg_fl_match();

-- ---------- leaderboards ----------
create or replace function public.skor_fl_leaderboard(p_league uuid, p_scope text default 'season', p_week date default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues; wk date; ws timestamptz; we timestamptz;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null then raise exception 'Fan League not found'; end if;
  wk := date_trunc('week', coalesce(p_week, (now() at time zone 'Africa/Lagos')::date))::date;   -- Monday
  ws := case when p_scope = 'week' then (wk::timestamp at time zone 'Africa/Lagos') end;
  we := case when p_scope = 'week' then ((wk + 7)::timestamp at time zone 'Africa/Lagos') end;
  return jsonb_build_object('scope', p_scope, 'week_start', wk, 'week_end', wk + 6,
    'fans', coalesce((select jsonb_agg(r order by (r->>'rank')::int) from (
      select jsonb_build_object('rank', row_number() over (order by s.pts desc, s.exact desc, s.att desc, s.last_at asc), 'display_name', mb.display_name,
        'group', t.name, 'group_id', mb.group_team_id, 'points', s.pts, 'exact', s.exact, 'attended', s.att, 'me', mb.user_id = auth.uid()) r
      from (select x.user_id, sum(x.points) pts, max(x.created_at) last_at,
              count(*) filter (where x.activity = 'prediction' and x.points = coalesce((l.points->>'exact')::int, 10) and x.reversed_at is null and x.reversal_of is null) exact,
              count(*) filter (where x.activity = 'attendance' and x.reversed_at is null) att
            from public.fan_league_points x where x.league_id = l.id and x.status = 'approved'
              and (ws is null or (x.created_at >= ws and x.created_at < we)) group by x.user_id) s
      join public.fan_league_members mb on mb.league_id = l.id and mb.user_id = s.user_id
      left join public.teams t on t.id = mb.group_team_id
      where s.pts > 0 order by s.pts desc, s.exact desc, s.att desc, s.last_at asc limit 100) z), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(r order by (r->>'rank')::int) from (
      select jsonb_build_object('rank', row_number() over (order by g.pts desc, g.fans desc, g.att desc), 'id', t.id, 'name', t.name, 'logo', t.logo_url,
        'points', g.pts, 'supporters', g.fans, 'attended', g.att) r
      from (select x.group_team_id, sum(x.points) pts, count(distinct x.user_id) fans, count(*) filter (where x.activity = 'attendance' and x.reversed_at is null) att
            from public.fan_league_points x where x.league_id = l.id and x.status = 'approved' and x.group_team_id is not null
              and (ws is null or (x.created_at >= ws and x.created_at < we)) group by x.group_team_id) g
      join public.teams t on t.id = g.group_team_id) z), '[]'::jsonb));
end $$;

-- ---------- organiser dashboard ----------
create or replace function public.skor_fl_admin(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare l public.fan_leagues;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return jsonb_build_object('league', to_jsonb(l),
    'stats', jsonb_build_object(
      'fans', (select count(*) from public.fan_league_members where league_id = l.id),
      'fans_with_group', (select count(*) from public.fan_league_members where league_id = l.id and group_team_id is not null),
      'checkins', (select count(*) from public.fan_league_checkins where league_id = l.id),
      'unique_attendees', (select count(distinct user_id) from public.fan_league_checkins where league_id = l.id),
      'repeat_attendees', (select count(*) from (select user_id from public.fan_league_checkins where league_id = l.id group by user_id having count(*) > 1) z),
      'flagged', (select count(*) from public.fan_league_checkins where league_id = l.id and flagged),
      'predictions', (select count(*) from public.fan_league_predictions where league_id = l.id),
      'points', (select coalesce(sum(points), 0) from public.fan_league_points where league_id = l.id and status = 'approved')),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time,
        'status', m.status, 'live', private.fl_is_live(m), 'open', private.fl_checkin_open(m, coalesce((l.checkin->>'second_half_minutes')::int, 15)),
        'checkins', (select count(*) from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id),
        'flagged', (select count(*) from public.fan_league_checkins c where c.league_id = l.id and c.match_id = m.id and c.flagged),
        'predictions', (select count(*) from public.fan_league_predictions p where p.league_id = l.id and p.match_id = m.id))
        order by m.match_date nulls last, m.match_time) from public.matches m where m.tournament_id = l.tournament_id), '[]'::jsonb));
end $$;

create or replace function public.skor_fl_attendance(p_league uuid, p_match text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.fl_can_manage(p_league) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'match_id', c.match_id, 'match', m.home_team_name || ' vs ' || m.away_team_name, 'date', m.match_date,
      'fan', mb.display_name, 'group', t.name, 'at', c.created_at, 'method', c.method, 'flagged', c.flagged, 'flag_reason', c.flag_reason) order by c.created_at desc)
    from public.fan_league_checkins c join public.fan_league_members mb on mb.league_id = c.league_id and mb.user_id = c.user_id
    left join public.teams t on t.id = mb.group_team_id left join public.matches m on m.id = c.match_id
    where c.league_id = p_league and (p_match is null or c.match_id = p_match)), '[]'::jsonb);
end $$;

create or replace function public.skor_fl_members(p_league uuid, p_q text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.fl_can_manage(p_league) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(r order by (r->>'points')::int desc, r->>'display_name') from (
    select jsonb_build_object('user_id', mb.user_id, 'display_name', mb.display_name, 'group', t.name, 'group_id', mb.group_team_id, 'group_locked', mb.group_locked_at is not null,
      'status', mb.status, 'joined_at', mb.joined_at,
      'points', (select coalesce(sum(x.points), 0) from public.fan_league_points x where x.league_id = mb.league_id and x.user_id = mb.user_id and x.status = 'approved'),
      'attended', (select count(*) from public.fan_league_checkins c where c.league_id = mb.league_id and c.user_id = mb.user_id),
      'predictions', (select count(*) from public.fan_league_predictions p where p.league_id = mb.league_id and p.user_id = mb.user_id)) r
    from public.fan_league_members mb left join public.teams t on t.id = mb.group_team_id
    where mb.league_id = p_league and (nullif(trim(coalesce(p_q, '')), '') is null or mb.display_name ilike '%' || trim(p_q) || '%')
    limit 300) z), '[]'::jsonb);
end $$;

-- Organiser actions, all audited: adjust points (reason required), reverse an entry, suspend / reinstate,
-- correct a fan's group, staff check-in for genuine scanning problems, re-score a match.
create or replace function public.skor_fl_admin_action(p_league uuid, p_action text, p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.fan_leagues; u uuid := nullif(p_payload->>'user_id', '')::uuid; reason text := nullif(trim(coalesce(p_payload->>'reason', '')), ''); pts int; m public.matches; r jsonb := '{}'::jsonb;
begin
  select * into l from public.fan_leagues where id = p_league;
  if l.id is null or not private.fl_can_manage(l.id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if p_action in ('adjust', 'reverse', 'suspend', 'set_group') and reason is null then raise exception 'A reason is required'; end if;
  if p_action = 'adjust' then
    pts := (p_payload->>'points')::int;
    if pts is null or pts = 0 or abs(pts) > 500 then raise exception 'Enter points between -500 and 500'; end if;
    if not exists (select 1 from public.fan_league_members where league_id = l.id and user_id = u) then raise exception 'Fan not found'; end if;
    perform private.fl_award(l.id, u, 'adjustment', gen_random_uuid()::text, pts, reason, 'admin', auth.uid());
  elsif p_action = 'reverse' then
    perform private.fl_reverse((p_payload->>'entry_id')::uuid, reason, auth.uid());
  elsif p_action in ('suspend', 'reinstate') then
    update public.fan_league_members set status = case when p_action = 'suspend' then 'suspended' else 'active' end where league_id = l.id and user_id = u;
  elsif p_action = 'set_group' then
    if nullif(p_payload->>'group_id', '') is not null and not exists (select 1 from public.teams where id = p_payload->>'group_id' and tournament_id = l.tournament_id) then raise exception 'Invalid group'; end if;
    update public.fan_league_members set group_team_id = nullif(p_payload->>'group_id', '') where league_id = l.id and user_id = u;   -- earned points stay with their original group
  elsif p_action = 'staff_checkin' then
    select * into m from public.matches where id = p_payload->>'match_id' and tournament_id = l.tournament_id;
    if m.id is null then raise exception 'Match not found'; end if;
    if not exists (select 1 from public.fan_league_members where league_id = l.id and user_id = u) then raise exception 'Fan not found'; end if;
    insert into public.fan_league_checkins (league_id, match_id, user_id, method, verified_by) values (l.id, m.id, u, 'staff', auth.uid()) on conflict do nothing;
    perform private.fl_award(l.id, u, 'attendance', m.id, coalesce((l.points->>'attendance')::int, 10), m.home_team_name || ' vs ' || m.away_team_name, 'staff', auth.uid());
  elsif p_action = 'rescore' then
    r := jsonb_build_object('scored', private.fl_score_match(p_payload->>'match_id'));
  else raise exception 'Unknown action'; end if;
  insert into public.fan_league_audit (league_id, actor, action, target_user, details) values (l.id, auth.uid(), p_action, u, p_payload);
  return r || jsonb_build_object('ok', true);
end $$;

-- A fan's own points history.
create or replace function public.skor_fl_my_points(p_league uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('activity', activity, 'points', points, 'description', description, 'at', created_at, 'reversed', reversed_at is not null) order by created_at desc), '[]'::jsonb)
  from (select * from public.fan_league_points where league_id = p_league and user_id = auth.uid() and status = 'approved' order by created_at desc limit 100) z;
$$;

grant execute on function public.skor_fl_get(text), public.skor_fl_leaderboard(uuid, text, date), public.skor_fl_checkin_options(uuid), public.skor_fl_fixtures(uuid) to anon, authenticated;
grant execute on function public.skor_fl_save(text, jsonb), public.skor_fl_join(uuid, text, text, boolean), public.skor_fl_checkin(uuid, text, double precision, double precision, double precision),
  public.skor_fl_predict(uuid, text, int, int), public.skor_fl_admin(uuid), public.skor_fl_attendance(uuid, text), public.skor_fl_members(uuid, text),
  public.skor_fl_admin_action(uuid, text, jsonb), public.skor_fl_my_points(uuid) to authenticated;
revoke execute on function public.skor_fl_save(text, jsonb), public.skor_fl_join(uuid, text, text, boolean), public.skor_fl_checkin(uuid, text, double precision, double precision, double precision),
  public.skor_fl_predict(uuid, text, int, int), public.skor_fl_admin(uuid), public.skor_fl_attendance(uuid, text), public.skor_fl_members(uuid, text),
  public.skor_fl_admin_action(uuid, text, jsonb), public.skor_fl_my_points(uuid) from anon;
