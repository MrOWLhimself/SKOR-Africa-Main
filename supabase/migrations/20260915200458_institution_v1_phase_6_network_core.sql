-- SKOR Institution V1 Phase 6: network, ranking, recruitment and fan foundations.
-- Additive only. Canonical people, organisations, competitions and sports engines remain unchanged.

create extension if not exists pg_trgm with schema extensions;

create table public.network_ranking_methodologies (
  id uuid primary key default gen_random_uuid(),
  methodology_key text not null,
  version text not null,
  name text not null,
  entity_type text not null check (entity_type in ('institution','unit','team','athlete')),
  ranking_scope text not null,
  platform_sport_id uuid references public.platform_sports(id) on delete restrict,
  description text not null,
  factors jsonb not null default '[]'::jsonb,
  minimum_participation integer not null default 1 check (minimum_participation >= 0),
  verification_required boolean not null default true,
  coverage_rule jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','active','retired')),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(methodology_key,version)
);

create table public.network_ranking_runs (
  id uuid primary key default gen_random_uuid(),
  methodology_id uuid not null references public.network_ranking_methodologies(id) on delete restrict,
  period_key text not null,
  period_starts_on date,
  period_ends_on date,
  scope jsonb not null default '{}'::jsonb,
  inputs jsonb not null default '{}'::jsonb,
  coverage jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','running','completed','failed','superseded')),
  calculation_version integer not null default 1,
  source_revision text,
  error_code text,
  calculated_at timestamptz,
  created_at timestamptz not null default now(),
  unique(methodology_id,period_key,calculation_version)
);

create table public.network_ranking_entries (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.network_ranking_runs(id) on delete cascade,
  rank integer not null check (rank > 0),
  entity_type text not null check (entity_type in ('institution','unit','team','athlete')),
  entity_id text not null,
  score numeric not null,
  previous_rank integer,
  input_count integer not null default 0,
  verified_input_count integer not null default 0,
  coverage_ratio numeric not null default 0 check (coverage_ratio between 0 and 1),
  confidence_label text not null default 'limited' check (confidence_label in ('limited','developing','substantial','high')),
  factor_scores jsonb not null default '{}'::jsonb,
  provenance jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique(run_id,entity_type,entity_id),
  unique(run_id,rank)
);

