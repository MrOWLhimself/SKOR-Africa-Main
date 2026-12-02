-- SKOR Africa v71.21.0
-- FASU Phase 1 + Phase 2 operational foundation.
-- Safe package migration. Review in staging before production application.

create extension if not exists pgcrypto;

create table if not exists public.fasu_games_editions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  year integer not null,
  host_city text,
  host_country text,
  starts_on date,
  ends_on date,
  status text not null default 'planning' check (status in ('planning','registration','active','completed','archived')),
  public_status text not null default 'draft' check (public_status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fasu_delegations (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  country_code text, country_name text not null, zone_code text, federation_name text,
  head_of_delegation text, contact_email text, contact_phone text,
  status text not null default 'invited' check (status in ('invited','started','submitted','verified','active','withdrawn')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(edition_id,country_name)
);

create table if not exists public.fasu_institutions (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  delegation_id uuid references public.fasu_delegations(id) on delete set null,
  name text not null, short_name text, country_name text not null, city text, logo_url text,
  verification_status text not null default 'draft' check (verification_status in ('draft','submitted','verified','rejected')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(edition_id,name)
);

create table if not exists public.fasu_athletes (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  institution_id uuid references public.fasu_institutions(id) on delete set null,
  delegation_id uuid references public.fasu_delegations(id) on delete set null,
  external_id text, full_name text not null, gender text, date_of_birth date, nationality text,
  photo_url text, eligibility_status text not null default 'pending' check (eligibility_status in ('pending','eligible','ineligible','withdrawn')),
  verification_status text not null default 'draft' check (verification_status in ('draft','submitted','verified','rejected')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists fasu_athlete_external_unique on public.fasu_athletes(edition_id,external_id) where external_id is not null;

create table if not exists public.fasu_sports (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  sport_key text not null, name text not null, engine_key text, active boolean not null default false,
  sort_order integer not null default 0, settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(edition_id,sport_key)
);

create table if not exists public.fasu_venues (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  name text not null, short_name text, address text, city text, timezone text default 'Africa/Cairo',
  competition_areas jsonb not null default '[]'::jsonb, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(edition_id,name)
);

create table if not exists public.fasu_events (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  sport_id uuid not null references public.fasu_sports(id) on delete cascade,
  event_key text not null, name text not null, category text, gender text, scoring_type text not null default 'rank',
  medal_event boolean not null default false, rules jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(edition_id,event_key)
);

create table if not exists public.fasu_event_entries (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  event_id uuid not null references public.fasu_events(id) on delete cascade,
  institution_id uuid references public.fasu_institutions(id) on delete cascade,
  athlete_id uuid references public.fasu_athletes(id) on delete cascade,
  team_name text, bib_number text, seed text, status text not null default 'entered',
  created_at timestamptz not null default now(), unique(event_id,athlete_id,institution_id)
);

create table if not exists public.fasu_schedule_items (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  sport_id uuid references public.fasu_sports(id) on delete set null, event_id uuid references public.fasu_events(id) on delete set null,
  venue_id uuid references public.fasu_venues(id) on delete set null, competition_area text,
  title text not null, round_name text, starts_at timestamptz, ends_at timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled','delayed','live','completed','postponed','cancelled')),
  public_status text not null default 'draft' check (public_status in ('draft','published','hidden')),
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.fasu_results (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  event_id uuid references public.fasu_events(id) on delete set null, schedule_item_id uuid references public.fasu_schedule_items(id) on delete set null,
  result_key text not null, result_payload jsonb not null default '{}'::jsonb,
  verification_status text not null default 'draft' check (verification_status in ('draft','submitted','verified','official','disputed','withdrawn')),
  source_reference text, submitted_by uuid, submitted_at timestamptz, verified_by uuid, verified_at timestamptz,
  official_at timestamptz, correction_reason text, version integer not null default 1,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(edition_id,result_key,version)
);

create table if not exists public.fasu_medals (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  result_id uuid not null references public.fasu_results(id) on delete cascade, event_id uuid references public.fasu_events(id) on delete set null,
  medal text not null check (medal in ('gold','silver','bronze')),
  athlete_id uuid references public.fasu_athletes(id) on delete set null, institution_id uuid references public.fasu_institutions(id) on delete set null,
  delegation_id uuid references public.fasu_delegations(id) on delete set null, awarded_at timestamptz not null default now(),
  unique(result_id,medal,athlete_id,institution_id)
);

create table if not exists public.fasu_import_batches (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  import_type text not null, file_name text, status text not null default 'uploaded' check (status in ('uploaded','parsing','validated','needs_review','approved','committed','failed')),
  row_count integer not null default 0, valid_count integer not null default 0, error_count integer not null default 0,
  validation_report jsonb not null default '{}'::jsonb, created_by uuid, created_at timestamptz not null default now(), committed_at timestamptz
);

create table if not exists public.fasu_operator_roles (
  id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.fasu_games_editions(id) on delete cascade,
  user_id uuid not null, role_key text not null check (role_key in ('fasu_super_admin','games_admin','sport_admin','result_operator','media_operator','skor_technical_admin')),
  sport_id uuid references public.fasu_sports(id) on delete cascade, active boolean not null default true,
  created_at timestamptz not null default now(), unique(edition_id,user_id,role_key,sport_id)
);

create table if not exists public.fasu_audit_log (
  id bigint generated always as identity primary key, edition_id uuid references public.fasu_games_editions(id) on delete cascade,
  actor_id uuid, action text not null, entity_type text not null, entity_id text, before_data jsonb, after_data jsonb,
  reason text, created_at timestamptz not null default now()
);

create index if not exists fasu_schedule_edition_start_idx on public.fasu_schedule_items(edition_id,starts_at);
create index if not exists fasu_results_edition_status_idx on public.fasu_results(edition_id,verification_status);
create index if not exists fasu_athletes_edition_institution_idx on public.fasu_athletes(edition_id,institution_id);
create index if not exists fasu_medals_edition_idx on public.fasu_medals(edition_id);
create index if not exists fasu_audit_edition_created_idx on public.fasu_audit_log(edition_id,created_at desc);

create or replace view public.fasu_medal_table with (security_invoker=true) as
select m.edition_id,'institution'::text as scope,i.id as entity_id,i.name as entity_name,i.country_name,
  count(*) filter(where m.medal='gold')::int gold,
  count(*) filter(where m.medal='silver')::int silver,
  count(*) filter(where m.medal='bronze')::int bronze,
  count(*)::int total,
  dense_rank() over(partition by m.edition_id order by count(*) filter(where m.medal='gold') desc,count(*) filter(where m.medal='silver') desc,count(*) filter(where m.medal='bronze') desc)::int rank_position
from public.fasu_medals m join public.fasu_results r on r.id=m.result_id and r.verification_status='official'
join public.fasu_institutions i on i.id=m.institution_id group by m.edition_id,i.id,i.name,i.country_name
union all
select m.edition_id,'country'::text,d.id,d.country_name,d.country_name,
  count(*) filter(where m.medal='gold')::int,count(*) filter(where m.medal='silver')::int,count(*) filter(where m.medal='bronze')::int,count(*)::int,
  dense_rank() over(partition by m.edition_id order by count(*) filter(where m.medal='gold') desc,count(*) filter(where m.medal='silver') desc,count(*) filter(where m.medal='bronze') desc)::int
from public.fasu_medals m join public.fasu_results r on r.id=m.result_id and r.verification_status='official'
join public.fasu_delegations d on d.id=m.delegation_id group by m.edition_id,d.id,d.country_name;

alter table public.fasu_games_editions enable row level security;
alter table public.fasu_delegations enable row level security;
alter table public.fasu_institutions enable row level security;
alter table public.fasu_athletes enable row level security;
alter table public.fasu_sports enable row level security;
alter table public.fasu_venues enable row level security;
alter table public.fasu_events enable row level security;
alter table public.fasu_event_entries enable row level security;
alter table public.fasu_schedule_items enable row level security;
alter table public.fasu_results enable row level security;
alter table public.fasu_medals enable row level security;
alter table public.fasu_import_batches enable row level security;
alter table public.fasu_operator_roles enable row level security;
alter table public.fasu_audit_log enable row level security;

-- Public read is intentionally limited to published/official operational outputs.
drop policy if exists fasu_public_editions on public.fasu_games_editions;
create policy fasu_public_editions on public.fasu_games_editions for select to anon,authenticated using (public_status='published');
drop policy if exists fasu_public_sports on public.fasu_sports;
create policy fasu_public_sports on public.fasu_sports for select to anon,authenticated using (active=true);
drop policy if exists fasu_public_schedule on public.fasu_schedule_items;
create policy fasu_public_schedule on public.fasu_schedule_items for select to anon,authenticated using (public_status='published');
drop policy if exists fasu_public_results on public.fasu_results;
create policy fasu_public_results on public.fasu_results for select to anon,authenticated using (verification_status='official');
drop policy if exists fasu_public_medals on public.fasu_medals;
create policy fasu_public_medals on public.fasu_medals for select to anon,authenticated using (exists(select 1 from public.fasu_results r where r.id=result_id and r.verification_status='official'));

-- Administrative writes must be performed through authenticated server/edge operations that validate fasu_operator_roles.
-- No broad public mutation policy is created here.
