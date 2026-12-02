-- Basketball and athletics operational schema added for SKOR Africa.
create table if not exists public.athletics_attempts (
  id text primary key default gen_random_uuid()::text,
  entry_id text not null,
  round_id text not null,
  event_id text not null,
  tournament_id text not null,
  athlete_id text,
  attempt_number integer not null,
  result_value numeric,
  result_display text,
  wind_reading numeric,
  foul boolean not null default false,
  pass boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (entry_id, attempt_number)
);

create table if not exists public.athletics_relay_members (
  id text primary key default gen_random_uuid()::text,
  tournament_id text not null,
  event_id text not null,
  team_id text,
  team_name text,
  athlete_id text not null,
  athlete_name text not null,
  leg_number integer not null check (leg_number > 0),
  created_by uuid default auth.uid(),
  created_at timestamptz default now(),
  unique (event_id, team_id, leg_number),
  unique (event_id, athlete_id)
);

alter table public.athletics_registrations add column if not exists check_in_status text not null default 'not_checked_in';
alter table public.athletics_registrations add column if not exists checked_in_at timestamptz;
alter table public.athletics_registrations add column if not exists checked_in_by uuid;

create index if not exists athletics_attempts_round_idx on public.athletics_attempts(round_id);
create index if not exists athletics_attempts_event_idx on public.athletics_attempts(event_id);
create index if not exists athletics_relay_members_event_idx on public.athletics_relay_members(event_id);

alter table public.athletics_attempts enable row level security;
alter table public.athletics_relay_members enable row level security;

drop policy if exists athletics_attempts_public_read on public.athletics_attempts;
create policy athletics_attempts_public_read on public.athletics_attempts for select using (true);
drop policy if exists athletics_attempts_organizer_write on public.athletics_attempts;
create policy athletics_attempts_organizer_write on public.athletics_attempts for all to authenticated
using (exists (select 1 from public.tournaments t where t.id = tournament_id and t.created_by = auth.uid()))
with check (exists (select 1 from public.tournaments t where t.id = tournament_id and t.created_by = auth.uid()));

drop policy if exists athletics_relay_members_public_read on public.athletics_relay_members;
create policy athletics_relay_members_public_read on public.athletics_relay_members for select using (true);
drop policy if exists athletics_relay_members_organizer_write on public.athletics_relay_members;
create policy athletics_relay_members_organizer_write on public.athletics_relay_members for all to authenticated
using (exists (select 1 from public.tournaments t where t.id = tournament_id and t.created_by = auth.uid()))
with check (exists (select 1 from public.tournaments t where t.id = tournament_id and t.created_by = auth.uid()));

-- Basketball writes are performed by backend_gateway after organizer authorization.
revoke insert, update, delete on public.basketball_events, public.basketball_matches,
  public.basketball_player_stats, public.basketball_quarters, public.basketball_rosters,
  public.basketball_team_stats from anon, authenticated;
