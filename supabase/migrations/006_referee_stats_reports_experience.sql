-- SKOR Africa: Referee System 2.0 + Statistics 2.0 foundation
-- Applied to production 2026-08-14. Safe to re-run on a fresh schema after core tables exist.

alter table public.referee_profiles
  add column if not exists association text,
  add column if not exists license_no text,
  add column if not exists matches_officiated integer not null default 0,
  add column if not exists centre_matches integer not null default 0,
  add column if not exists assistant_matches integer not null default 0,
  add column if not exists fourth_official_matches integer not null default 0,
  add column if not exists finals_officiated integer not null default 0,
  add column if not exists yellow_cards_issued integer not null default 0,
  add column if not exists red_cards_issued integer not null default 0,
  add column if not exists penalties_awarded integer not null default 0,
  add column if not exists completed_reports integer not null default 0,
  add column if not exists corrections_count integer not null default 0,
  add column if not exists verified_complaints integer not null default 0,
  add column if not exists organizer_rating numeric(4,2) not null default 0,
  add column if not exists rating_count integer not null default 0,
  add column if not exists skor_rating numeric(4,2) not null default 0,
  add column if not exists ranking_points numeric(10,2) not null default 0;

alter table public.match_assignments
  add column if not exists referee_profile_id text references public.referee_profiles(id) on delete set null,
  add column if not exists tournament_id text,
  add column if not exists assigned_by uuid,
  add column if not exists notes text,
  add column if not exists accepted_at timestamptz,
  add column if not exists completed_at timestamptz;
create unique index if not exists match_assignments_match_role_unique on public.match_assignments(match_id, role) where status='active';
create index if not exists match_assignments_referee_profile_idx on public.match_assignments(referee_profile_id);

create table if not exists public.referee_match_reports (
 id text primary key default gen_random_uuid()::text,
 match_id text not null references public.matches(id) on delete cascade,
 tournament_id text,
 referee_profile_id text not null references public.referee_profiles(id) on delete cascade,
 assignment_id text references public.match_assignments(id) on delete set null,
 final_home_score integer, final_away_score integer,
 yellow_cards integer not null default 0, red_cards integer not null default 0,
 penalties_awarded integer not null default 0,
 incidents text, disciplinary_notes text,
 status text not null default 'draft', submitted_at timestamptz, verified_at timestamptz, verified_by uuid,
 created_by uuid default auth.uid(), created_at timestamptz default now(), updated_at timestamptz default now(),
 unique(match_id, referee_profile_id)
);

create table if not exists public.referee_ratings (
 id text primary key default gen_random_uuid()::text,
 match_id text not null references public.matches(id) on delete cascade,
 referee_profile_id text not null references public.referee_profiles(id) on delete cascade,
 tournament_id text, rated_by uuid default auth.uid(),
 match_control numeric(3,1) not null check(match_control between 1 and 10),
 consistency numeric(3,1) not null check(consistency between 1 and 10),
 communication numeric(3,1) not null check(communication between 1 and 10),
 reporting numeric(3,1) not null check(reporting between 1 and 10),
 professionalism numeric(3,1) not null check(professionalism between 1 and 10),
 overall numeric(3,1) generated always as ((match_control+consistency+communication+reporting+professionalism)/5.0) stored,
 notes text, created_at timestamptz default now(), unique(match_id,rated_by)
);

create or replace function public.is_match_referee(m_id text) returns boolean language sql stable security definer set search_path='public' as $$
 select public.is_super_admin() or exists(select 1 from public.match_assignments ma where ma.match_id=m_id and ma.status='active' and (ma.user_id=auth.uid()::text or ma.user_email=coalesce(auth.jwt()->>'email','')) and ma.role in ('referee','centre_referee'));
$$;
create or replace function public.is_assigned_match_referee(m_id text) returns boolean language sql stable security definer set search_path='public' as $$
 select public.is_super_admin() or exists(select 1 from public.match_assignments ma where ma.match_id=m_id and ma.status in ('active','completed') and (ma.user_id=auth.uid()::text or ma.user_email=coalesce(auth.jwt()->>'email','')) and ma.role in ('referee','centre_referee'));
$$;

alter table public.referee_match_reports enable row level security;
alter table public.referee_ratings enable row level security;
drop policy if exists referee_reports_public_read on public.referee_match_reports;
create policy referee_reports_public_read on public.referee_match_reports for select using(status in ('submitted','verified') or created_by=auth.uid() or public.is_super_admin());
drop policy if exists referee_reports_assigned_write on public.referee_match_reports;
create policy referee_reports_assigned_write on public.referee_match_reports for all using(public.is_assigned_match_referee(match_id) or public.is_super_admin()) with check(public.is_assigned_match_referee(match_id) or public.is_super_admin());
drop policy if exists referee_ratings_public_read on public.referee_ratings;
create policy referee_ratings_public_read on public.referee_ratings for select using(true);

-- Assigned centre referees can write only events for their own active match.
drop policy if exists match_events_assigned_referee_write on public.match_events;
create policy match_events_assigned_referee_write on public.match_events for all using(public.is_match_referee(match_id) or created_by=auth.uid() or public.is_super_admin()) with check(public.is_match_referee(match_id) or created_by=auth.uid() or public.is_super_admin());

alter table public.tournament_players
 add column if not exists avg_rating numeric(4,2) not null default 0,
 add column if not exists rating_count integer not null default 0,
 add column if not exists clean_sheets integer not null default 0,
 add column if not exists goalkeeper_saves integer not null default 0,
 add column if not exists penalties_scored integer not null default 0,
 add column if not exists penalties_missed integer not null default 0;

create table if not exists public.player_match_ratings (
 id text primary key default gen_random_uuid()::text,
 match_id text not null references public.matches(id) on delete cascade,
 tournament_id text not null,
 tournament_player_id text not null references public.tournament_players(id) on delete cascade,
 rating numeric(3,1) not null check(rating between 1 and 10), rated_by uuid default auth.uid(),
 created_at timestamptz default now(), updated_at timestamptz default now(), unique(match_id,tournament_player_id)
);
alter table public.player_match_ratings enable row level security;
drop policy if exists player_match_ratings_public_read on public.player_match_ratings;
create policy player_match_ratings_public_read on public.player_match_ratings for select using(true);