create table public.network_leaderboard_definitions (
  id uuid primary key default gen_random_uuid(),
  leaderboard_key text not null unique,
  name text not null,
  entity_type text not null check (entity_type in ('institution','unit','team','athlete')),
  platform_sport_id uuid references public.platform_sports(id) on delete restrict,
  metric_key text not null,
  metric_label text not null,
  direction text not null default 'desc' check (direction in ('asc','desc')),
  minimum_participation integer not null default 1,
  verification_required boolean not null default true,
  allowed_scopes jsonb not null default '[]'::jsonb,
  coverage_note text not null,
  status text not null default 'active' check (status in ('draft','active','retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.network_search_aliases (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('institution','unit','athlete','club','team','competition','sport','news')),
  entity_id text not null,
  alias text not null,
  normalized_alias text generated always as (lower(regexp_replace(trim(alias),'\\s+',' ','g'))) stored,
  alias_type text not null default 'alternative' check (alias_type in ('abbreviation','alternative','historical','public_slug','common_name')),
  is_primary boolean not null default false,
  status text not null default 'active' check (status in ('active','archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(entity_type,entity_id,normalized_alias)
);

create table public.recruitment_organizations (
  id uuid primary key default gen_random_uuid(),
  sport_organization_id uuid not null unique references public.sport_organizations(id) on delete restrict,
  name text not null,
  status text not null default 'pending' check (status in ('pending','active','suspended','archived')),
  verification_status text not null default 'unverified' check (verification_status in ('unverified','pending','verified','rejected')),
  settings jsonb not null default '{}'::jsonb,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.recruitment_organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.recruitment_organizations(id) on delete cascade,
  scout_profile_id uuid not null references public.scout_profiles_v2(id) on delete cascade,
  role_key text not null check (role_key in ('owner','head_scout','scout','analyst')),
  permissions jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('invited','active','suspended','ended')),
  invited_by uuid references auth.users(id) on delete set null,
  joined_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(organization_id,scout_profile_id)
);

create table public.recruitment_shared_boards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.recruitment_organizations(id) on delete cascade,
  name text not null,
  platform_sport_id uuid references public.platform_sports(id) on delete restrict,
  visibility text not null default 'organization' check (visibility in ('organization','restricted')),
  status text not null default 'active' check (status in ('active','archived')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.recruitment_shared_board_items (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.recruitment_shared_boards(id) on delete cascade,
  sport_person_id uuid not null references public.sport_people(id) on delete restrict,
  stage text not null default 'watch' check (stage in ('watch','follow_up','contacted','trial','shortlist','signed','declined','archived')),
  private_notes text,
  source_context jsonb not null default '{}'::jsonb,
  added_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(board_id,sport_person_id)
);

create table public.athlete_opportunity_preferences (
  sport_person_id uuid primary key references public.sport_people(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  open_to_opportunities boolean not null default false,
  open_to_trials boolean not null default false,
  open_to_scholarships boolean not null default false,
  open_to_club_recruitment boolean not null default false,
  preferred_sports uuid[] not null default '{}',
  preferred_locations text[] not null default '{}',
  consent_version text not null,
  consented_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((open_to_opportunities or open_to_trials or open_to_scholarships or open_to_club_recruitment) = false or consented_at is not null)
);

create table public.news_distribution_contexts (
  id uuid primary key default gen_random_uuid(),
  blog_post_id text not null references public.blog_posts(id) on delete cascade,
  context_type text not null check (context_type in ('network','institution','unit','competition','sport','athlete','club')),
  context_id text not null,
  distribution_reason text,
  status text not null default 'active' check (status in ('active','archived')),
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(blog_post_id,context_type,context_id)
);

create table public.network_recalculation_jobs (
  id uuid primary key default gen_random_uuid(),
  source_type text not null,
  source_id text not null,
  source_revision text not null,
  pipeline_steps jsonb not null,
  current_step text,
  status text not null default 'queued' check (status in ('queued','running','completed','failed')),
  idempotency_key text not null unique,
  attempts integer not null default 0,
  error_code text,
  error_detail text,
  queued_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences
  add column if not exists network_categories jsonb not null default '{"live":true,"results":true,"athletes":true,"records":true,"competitions":true,"news":true,"opportunities":true,"scouting":true,"commercial":false,"system":true}'::jsonb,
  add column if not exists weekly_digest boolean not null default false,
  add column if not exists digest_day smallint not null default 1 check (digest_day between 0 and 6);

alter table public.entity_follows
  drop constraint if exists entity_follows_entity_type_check;

create index network_ranking_runs_lookup_idx on public.network_ranking_runs(methodology_id,period_key,status,calculated_at desc);
create index network_ranking_entries_entity_idx on public.network_ranking_entries(entity_type,entity_id,run_id);
create index network_search_aliases_trgm_idx on public.network_search_aliases using gin(normalized_alias extensions.gin_trgm_ops);
create index network_search_aliases_entity_idx on public.network_search_aliases(entity_type,entity_id) where status='active';
create index recruitment_members_user_lookup_idx on public.recruitment_organization_members(organization_id,scout_profile_id,status);
create index recruitment_board_items_person_idx on public.recruitment_shared_board_items(sport_person_id,updated_at desc);
create index news_distribution_context_idx on public.news_distribution_contexts(context_type,context_id,created_at desc) where status='active';
create index network_recalculation_status_idx on public.network_recalculation_jobs(status,queued_at);
create index entity_follows_network_idx on public.entity_follows(user_id,entity_type,entity_id);

insert into public.network_search_aliases(entity_type,entity_id,alias,alias_type,is_primary)
select 'institution',ip.id::text,ip.public_slug,'public_slug',true from public.institution_profiles ip where ip.public_slug is not null
on conflict do nothing;

insert into public.network_search_aliases(entity_type,entity_id,alias,alias_type,is_primary)
select 'institution',ip.id::text,coalesce(so.short_name,so.name),'abbreviation',false
from public.institution_profiles ip join public.sport_organizations so on so.id=ip.sport_organization_id
where coalesce(so.short_name,so.name) is not null on conflict do nothing;

insert into public.network_leaderboard_definitions(leaderboard_key,name,entity_type,platform_sport_id,metric_key,metric_label,minimum_participation,coverage_note)
select 'institution-football-goals','SKOR Institution Football Goal Leaders','athlete',id,'goals','Goals',1,'Includes verified SKOR-recorded Institution football matches only.'
from public.platform_sports where lower(slug)='football' on conflict do nothing;

insert into public.network_ranking_methodologies(methodology_key,version,name,entity_type,ranking_scope,platform_sport_id,description,factors,minimum_participation,verification_required,coverage_rule,status,published_at)
select 'institution-football','1.0','SKOR Institution Football Ranking','institution','skor_institution_network',id,
 'Composite ranking using only verified SKOR-recorded Institution football results. Activity volume is disclosed as coverage and is not treated as sporting superiority.',
 '[{"key":"verified_results","weight":0.60},{"key":"result_points_rate","weight":0.25},{"key":"recent_form","weight":0.15}]'::jsonb,
 3,true,'{"limited":{"max_matches":2},"developing":{"min_matches":3,"max_matches":7},"substantial":{"min_matches":8,"max_matches":19},"high":{"min_matches":20}}'::jsonb,'active',now()
from public.platform_sports where lower(slug)='football'
on conflict(methodology_key,version) do nothing;

alter table public.network_ranking_methodologies enable row level security;
alter table public.network_ranking_runs enable row level security;
alter table public.network_ranking_entries enable row level security;
alter table public.network_leaderboard_definitions enable row level security;
alter table public.network_search_aliases enable row level security;
alter table public.recruitment_organizations enable row level security;
alter table public.recruitment_organization_members enable row level security;
alter table public.recruitment_shared_boards enable row level security;
alter table public.recruitment_shared_board_items enable row level security;
alter table public.athlete_opportunity_preferences enable row level security;
alter table public.news_distribution_contexts enable row level security;
alter table public.network_recalculation_jobs enable row level security;

create or replace function private.is_recruitment_org_member(p_organization_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public,private as $$
  select (select auth.uid()) is not null and exists(
    select 1 from public.recruitment_organization_members m
    join public.scout_profiles_v2 s on s.id=m.scout_profile_id
    where m.organization_id=p_organization_id and m.status='active' and s.user_id=(select auth.uid())
  );
$$;
revoke all on function private.is_recruitment_org_member(uuid) from public;
grant execute on function private.is_recruitment_org_member(uuid) to authenticated;

create policy network_methodologies_public_read on public.network_ranking_methodologies for select to anon,authenticated using(status='active');
create policy network_runs_public_read on public.network_ranking_runs for select to anon,authenticated using(status='completed');
create policy network_entries_public_read on public.network_ranking_entries for select to anon,authenticated using(exists(select 1 from public.network_ranking_runs r where r.id=run_id and r.status='completed'));
create policy network_leaderboards_public_read on public.network_leaderboard_definitions for select to anon,authenticated using(status='active');
create policy network_aliases_public_read on public.network_search_aliases for select to anon,authenticated using(status='active');
create policy recruitment_org_member_read on public.recruitment_organizations for select to authenticated using(private.is_recruitment_org_member(id));
create policy recruitment_members_same_org_read on public.recruitment_organization_members for select to authenticated using(private.is_recruitment_org_member(organization_id));
create policy recruitment_boards_member_all on public.recruitment_shared_boards for all to authenticated using(private.is_recruitment_org_member(organization_id)) with check(private.is_recruitment_org_member(organization_id));
create policy recruitment_board_items_member_all on public.recruitment_shared_board_items for all to authenticated using(exists(select 1 from public.recruitment_shared_boards b where b.id=board_id and private.is_recruitment_org_member(b.organization_id))) with check(exists(select 1 from public.recruitment_shared_boards b where b.id=board_id and private.is_recruitment_org_member(b.organization_id)));
create policy athlete_opportunity_preferences_self on public.athlete_opportunity_preferences for all to authenticated using(user_id=(select auth.uid()) and sport_person_id=public.current_sport_person_id()) with check(user_id=(select auth.uid()) and sport_person_id=public.current_sport_person_id());
create policy news_distribution_public_read on public.news_distribution_contexts for select to anon,authenticated using(status='active' and exists(select 1 from public.blog_posts b where b.id=blog_post_id and b.status='published'));

grant select on public.network_ranking_methodologies,public.network_ranking_runs,public.network_ranking_entries,public.network_leaderboard_definitions,public.network_search_aliases,public.news_distribution_contexts to anon,authenticated;
grant select,insert,update,delete on public.recruitment_shared_boards,public.recruitment_shared_board_items to authenticated;
grant select on public.recruitment_organizations,public.recruitment_organization_members to authenticated;
grant select,insert,update,delete on public.athlete_opportunity_preferences to authenticated;

comment on table public.network_ranking_methodologies is 'Transparent, versioned ranking definitions. Rankings remain distinct from metric leaderboards.';
comment on table public.network_ranking_entries is 'Immutable results per completed versioned ranking run, including coverage and provenance.';
comment on table public.recruitment_shared_board_items is 'Private organisation recruitment workflow. RLS prevents public or cross-organisation access.';
