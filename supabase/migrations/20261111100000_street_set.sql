-- SKOR Street Set: Sunday / street football groups.
-- A Set is a permanent community. A session is one playing day. A session has unlimited matches; every match has
-- exactly two sides, its own players, events and result. No half-time. Teams can be permanent or picked fresh.
-- Individual stats follow the player across sides. Stats and awards are computed from finalized matches only, so
-- they are always reproducible and a match can never be counted twice. Tables are locked down (RLS, no policies):
-- every read and write goes through the functions below, which check membership and role.

create table if not exists public.street_sets (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text,
  location_name text,
  playing_day text default 'Sunday',
  start_time text default '07:00',
  timezone text not null default 'Africa/Lagos',
  team_size int not null default 5 check (team_size between 2 and 11),
  match_minutes int not null default 10 check (match_minutes between 0 and 90),  -- 0 = unlimited
  team_mode text not null default 'mixed' check (team_mode in ('fresh', 'permanent', 'mixed')),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  membership_policy text not null default 'open' check (membership_policy in ('open', 'invite', 'approval')),
  member_limit int,
  invite_code text not null default upper(substr(md5(random()::text), 1, 6)),
  logo_url text,
  owner_id uuid not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.street_set_members (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.street_sets(id) on delete cascade,
  user_id uuid,
  display_name text not null,
  role text not null default 'member' check (role in ('owner', 'admin', 'scorekeeper', 'member')),
  status text not null default 'active' check (status in ('active', 'pending', 'left', 'removed')),
  preferred_position text,
  joined_at timestamptz not null default now()
);
create unique index if not exists street_set_members_user_uq on public.street_set_members (set_id, user_id) where user_id is not null;
create index if not exists street_set_members_set_idx on public.street_set_members (set_id, status);

create table if not exists public.street_teams (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.street_sets(id) on delete cascade,
  name text not null,
  color text not null default '#BFFE00',
  logo_url text,
  captain_member_id uuid references public.street_set_members(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.street_team_members (
  team_id uuid not null references public.street_teams(id) on delete cascade,
  member_id uuid not null references public.street_set_members(id) on delete cascade,
  from_date date not null default current_date,
  to_date date,
  primary key (team_id, member_id, from_date)
);

create table if not exists public.street_sessions (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.street_sets(id) on delete cascade,
  session_date date not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  report jsonb,
  closed_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (set_id, session_date)
);
create table if not exists public.street_attendance (
  session_id uuid not null references public.street_sessions(id) on delete cascade,
  member_id uuid not null references public.street_set_members(id) on delete cascade,
  status text not null default 'in' check (status in ('in', 'out')),
  updated_at timestamptz not null default now(),
  primary key (session_id, member_id)
);

create table if not exists public.street_matches (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.street_sets(id) on delete cascade,
  session_id uuid not null references public.street_sessions(id) on delete cascade,
  seq int not null,
  team_mode text not null default 'fresh' check (team_mode in ('fresh', 'permanent')),
  status text not null default 'ready' check (status in ('ready', 'live', 'finalized', 'void')),
  duration_seconds int,
  started_at timestamptz,
  ended_at timestamptz,
  finalized_at timestamptz,
  home_score int,
  away_score int,
  revision int not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (session_id, seq)
);
create table if not exists public.street_match_sides (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.street_matches(id) on delete cascade,
  side text not null check (side in ('A', 'B')),
  team_id uuid references public.street_teams(id) on delete set null,
  name text not null,
  color text not null default '#BFFE00',
  unique (match_id, side)
);
create table if not exists public.street_match_players (
  match_id uuid not null references public.street_matches(id) on delete cascade,
  side_id uuid not null references public.street_match_sides(id) on delete cascade,
  member_id uuid not null references public.street_set_members(id) on delete cascade,
  is_captain boolean not null default false,
  is_keeper boolean not null default false,
  primary key (match_id, member_id)
);
create table if not exists public.street_match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.street_matches(id) on delete cascade,
  side_id uuid not null references public.street_match_sides(id) on delete cascade,
  event_type text not null check (event_type in ('goal', 'own_goal', 'save', 'yellow_card', 'red_card', 'keeper_change')),
  goal_type text check (goal_type in ('open_play', 'penalty', 'free_kick', 'header')),
  member_id uuid references public.street_set_members(id) on delete set null,
  assist_member_id uuid references public.street_set_members(id) on delete set null,
  second int,
  client_id text,
  voided boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists street_events_client_uq on public.street_match_events (match_id, client_id) where client_id is not null;
create table if not exists public.street_audit_logs (
  id bigint generated always as identity primary key,
  set_id uuid,
  match_id uuid,
  actor uuid,
  action text not null,
  details jsonb,
  created_at timestamptz not null default now()
);

alter table public.street_sets enable row level security;
alter table public.street_set_members enable row level security;
alter table public.street_teams enable row level security;
alter table public.street_team_members enable row level security;
alter table public.street_sessions enable row level security;
alter table public.street_attendance enable row level security;
alter table public.street_matches enable row level security;
alter table public.street_match_sides enable row level security;
alter table public.street_match_players enable row level security;
alter table public.street_match_events enable row level security;
alter table public.street_audit_logs enable row level security;

-- ---------- helpers ----------
create or replace function private.street_me(p_set uuid) returns public.street_set_members
language sql stable security definer set search_path to '' as $$
  select * from public.street_set_members where set_id = p_set and user_id = auth.uid() and status = 'active' limit 1
$$;
create or replace function private.street_can_run(p_set uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select private.current_user_is_admin() or exists (select 1 from public.street_set_members where set_id = p_set and user_id = auth.uid() and status = 'active' and role in ('owner', 'admin', 'scorekeeper'))
$$;
create or replace function private.street_can_admin(p_set uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select private.current_user_is_admin() or exists (select 1 from public.street_set_members where set_id = p_set and user_id = auth.uid() and status = 'active' and role in ('owner', 'admin'))
$$;
create or replace function private.street_can_view(p_set uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.street_sets s where s.id = p_set and (s.visibility = 'public' or (private.street_me(p_set)).id is not null or private.current_user_is_admin()))
$$;
create or replace function private.street_my_name() returns text language sql stable security definer set search_path to '' as $$
  select coalesce(nullif(btrim((select full_name from public.app_users where id = auth.uid()::text)), ''), nullif(split_part((select email from auth.users where id = auth.uid()), '@', 1), ''), 'Player')
$$;
create or replace function private.street_audit(p_set uuid, p_match uuid, p_action text, p_details jsonb) returns void
language sql security definer set search_path to '' as $$
  insert into public.street_audit_logs (set_id, match_id, actor, action, details) values (p_set, p_match, auth.uid(), p_action, p_details)
$$;
-- Score from events: goals for the side, own goals for the other side. Voided events never count.
create or replace function private.street_score(p_match uuid) returns table (side_id uuid, side text, goals int)
language sql stable security definer set search_path to '' as $$
  select s.id, s.side, (
    select count(*)::int from public.street_match_events e
    where e.match_id = p_match and not e.voided and (
      (e.event_type = 'goal' and e.side_id = s.id) or
      (e.event_type = 'own_goal' and e.side_id <> s.id))
  ) from public.street_match_sides s where s.match_id = p_match
$$;

-- ---------- Sets and members ----------
create or replace function public.street_create_set(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.street_sets; base text; slug text;
begin
  if auth.uid() is null then raise exception 'Sign in to create a Street Set'; end if;
  if length(btrim(coalesce(p->>'name', ''))) < 3 then raise exception 'Give the Set a name'; end if;
  base := trim(both '-' from regexp_replace(lower(btrim(p->>'name')), '[^a-z0-9]+', '-', 'g'));
  slug := left(coalesce(nullif(base, ''), 'set'), 40) || '-' || substr(md5(random()::text), 1, 4);
  insert into public.street_sets (slug, name, description, location_name, playing_day, start_time, team_size, match_minutes, team_mode, visibility, membership_policy, member_limit, owner_id)
  values (slug, left(btrim(p->>'name'), 60), left(p->>'description', 500), left(p->>'location_name', 120), coalesce(nullif(p->>'playing_day', ''), 'Sunday'),
          coalesce(nullif(p->>'start_time', ''), '07:00'), coalesce((p->>'team_size')::int, 5), coalesce((p->>'match_minutes')::int, 10),
          coalesce(nullif(p->>'team_mode', ''), 'mixed'), coalesce(nullif(p->>'visibility', ''), 'public'), coalesce(nullif(p->>'membership_policy', ''), 'open'),
          nullif(p->>'member_limit', '')::int, auth.uid())
  returning * into s;
  insert into public.street_set_members (set_id, user_id, display_name, role) values (s.id, auth.uid(), private.street_my_name(), 'owner');
  perform private.street_audit(s.id, null, 'set_created', jsonb_build_object('name', s.name));
  return jsonb_build_object('id', s.id, 'slug', s.slug);
end $$;

create or replace function public.street_update_set(p_set uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not private.street_can_admin(p_set) then raise exception 'Only the Set owner or an admin can change settings'; end if;
  update public.street_sets set
    name = coalesce(left(nullif(btrim(p->>'name'), ''), 60), name),
    description = case when p ? 'description' then left(p->>'description', 500) else description end,
    location_name = case when p ? 'location_name' then left(p->>'location_name', 120) else location_name end,
    playing_day = coalesce(nullif(p->>'playing_day', ''), playing_day),
    start_time = coalesce(nullif(p->>'start_time', ''), start_time),
    team_size = coalesce((p->>'team_size')::int, team_size),
    match_minutes = coalesce((p->>'match_minutes')::int, match_minutes),
    team_mode = coalesce(nullif(p->>'team_mode', ''), team_mode),
    visibility = coalesce(nullif(p->>'visibility', ''), visibility),
    membership_policy = coalesce(nullif(p->>'membership_policy', ''), membership_policy),
    member_limit = case when p ? 'member_limit' then nullif(p->>'member_limit', '')::int else member_limit end,
    logo_url = case when p ? 'logo_url' then nullif(p->>'logo_url', '') else logo_url end,
    updated_at = now()
  where id = p_set;
  return jsonb_build_object('ok', true);
end $$;

-- Join by slug. Open: active at once. Approval: pending until an admin approves. Invite: needs the invite code.
create or replace function public.street_join_set(p_slug text, p_code text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.street_sets; m public.street_set_members; n int; st text;
begin
  if auth.uid() is null then raise exception 'Sign in to join'; end if;
  select * into s from public.street_sets where slug = p_slug and status = 'active';
  if s.id is null then raise exception 'Set not found'; end if;
  select * into m from public.street_set_members where set_id = s.id and user_id = auth.uid();
  if m.id is not null and m.status in ('active', 'pending') then return jsonb_build_object('status', m.status, 'member_id', m.id); end if;
  if s.membership_policy = 'invite' and upper(coalesce(p_code, '')) <> s.invite_code then raise exception 'This Set is invite-only. Ask the organiser for the invite link.'; end if;
  select count(*) into n from public.street_set_members where set_id = s.id and status = 'active';
  if s.member_limit is not null and n >= s.member_limit then raise exception 'This Set is full'; end if;
  st := case when s.membership_policy = 'approval' and upper(coalesce(p_code, '')) <> s.invite_code then 'pending' else 'active' end;
  if m.id is not null then
    update public.street_set_members set status = st, role = 'member', joined_at = now() where id = m.id returning * into m;
  else
    insert into public.street_set_members (set_id, user_id, display_name, status) values (s.id, auth.uid(), private.street_my_name(), st) returning * into m;
  end if;
  return jsonb_build_object('status', m.status, 'member_id', m.id);
end $$;

create or replace function public.street_leave_set(p_set uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  update public.street_set_members set status = 'left' where set_id = p_set and user_id = auth.uid() and role <> 'owner';
  return jsonb_build_object('ok', true);
end $$;

-- Organiser adds a player who is not on SKOR yet (guest). They can claim the profile later.
create or replace function public.street_add_member(p_set uuid, p_name text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.street_set_members;
begin
  if not private.street_can_run(p_set) then raise exception 'Only the organiser can add players'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Enter the player''s name'; end if;
  insert into public.street_set_members (set_id, display_name) values (p_set, left(btrim(regexp_replace(p_name, '\s+', ' ', 'g')), 40)) returning * into m;
  return jsonb_build_object('member_id', m.id);
end $$;

create or replace function public.street_manage_member(p_member uuid, p_action text, p_value text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.street_set_members;
begin
  select * into m from public.street_set_members where id = p_member;
  if m.id is null then raise exception 'Player not found'; end if;
  if not private.street_can_admin(m.set_id) then raise exception 'Only the Set owner or an admin can manage players'; end if;
  if m.role = 'owner' and p_action in ('remove', 'role') then raise exception 'The owner cannot be changed here'; end if;
  if p_action = 'approve' then update public.street_set_members set status = 'active' where id = p_member;
  elsif p_action = 'remove' then update public.street_set_members set status = 'removed' where id = p_member;
  elsif p_action = 'role' and p_value in ('admin', 'scorekeeper', 'member') then update public.street_set_members set role = p_value where id = p_member;
  elsif p_action = 'rename' and length(btrim(coalesce(p_value, ''))) >= 2 then update public.street_set_members set display_name = left(btrim(p_value), 40) where id = p_member;
  elsif p_action = 'position' then update public.street_set_members set preferred_position = left(p_value, 20) where id = p_member;
  else raise exception 'Unknown action';
  end if;
  perform private.street_audit(m.set_id, null, 'member_' || p_action, jsonb_build_object('member', m.display_name, 'value', p_value));
  return jsonb_build_object('ok', true);
end $$;

-- Permanent teams: name, colour, roster (with effective dates), captain.
create or replace function public.street_save_team(p_set uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.street_teams; ids uuid[];
begin
  if not private.street_can_admin(p_set) then raise exception 'Only the Set owner or an admin can manage teams'; end if;
  if nullif(p->>'id', '') is not null then
    update public.street_teams set name = coalesce(left(nullif(btrim(p->>'name'), ''), 40), name), color = coalesce(nullif(p->>'color', ''), color),
      captain_member_id = case when p ? 'captain_member_id' then nullif(p->>'captain_member_id', '')::uuid else captain_member_id end,
      is_active = coalesce((p->>'is_active')::boolean, is_active)
    where id = (p->>'id')::uuid and set_id = p_set returning * into t;
  else
    insert into public.street_teams (set_id, name, color, captain_member_id) values (p_set, left(coalesce(nullif(btrim(p->>'name'), ''), 'Team'), 40), coalesce(nullif(p->>'color', ''), '#BFFE00'), nullif(p->>'captain_member_id', '')::uuid)
    returning * into t;
  end if;
  if t.id is null then raise exception 'Team not found'; end if;
  if p ? 'members' then
    select coalesce(array_agg(x::uuid), '{}') into ids from jsonb_array_elements_text(p->'members') x;
    update public.street_team_members set to_date = current_date where team_id = t.id and to_date is null and not (member_id = any(ids));
    insert into public.street_team_members (team_id, member_id)
      select t.id, mid from unnest(ids) mid
      where not exists (select 1 from public.street_team_members tm where tm.team_id = t.id and tm.member_id = mid and tm.to_date is null)
        and exists (select 1 from public.street_set_members sm where sm.id = mid and sm.set_id = p_set)
    on conflict do nothing;
  end if;
  return jsonb_build_object('id', t.id);
end $$;

-- ---------- Sessions and attendance ----------
create or replace function public.street_open_session(p_set uuid, p_date date default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare d date := coalesce(p_date, (now() at time zone 'Africa/Lagos')::date); s public.street_sessions;
begin
  if not private.street_can_run(p_set) then raise exception 'Only the organiser can open a playing day'; end if;
  insert into public.street_sessions (set_id, session_date, created_by) values (p_set, d, auth.uid())
  on conflict (set_id, session_date) do update set status = case when public.street_sessions.status = 'closed' then 'open' else public.street_sessions.status end
  returning * into s;
  return jsonb_build_object('id', s.id, 'date', s.session_date);
end $$;

-- "I'm in" / "Can't make it" for yourself; organisers can mark anyone.
create or replace function public.street_set_attendance(p_session uuid, p_status text, p_member uuid default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare ss public.street_sessions; me public.street_set_members; target uuid;
begin
  select * into ss from public.street_sessions where id = p_session;
  if ss.id is null then raise exception 'Playing day not found'; end if;
  if p_status not in ('in', 'out') then raise exception 'Unknown status'; end if;
  me := private.street_me(ss.set_id);
  if p_member is not null and p_member is distinct from me.id then
    if not private.street_can_run(ss.set_id) then raise exception 'Only the organiser can mark other players'; end if;
    target := p_member;
  else
    if me.id is null then raise exception 'Join the Set first'; end if;
    target := me.id;
  end if;
  insert into public.street_attendance (session_id, member_id, status) values (p_session, target, p_status)
  on conflict (session_id, member_id) do update set status = excluded.status, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Matches ----------
-- p_sides: [{ "name", "color", "team_id"?, "players": [{ "member_id", "captain", "keeper" }] }, {...}] (exactly two).
create or replace function public.street_create_match(p_session uuid, p_sides jsonb, p_minutes int default null, p_start boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare ss public.street_sessions; st public.street_sets; mt public.street_matches; side jsonb; sid uuid; i int := 0; mode text := 'fresh'; total int; distinct_total int;
begin
  select * into ss from public.street_sessions where id = p_session;
  if ss.id is null then raise exception 'Playing day not found'; end if;
  if ss.status <> 'open' then raise exception 'This playing day is closed'; end if;
  if not private.street_can_run(ss.set_id) then raise exception 'Only the organiser or scorekeeper can create games'; end if;
  select * into st from public.street_sets where id = ss.set_id;
  if jsonb_typeof(p_sides) <> 'array' or jsonb_array_length(p_sides) <> 2 then raise exception 'A game needs exactly two sides'; end if;
  select count(*), count(distinct x->>'member_id') into total, distinct_total
    from jsonb_array_elements(p_sides) sd, jsonb_array_elements(sd->'players') x;
  if total <> distinct_total then raise exception 'The same player cannot play for both sides or appear twice'; end if;
  if exists (select 1 from jsonb_array_elements(p_sides) sd where jsonb_array_length(coalesce(sd->'players', '[]')) < 1) then raise exception 'Each side needs at least one player'; end if;
  if exists (select 1 from jsonb_array_elements(p_sides) sd, jsonb_array_elements(sd->'players') x
             where not exists (select 1 from public.street_set_members m where m.id = (x->>'member_id')::uuid and m.set_id = ss.set_id and m.status = 'active')) then
    raise exception 'Every player must be an active member of this Set';
  end if;
  if exists (select 1 from public.street_matches where session_id = p_session and status = 'live') then raise exception 'Finish the game that is still live first'; end if;
  if exists (select 1 from jsonb_array_elements(p_sides) sd where nullif(sd->>'team_id', '') is not null) then mode := 'permanent'; end if;
  insert into public.street_matches (set_id, session_id, seq, team_mode, duration_seconds, created_by, status, started_at)
  values (ss.set_id, p_session, coalesce((select max(seq) from public.street_matches where session_id = p_session), 0) + 1, mode,
          nullif(coalesce(p_minutes, st.match_minutes), 0) * 60, auth.uid(), case when p_start then 'live' else 'ready' end, case when p_start then now() end)
  returning * into mt;
  for side in select value from jsonb_array_elements(p_sides) loop
    i := i + 1;
    insert into public.street_match_sides (match_id, side, team_id, name, color)
    values (mt.id, case when i = 1 then 'A' else 'B' end, nullif(side->>'team_id', '')::uuid, left(coalesce(nullif(btrim(side->>'name'), ''), case when i = 1 then 'Team A' else 'Team B' end), 30), coalesce(nullif(side->>'color', ''), case when i = 1 then '#FF5060' else '#5BC0FF' end))
    returning id into sid;
    insert into public.street_match_players (match_id, side_id, member_id, is_captain, is_keeper)
    select mt.id, sid, (x->>'member_id')::uuid, coalesce((x->>'captain')::boolean, false), coalesce((x->>'keeper')::boolean, false)
    from jsonb_array_elements(side->'players') x;
  end loop;
  perform private.street_audit(ss.set_id, mt.id, 'match_created', jsonb_build_object('seq', mt.seq));
  return jsonb_build_object('id', mt.id, 'seq', mt.seq, 'status', mt.status);
end $$;

create or replace function public.street_start_match(p_match uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare mt public.street_matches;
begin
  select * into mt from public.street_matches where id = p_match for update;
  if mt.id is null then raise exception 'Game not found'; end if;
  if not private.street_can_run(mt.set_id) then raise exception 'Only the organiser or scorekeeper can start games'; end if;
  if mt.status = 'live' then return jsonb_build_object('status', 'live', 'started_at', mt.started_at); end if;
  if mt.status <> 'ready' then raise exception 'This game has already finished'; end if;
  update public.street_matches set status = 'live', started_at = now() where id = p_match returning * into mt;
  return jsonb_build_object('status', mt.status, 'started_at', mt.started_at);
end $$;

-- p: { side, event_type, member_id, assist_member_id, goal_type, client_id }. client_id makes retries safe (offline).
create or replace function public.street_record_event(p_match uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare mt public.street_matches; sid uuid; e public.street_match_events; mem uuid := nullif(p->>'member_id', '')::uuid; ast uuid := nullif(p->>'assist_member_id', '')::uuid;
begin
  select * into mt from public.street_matches where id = p_match;
  if mt.id is null then raise exception 'Game not found'; end if;
  if not private.street_can_run(mt.set_id) then raise exception 'Only the organiser or scorekeeper can record events'; end if;
  if mt.status not in ('live', 'ready') then raise exception 'This game has finished. Reopen it to make changes.'; end if;
  if mt.status = 'ready' then update public.street_matches set status = 'live', started_at = now() where id = p_match; mt.started_at := now(); end if;
  select id into sid from public.street_match_sides where match_id = p_match and side = upper(coalesce(p->>'side', ''));
  if sid is null then raise exception 'Choose a side'; end if;
  if (p->>'event_type') not in ('goal', 'own_goal', 'save', 'yellow_card', 'red_card', 'keeper_change') then raise exception 'Unknown event'; end if;
  if mem is not null and not exists (select 1 from public.street_match_players where match_id = p_match and member_id = mem and side_id = sid) then
    raise exception 'That player is not on this side in this game';
  end if;
  if ast is not null and (ast = mem or not exists (select 1 from public.street_match_players where match_id = p_match and member_id = ast and side_id = sid)) then
    raise exception 'The assist must be a teammate on the same side';
  end if;
  if nullif(p->>'client_id', '') is not null then
    select * into e from public.street_match_events where match_id = p_match and client_id = p->>'client_id';
    if e.id is not null then return jsonb_build_object('id', e.id, 'duplicate', true); end if;
  end if;
  insert into public.street_match_events (match_id, side_id, event_type, goal_type, member_id, assist_member_id, second, client_id, created_by)
  values (p_match, sid, p->>'event_type', case when p->>'event_type' = 'goal' then coalesce(nullif(p->>'goal_type', ''), 'open_play') end, mem,
          case when p->>'event_type' = 'goal' then ast end,
          greatest(0, extract(epoch from (now() - coalesce(mt.started_at, now())))::int), nullif(p->>'client_id', ''), auth.uid())
  returning * into e;
  if e.event_type = 'keeper_change' and mem is not null then
    update public.street_match_players set is_keeper = (member_id = mem) where match_id = p_match and side_id = sid;
  end if;
  return jsonb_build_object('id', e.id);
end $$;

create or replace function public.street_void_event(p_event uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare e public.street_match_events; mt public.street_matches;
begin
  select * into e from public.street_match_events where id = p_event;
  if e.id is null then raise exception 'Event not found'; end if;
  select * into mt from public.street_matches where id = e.match_id;
  if not private.street_can_run(mt.set_id) then raise exception 'Only the organiser or scorekeeper can undo events'; end if;
  if mt.status = 'finalized' then raise exception 'This game is final. Reopen it to make changes.'; end if;
  update public.street_match_events set voided = true where id = p_event;
  perform private.street_audit(mt.set_id, mt.id, 'event_voided', jsonb_build_object('event', p_event, 'type', e.event_type));
  return jsonb_build_object('ok', true);
end $$;

-- End and finalize in one step (pitchside). Idempotent: ending an already final game changes nothing.
create or replace function public.street_end_match(p_match uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare mt public.street_matches; a int; b int;
begin
  select * into mt from public.street_matches where id = p_match for update;
  if mt.id is null then raise exception 'Game not found'; end if;
  if not private.street_can_run(mt.set_id) then raise exception 'Only the organiser or scorekeeper can end games'; end if;
  if mt.status = 'finalized' then return jsonb_build_object('status', 'finalized', 'home_score', mt.home_score, 'away_score', mt.away_score, 'already', true); end if;
  if mt.status = 'void' then raise exception 'This game was voided'; end if;
  select coalesce(max(goals) filter (where side = 'A'), 0), coalesce(max(goals) filter (where side = 'B'), 0) into a, b from private.street_score(p_match);
  update public.street_matches set status = 'finalized', ended_at = coalesce(ended_at, now()), finalized_at = now(), home_score = a, away_score = b, revision = revision + 1
  where id = p_match returning * into mt;
  perform private.street_audit(mt.set_id, mt.id, 'match_finalized', jsonb_build_object('score', a || '-' || b));
  return jsonb_build_object('status', mt.status, 'home_score', a, 'away_score', b);
end $$;

-- Owner/admin correction: reopen a final game (stats drop it until it is ended again) or void it.
create or replace function public.street_correct_match(p_match uuid, p_action text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare mt public.street_matches;
begin
  select * into mt from public.street_matches where id = p_match for update;
  if mt.id is null then raise exception 'Game not found'; end if;
  if not private.street_can_admin(mt.set_id) then raise exception 'Only the Set owner or an admin can correct a result'; end if;
  if p_action = 'reopen' then
    update public.street_matches set status = 'live', finalized_at = null, revision = revision + 1 where id = p_match;
  elsif p_action = 'void' then
    update public.street_matches set status = 'void', revision = revision + 1 where id = p_match;
  else raise exception 'Unknown action'; end if;
  perform private.street_audit(mt.set_id, mt.id, 'match_' || p_action, jsonb_build_object('reason', p_reason, 'previous', mt.status));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Statistics and awards ----------
-- p_scope: 'session' (needs p_session), 'month' (needs p_month = any date in it) or 'all'.
create or replace function public.street_stats(p_set uuid, p_scope text default 'all', p_session uuid default null, p_month date default null) returns jsonb
language plpgsql volatile security definer set search_path to '' as $$
declare players jsonb; teams jsonb; matches_n int; goals_n int; assists_n int; cs_n int; min_mp int; result jsonb;
begin
  if not private.street_can_view(p_set) then raise exception 'This Set is private'; end if;
  min_mp := case p_scope when 'session' then 3 when 'month' then 5 else 10 end;
  create temp table if not exists _sm (match_id uuid primary key, session_id uuid, played_on date) on commit drop;
  truncate _sm;
  insert into _sm
    select m.id, m.session_id, ss.session_date from public.street_matches m join public.street_sessions ss on ss.id = m.session_id
    where m.set_id = p_set and m.status = 'finalized'
      and (p_scope <> 'session' or m.session_id = p_session)
      and (p_scope <> 'month' or date_trunc('month', ss.session_date) = date_trunc('month', coalesce(p_month, current_date)));

  with sides as (
    select s.id side_id, s.match_id, s.side, s.team_id, s.name, s.color,
      (select count(*) from public.street_match_events e where e.match_id = s.match_id and not e.voided and ((e.event_type = 'goal' and e.side_id = s.id) or (e.event_type = 'own_goal' and e.side_id <> s.id)))::int gf,
      (select count(*) from public.street_match_events e where e.match_id = s.match_id and not e.voided and ((e.event_type = 'goal' and e.side_id <> s.id) or (e.event_type = 'own_goal' and e.side_id = s.id)))::int ga
    from public.street_match_sides s join _sm on _sm.match_id = s.match_id
  ), pm as (
    select mp.member_id, mp.match_id, mp.is_keeper, sd.gf, sd.ga,
      case when sd.gf > sd.ga then 'W' when sd.gf = sd.ga then 'D' else 'L' end res,
      (select count(*) from public.street_match_events e where e.match_id = mp.match_id and not e.voided and e.event_type = 'goal' and e.member_id = mp.member_id)::int goals,
      (select count(*) from public.street_match_events e where e.match_id = mp.match_id and not e.voided and e.event_type = 'goal' and e.assist_member_id = mp.member_id)::int assists,
      (select count(*) from public.street_match_events e where e.match_id = mp.match_id and not e.voided and e.event_type = 'save' and e.member_id = mp.member_id)::int saves,
      (select count(*) from public.street_match_events e where e.match_id = mp.match_id and not e.voided and e.event_type = 'own_goal' and e.member_id = mp.member_id)::int own_goals,
      (select count(*) from public.street_match_events e where e.match_id = mp.match_id and not e.voided and e.event_type = 'yellow_card' and e.member_id = mp.member_id)::int yellows,
      (select count(*) from public.street_match_events e where e.match_id = mp.match_id and not e.voided and e.event_type = 'red_card' and e.member_id = mp.member_id)::int reds
    from public.street_match_players mp join sides sd on sd.side_id = mp.side_id
  ), rated as (
    -- Provisional event-based rating (Street Set profile): only counts what is recorded.
    select pm.*, least(10, greatest(3, 6.0 + goals * 1.0 + assists * 0.6 + case res when 'W' then 0.5 when 'D' then 0.2 else -0.2 end
      + case when is_keeper and ga = 0 then 1.0 else 0 end + case when is_keeper then saves * 0.15 - ga * 0.1 else 0 end
      - yellows * 0.3 - reds * 1.0 - own_goals * 0.5))::numeric(4,2) rating
    from pm
  ), motm as (
    select distinct on (match_id) match_id, member_id from rated order by match_id, rating desc, goals desc, assists desc
  ), agg as (
    select r.member_id, count(*) mp, count(*) filter (where res = 'W') w, count(*) filter (where res = 'D') d, count(*) filter (where res = 'L') l,
      sum(goals) g, sum(assists) a, sum(saves) sv, count(*) filter (where is_keeper and ga = 0) cs, count(*) filter (where is_keeper) kp,
      sum(case when is_keeper then ga else 0 end) conceded, round(avg(rating), 2) rating,
      (select count(*) from motm where motm.member_id = r.member_id) mvp
    from rated r group by r.member_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('member_id', agg.member_id, 'name', m.display_name, 'mp', mp, 'w', w, 'd', d, 'l', l, 'g', g, 'a', a, 'ga_total', g + a,
           'saves', sv, 'clean_sheets', cs, 'keeper_games', kp, 'conceded', conceded, 'rating', rating, 'mvp', mvp,
           'win_pct', round(100.0 * w / nullif(mp, 0)), 'gpm', round(g::numeric / nullif(mp, 0), 2))
         order by rating desc, g desc), '[]'::jsonb)
    into players from agg join public.street_set_members m on m.id = agg.member_id;

  -- Teams: permanent teams by team; fresh sides by exact lineup within a playing day (a "Team A" in game 1 is not the same as in game 5).
  with sides as (
    select s.id side_id, s.match_id, s.team_id, s.name, s.color, _sm.session_id,
      coalesce(s.team_id::text, _sm.session_id::text || ':' || md5((select string_agg(mp.member_id::text, ',' order by mp.member_id) from public.street_match_players mp where mp.side_id = s.id))) team_key,
      (select count(*) from public.street_match_events e where e.match_id = s.match_id and not e.voided and ((e.event_type = 'goal' and e.side_id = s.id) or (e.event_type = 'own_goal' and e.side_id <> s.id)))::int gf,
      (select count(*) from public.street_match_events e where e.match_id = s.match_id and not e.voided and ((e.event_type = 'goal' and e.side_id <> s.id) or (e.event_type = 'own_goal' and e.side_id = s.id)))::int ga,
      (select m.seq from public.street_matches m where m.id = s.match_id) seq, _sm.played_on
    from public.street_match_sides s join _sm on _sm.match_id = s.match_id
    where s.team_id is not null or p_scope = 'session'
  ), streaks as (
    select team_key, max(run) best_streak from (
      select team_key, count(*) run from (
        select team_key, gf > ga won,
          row_number() over (partition by team_key order by played_on, seq) - row_number() over (partition by team_key, gf > ga order by played_on, seq) grp from sides
      ) z where won group by team_key, grp
    ) y group by team_key
  ), t as (
    select sides.team_key, max(sides.team_id::text) team_id,
      coalesce(max(st.name), max(sides.name) || ' (' || (select string_agg(split_part(mm.display_name, ' ', 1), ', ' order by mp.is_captain desc, mm.display_name) from public.street_match_players mp join public.street_set_members mm on mm.id = mp.member_id where mp.side_id = min(sides.side_id::text)::uuid) || ')') name,
      coalesce(max(st.color), max(sides.color)) color, count(*) mp, count(*) filter (where gf > ga) w, count(*) filter (where gf = ga) d, count(*) filter (where gf < ga) l,
      sum(gf) gf, sum(ga) ga, coalesce(max(streaks.best_streak), 0) best_streak
    from sides left join public.street_teams st on st.id = sides.team_id left join streaks on streaks.team_key = sides.team_key
    group by sides.team_key
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', team_key, 'team_id', team_id, 'name', name, 'color', color, 'mp', mp, 'w', w, 'd', d, 'l', l, 'gf', gf, 'ga', ga,
           'pts', w * 3 + d, 'best_streak', best_streak) order by (w * 3 + d) desc, (gf - ga) desc, gf desc), '[]'::jsonb)
    into teams from t;

  select count(*) into matches_n from _sm;
  select coalesce(sum((p->>'g')::int), 0), coalesce(sum((p->>'a')::int), 0), coalesce(sum((p->>'clean_sheets')::int), 0) into goals_n, assists_n, cs_n from jsonb_array_elements(players) p;
  goals_n := coalesce((select count(*) from public.street_match_events e join _sm on _sm.match_id = e.match_id where not e.voided and e.event_type in ('goal', 'own_goal')), 0);

  result := jsonb_build_object(
    'scope', p_scope, 'matches', matches_n, 'goals', goals_n, 'assists', assists_n, 'clean_sheets', cs_n,
    'players_count', jsonb_array_length(players), 'goals_per_game', case when matches_n > 0 then round(goals_n::numeric / matches_n, 2) end,
    'players', players, 'teams', teams,
    'awards', jsonb_build_object(
      'king', (select p from jsonb_array_elements(players) p where (p->>'mp')::int >= min_mp order by (p->>'rating')::numeric desc, (p->>'ga_total')::int desc limit 1),
      'golden_boot', (select p from jsonb_array_elements(players) p where (p->>'g')::int > 0 order by (p->>'g')::int desc, (p->>'mp')::int asc limit 1),
      'playmaker', (select p from jsonb_array_elements(players) p where (p->>'a')::int > 0 order by (p->>'a')::int desc, (p->>'mp')::int asc limit 1),
      'golden_glove', (select p from jsonb_array_elements(players) p where (p->>'clean_sheets')::int > 0 order by (p->>'clean_sheets')::int desc, (p->>'conceded')::int asc limit 1),
      'mvp', (select p from jsonb_array_elements(players) p where (p->>'mvp')::int > 0 order by (p->>'mvp')::int desc, (p->>'rating')::numeric desc limit 1),
      'winning_machine', (select p from jsonb_array_elements(players) p where (p->>'mp')::int >= min_mp order by (p->>'win_pct')::numeric desc, (p->>'mp')::int desc limit 1),
      'team_of_day', (select t from jsonb_array_elements(teams) t where (t->>'mp')::int >= 1 order by (t->>'w')::int desc, ((t->>'gf')::int - (t->>'ga')::int) desc limit 1),
      'highest_scoring_team', (select t from jsonb_array_elements(teams) t order by (t->>'gf')::int desc limit 1),
      'best_defence', (select t from jsonb_array_elements(teams) t where (t->>'mp')::int >= 2 order by ((t->>'ga')::numeric / (t->>'mp')::int) asc, (t->>'mp')::int desc limit 1),
      'longest_streak', (select t from jsonb_array_elements(teams) t where (t->>'best_streak')::int >= 2 order by (t->>'best_streak')::int desc limit 1)
    ),
    'min_matches_for_rate_awards', min_mp,
    'rating_note', 'Provisional Street Set rating from recorded goals, assists, saves, clean sheets, cards and results.'
  );
  return result;
end $$;

-- Close the day: snapshot the session report (stats + awards) and lock new games.
create or replace function public.street_close_session(p_session uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare ss public.street_sessions; rep jsonb;
begin
  select * into ss from public.street_sessions where id = p_session;
  if ss.id is null then raise exception 'Playing day not found'; end if;
  if not private.street_can_run(ss.set_id) then raise exception 'Only the organiser can close the day'; end if;
  if exists (select 1 from public.street_matches where session_id = p_session and status = 'live') then raise exception 'End the live game first'; end if;
  rep := public.street_stats(ss.set_id, 'session', p_session, null);
  update public.street_sessions set status = 'closed', closed_at = now(), report = rep where id = p_session;
  perform private.street_audit(ss.set_id, null, 'session_closed', jsonb_build_object('date', ss.session_date, 'matches', rep->'matches'));
  return rep;
end $$;

-- ---------- Reads ----------
create or replace function public.street_list_sets(p_mine boolean default false, p_search text default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'location', s.location_name, 'day', s.playing_day, 'time', s.start_time,
           'team_size', s.team_size, 'members', (select count(*) from public.street_set_members m where m.set_id = s.id and m.status = 'active'),
           'my_role', (select m.role from public.street_set_members m where m.set_id = s.id and m.user_id = auth.uid() and m.status = 'active'),
           'logo', s.logo_url) order by s.created_at desc), '[]'::jsonb)
  from public.street_sets s
  where s.status = 'active'
    and (case when p_mine then exists (select 1 from public.street_set_members m where m.set_id = s.id and m.user_id = auth.uid() and m.status in ('active', 'pending'))
         else s.visibility = 'public' or exists (select 1 from public.street_set_members m where m.set_id = s.id and m.user_id = auth.uid() and m.status = 'active') end)
    and (p_search is null or s.name ilike '%' || p_search || '%' or s.location_name ilike '%' || p_search || '%')
$$;

create or replace function public.street_set_detail(p_slug text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare s public.street_sets; me public.street_set_members; can_view boolean; d date := (now() at time zone 'Africa/Lagos')::date; sess public.street_sessions;
begin
  select * into s from public.street_sets where slug = p_slug and status = 'active';
  if s.id is null then raise exception 'Set not found'; end if;
  me := private.street_me(s.id);
  can_view := s.visibility = 'public' or me.id is not null or private.current_user_is_admin();
  select * into sess from public.street_sessions where set_id = s.id and (status = 'open' or session_date = d) order by (status = 'open') desc, session_date desc limit 1;
  return jsonb_build_object(
    'set', jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'description', s.description, 'location', s.location_name, 'day', s.playing_day, 'time', s.start_time,
            'team_size', s.team_size, 'match_minutes', s.match_minutes, 'team_mode', s.team_mode, 'visibility', s.visibility, 'membership_policy', s.membership_policy,
            'member_limit', s.member_limit, 'logo', s.logo_url, 'invite_code', case when private.street_can_admin(s.id) then s.invite_code end),
    'me', case when me.id is not null then jsonb_build_object('member_id', me.id, 'role', me.role, 'name', me.display_name) else
            (select jsonb_build_object('member_id', m.id, 'role', m.role, 'status', m.status) from public.street_set_members m where m.set_id = s.id and m.user_id = auth.uid()) end,
    'can_run', private.street_can_run(s.id), 'can_admin', private.street_can_admin(s.id), 'can_view', can_view,
    'members', case when can_view then coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.display_name, 'role', m.role, 'status', m.status, 'position', m.preferred_position, 'is_user', m.user_id is not null) order by m.role = 'owner' desc, m.display_name)
                 from public.street_set_members m where m.set_id = s.id and (m.status = 'active' or (m.status = 'pending' and private.street_can_admin(s.id)))), '[]'::jsonb) else '[]'::jsonb end,
    'teams', case when can_view then coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'color', t.color, 'captain_member_id', t.captain_member_id,
                 'members', coalesce((select jsonb_agg(tm.member_id) from public.street_team_members tm where tm.team_id = t.id and tm.to_date is null), '[]'::jsonb)) order by t.name)
                 from public.street_teams t where t.set_id = s.id and t.is_active), '[]'::jsonb) else '[]'::jsonb end,
    'session', case when sess.id is not null then jsonb_build_object('id', sess.id, 'date', sess.session_date, 'status', sess.status) end,
    'sessions', case when can_view then coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'date', x.session_date, 'status', x.status,
                 'matches', (select count(*) from public.street_matches m where m.session_id = x.id and m.status = 'finalized')) order by x.session_date desc)
                 from (select * from public.street_sessions where set_id = s.id order by session_date desc limit 30) x), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

create or replace function public.street_session_detail(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare ss public.street_sessions; me public.street_set_members;
begin
  select * into ss from public.street_sessions where id = p_session;
  if ss.id is null then raise exception 'Playing day not found'; end if;
  if not private.street_can_view(ss.set_id) then raise exception 'This Set is private'; end if;
  me := private.street_me(ss.set_id);
  return jsonb_build_object(
    'session', jsonb_build_object('id', ss.id, 'set_id', ss.set_id, 'date', ss.session_date, 'status', ss.status, 'report', ss.report),
    'my_attendance', (select status from public.street_attendance where session_id = ss.id and member_id = me.id),
    'attendance', coalesce((select jsonb_agg(jsonb_build_object('member_id', a.member_id, 'name', m.display_name, 'status', a.status) order by m.display_name)
                   from public.street_attendance a join public.street_set_members m on m.id = a.member_id where a.session_id = ss.id), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(jsonb_build_object(
        'id', mt.id, 'seq', mt.seq, 'status', mt.status, 'team_mode', mt.team_mode, 'duration_seconds', mt.duration_seconds, 'started_at', mt.started_at, 'ended_at', mt.ended_at,
        'score', (select jsonb_object_agg(sc.side, sc.goals) from private.street_score(mt.id) sc),
        'sides', (select jsonb_agg(jsonb_build_object('id', sd.id, 'side', sd.side, 'name', sd.name, 'color', sd.color, 'team_id', sd.team_id,
                  'players', (select jsonb_agg(jsonb_build_object('member_id', mp.member_id, 'name', m.display_name, 'captain', mp.is_captain, 'keeper', mp.is_keeper) order by mp.is_keeper desc, mp.is_captain desc, m.display_name)
                              from public.street_match_players mp join public.street_set_members m on m.id = mp.member_id where mp.side_id = sd.id)) order by sd.side)
                  from public.street_match_sides sd where sd.match_id = mt.id),
        'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'type', e.event_type, 'goal_type', e.goal_type, 'side', sd.side, 'member_id', e.member_id,
                  'name', m.display_name, 'assist', am.display_name, 'second', e.second) order by e.created_at)
                  from public.street_match_events e join public.street_match_sides sd on sd.id = e.side_id
                  left join public.street_set_members m on m.id = e.member_id left join public.street_set_members am on am.id = e.assist_member_id
                  where e.match_id = mt.id and not e.voided), '[]'::jsonb)
      ) order by mt.seq desc) from public.street_matches mt where mt.session_id = ss.id and mt.status <> 'void'), '[]'::jsonb)
  );
end $$;

-- Grants
revoke all on function public.street_create_set(jsonb), public.street_update_set(uuid, jsonb), public.street_join_set(text, text), public.street_leave_set(uuid),
  public.street_add_member(uuid, text), public.street_manage_member(uuid, text, text), public.street_save_team(uuid, jsonb), public.street_open_session(uuid, date),
  public.street_set_attendance(uuid, text, uuid), public.street_create_match(uuid, jsonb, int, boolean), public.street_start_match(uuid), public.street_record_event(uuid, jsonb),
  public.street_void_event(uuid), public.street_end_match(uuid), public.street_correct_match(uuid, text, text), public.street_close_session(uuid) from public, anon;
grant execute on function public.street_create_set(jsonb), public.street_update_set(uuid, jsonb), public.street_join_set(text, text), public.street_leave_set(uuid),
  public.street_add_member(uuid, text), public.street_manage_member(uuid, text, text), public.street_save_team(uuid, jsonb), public.street_open_session(uuid, date),
  public.street_set_attendance(uuid, text, uuid), public.street_create_match(uuid, jsonb, int, boolean), public.street_start_match(uuid), public.street_record_event(uuid, jsonb),
  public.street_void_event(uuid), public.street_end_match(uuid), public.street_correct_match(uuid, text, text), public.street_close_session(uuid) to authenticated;
grant execute on function public.street_list_sets(boolean, text), public.street_set_detail(text), public.street_session_detail(uuid), public.street_stats(uuid, text, uuid, date) to anon, authenticated;
