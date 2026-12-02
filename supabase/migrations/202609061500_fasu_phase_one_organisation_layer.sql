-- SKOR Africa V71.18.0 - FASU Phase One
-- Adds a reusable organisation -> competition property -> Games edition ownership layer.
-- This does not alter or delete existing GATIG/NUGA records.

create table if not exists public.sports_federation_organisations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  acronym text,
  organisation_type text not null default 'federation',
  continent text,
  country text,
  website text,
  status text not null default 'active',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sports_federation_properties (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.sports_federation_organisations(id) on delete cascade,
  slug text not null,
  name text not null,
  property_type text not null default 'games',
  status text not null default 'active',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(organisation_id,slug)
);

alter table public.multi_sport_games
  add column if not exists federation_organisation_id uuid references public.sports_federation_organisations(id) on delete set null,
  add column if not exists federation_property_id uuid references public.sports_federation_properties(id) on delete set null,
  add column if not exists edition_number integer,
  add column if not exists host_country text;

create index if not exists idx_multi_sport_games_federation on public.multi_sport_games(federation_organisation_id,federation_property_id);

alter table public.sports_federation_organisations enable row level security;
alter table public.sports_federation_properties enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='sports_federation_organisations' and policyname='Public read federation organisations') then
    create policy "Public read federation organisations" on public.sports_federation_organisations for select using (status='active');
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='sports_federation_properties' and policyname='Public read federation properties') then
    create policy "Public read federation properties" on public.sports_federation_properties for select using (status='active');
  end if;
end $$;

insert into public.sports_federation_organisations(slug,name,acronym,organisation_type,continent,status,metadata)
values ('fasu','Federation of Africa University Sports','FASU','continental_university_sports_federation','Africa','active',jsonb_build_object('phase','phase_one','platform','SKOR Africa'))
on conflict (slug) do update set name=excluded.name,acronym=excluded.acronym,updated_at=now();

insert into public.sports_federation_properties(organisation_id,slug,name,property_type,status,metadata)
select id,'fasu-games','FASU Games','multi_sport_games','active',jsonb_build_object('recurrence','biennial')
from public.sports_federation_organisations where slug='fasu'
on conflict (organisation_id,slug) do update set name=excluded.name,updated_at=now();
