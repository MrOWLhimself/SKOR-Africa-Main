-- Phase 5 consent-led scouting, recruitment, sponsorship and API extensions.

create table if not exists public.scout_profiles_v2 (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique,
  display_name text not null,
  scout_type text not null check (scout_type in ('club_scout','independent_scout','academy_recruiter','university_recruiter','agent','technical_director','sporting_director','coach','recruitment_analyst')),
  organization_id uuid references public.sport_organizations(id) on delete set null,
  verification_status text not null default 'unverified' check (verification_status in ('unverified','pending','verified','rejected','suspended')),
  public_verification_label text,
  verification_evidence jsonb not null default '{}'::jsonb,
  verified_by uuid,
  verified_at timestamptz,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scout_saved_searches (
  id uuid primary key default gen_random_uuid(),
  scout_profile_id uuid not null references public.scout_profiles_v2(id) on delete cascade,
  name text not null,
  filters jsonb not null default '{}'::jsonb,
  alerts_enabled boolean not null default false,
  last_evaluated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scout_board_items (
  id uuid primary key default gen_random_uuid(),
  scout_profile_id uuid not null references public.scout_profiles_v2(id) on delete cascade,
  sport_person_id uuid not null references public.sport_people(id) on delete restrict,
  stage text not null default 'watch' check (stage in ('watch','follow_up','contacted','trial','shortlist','signed','declined','archived')),
  source_context jsonb not null default '{}'::jsonb,
  private_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(scout_profile_id,sport_person_id)
);

create table if not exists public.athlete_contact_requests (
  id uuid primary key default gen_random_uuid(),
  scout_profile_id uuid not null references public.scout_profiles_v2(id) on delete restrict,
  sport_person_id uuid not null references public.sport_people(id) on delete restrict,
  organization_id uuid references public.sport_organizations(id) on delete set null,
  purpose text not null,
  message text not null,
  opportunity_type text,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired','withdrawn','blocked')),
  responded_by uuid,
  responded_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.athlete_representatives (
  id uuid primary key default gen_random_uuid(),
  sport_person_id uuid not null references public.sport_people(id) on delete cascade,
  representative_user_id uuid,
  representative_organization_id uuid references public.sport_organizations(id) on delete set null,
  representative_type text not null check (representative_type in ('parent_guardian','agent','manager','academy','club','institution_sports_office')),
  permissions text[] not null default '{}',
  consent_status text not null default 'pending' check (consent_status in ('pending','active','revoked','expired')),
  consented_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.recruitment_opportunities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.sport_organizations(id) on delete restrict,
  created_by_scout_id uuid references public.scout_profiles_v2(id) on delete set null,
  platform_sport_id uuid references public.platform_sports(id) on delete restrict,
  opportunity_type text not null check (opportunity_type in ('trial','scholarship','club_recruitment','academy_recruitment','university_recruitment','tournament_invitation','national_regional_selection')),
  title text not null,
  position_event text,
  location text,
  deadline timestamptz,
  requirements jsonb not null default '{}'::jsonb,
  description text not null,
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','suspended')),
  status text not null default 'draft' check (status in ('draft','published','closed','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recruitment_applications (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.recruitment_opportunities(id) on delete restrict,
  sport_person_id uuid not null references public.sport_people(id) on delete restrict,
  applicant_user_id uuid not null,
  status text not null default 'submitted' check (status in ('draft','submitted','reviewing','shortlisted','declined','withdrawn','accepted')),
  profile_snapshot jsonb not null default '{}'::jsonb,
  sporting_context jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(opportunity_id,sport_person_id)
);

create table if not exists public.athlete_commercial_consents (
  id uuid primary key default gen_random_uuid(),
  sport_person_id uuid not null references public.sport_people(id) on delete cascade,
  user_id uuid not null,
  consent_type text not null check (consent_type in ('scout_contact','sponsorship_interest','public_media','representative_access')),
  status text not null default 'active' check (status in ('active','revoked','expired')),
  scope jsonb not null default '{}'::jsonb,
  consented_at timestamptz not null default now(),
  revoked_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.commercial_sponsors (
  id uuid primary key default gen_random_uuid(),
  sport_organization_id uuid references public.sport_organizations(id) on delete set null,
  brand_name text not null,
  slug text not null unique,
  logo_media_asset_id text,
  website_url text,
  industry text,
  status text not null default 'active',
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commercial_campaigns (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.commercial_sponsors(id) on delete restrict,
  name text not null,
  campaign_type text not null default 'sponsorship',
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft','pending_approval','active','paused','completed','rejected','archived')),
  budget_minor bigint,
  currency text not null default 'NGN',
  targeting jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commercial_creatives (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.commercial_campaigns(id) on delete cascade,
  name text not null,
  creative_type text not null check (creative_type in ('image','video','html','text','logo_lockup')),
  media_asset_id text,
  destination_url text,
  alt_text text,
  status text not null default 'pending_approval',
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (destination_url is null or destination_url ~ '^https://')
);

create table if not exists public.commercial_placements (
  id uuid primary key default gen_random_uuid(),
  placement_key text not null unique,
  name text not null,
  owner_type text not null check (owner_type in ('platform','institution','sports_office','competition','club')),
  owner_id text not null,
  scope_type text not null,
  format text not null,
  availability_status text not null default 'available',
  qualification_rule_version text not null default 'v1',
  qualification_rules jsonb not null default '{"min_visible_ms":1000,"min_visible_ratio":0.5,"session_dedupe_minutes":30,"exclude_known_bots":true}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commercial_campaign_placements (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.commercial_campaigns(id) on delete cascade,
  placement_id uuid not null references public.commercial_placements(id) on delete restrict,
  creative_id uuid references public.commercial_creatives(id) on delete set null,
  sponsorship_level text,
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'booked',
  commercial_name text,
  created_at timestamptz not null default now(),
  unique(campaign_id,placement_id,starts_at)
);

create table if not exists public.commercial_ad_events (
  id uuid primary key default gen_random_uuid(),
  campaign_placement_id uuid not null references public.commercial_campaign_placements(id) on delete cascade,
  event_type text not null check (event_type in ('render','impression','qualified_impression','click')),
  event_key text not null unique,
  session_hash text,
  visitor_hash text,
  user_agent_class text,
  visibility_ms integer,
  visibility_ratio numeric,
  is_bot boolean not null default false,
  qualification_rule_version text,
  qualified boolean not null default false,
  rejection_reason text,
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists commercial_ad_events_reporting_idx on public.commercial_ad_events(campaign_placement_id,event_type,occurred_at desc);

alter table public.commercial_ledger_entries add column if not exists billing_account_id uuid references public.commercial_billing_accounts(id) on delete set null;
alter table public.commercial_ledger_entries add column if not exists idempotency_key text;
alter table public.commercial_ledger_entries add column if not exists amount_minor bigint;
alter table public.commercial_ledger_entries add column if not exists status text not null default 'posted';
create unique index if not exists commercial_ledger_idempotency_uidx on public.commercial_ledger_entries(idempotency_key) where idempotency_key is not null;

create table if not exists public.commercial_revenue_allocations (
  id uuid primary key default gen_random_uuid(),
  source_event_key text not null,
  beneficiary_billing_account_id uuid not null references public.commercial_billing_accounts(id) on delete restrict,
  rule_snapshot jsonb not null default '{}'::jsonb,
  gross_minor bigint not null,
  fee_minor bigint not null default 0,
  tax_minor bigint not null default 0,
  net_minor bigint not null,
  currency text not null,
  status text not null default 'pending',
  ledger_entry_id uuid references public.commercial_ledger_entries(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(source_event_key,beneficiary_billing_account_id)
);

alter table public.partner_data_feeds add column if not exists billing_account_id uuid references public.commercial_billing_accounts(id) on delete set null;
alter table public.partner_data_feeds add column if not exists burst_limit integer not null default 10;
alter table public.partner_data_feeds add column if not exists quota_per_month bigint;
alter table public.partner_data_feeds add column if not exists overage_policy text not null default 'deny';
alter table public.partner_api_keys add column if not exists last_used_at timestamptz;

create or replace function public.prevent_commercial_ledger_mutation()
returns trigger language plpgsql security invoker set search_path=public as $$
begin raise exception 'commercial ledger entries are immutable; post a compensating entry'; end; $$;
drop trigger if exists commercial_ledger_immutable on public.commercial_ledger_entries;
create trigger commercial_ledger_immutable before update or delete on public.commercial_ledger_entries for each row execute function public.prevent_commercial_ledger_mutation();

create or replace function public.current_sport_person_id()
returns uuid language sql stable security invoker set search_path=public as $$
 select id from public.sport_people where user_id=(select auth.uid())::text and status='active' limit 1;
$$;

create or replace function public.respond_to_athlete_contact_request(p_request_id uuid,p_response text)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 if p_response not in ('accepted','declined','blocked') then raise exception 'invalid response'; end if;
 update public.athlete_contact_requests set status=p_response,responded_by=(select auth.uid()),responded_at=now(),updated_at=now()
 where id=p_request_id and sport_person_id=public.current_sport_person_id() and status='pending';
 return found;
end $$;

revoke all on function public.respond_to_athlete_contact_request(uuid,text) from public;
grant execute on function public.respond_to_athlete_contact_request(uuid,text) to authenticated;

create or replace function public.protect_scout_verification_fields()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
 if new.verification_status is distinct from old.verification_status
    or new.verification_evidence is distinct from old.verification_evidence
    or new.verified_by is distinct from old.verified_by
    or new.verified_at is distinct from old.verified_at then
   if not exists(select 1 from public.app_users u where u.id=(select auth.uid())::text and u.role in ('super_admin','admin')) then
     raise exception 'scout verification fields require platform-admin authority';
   end if;
 end if;
 return new;
end $$;
drop trigger if exists protect_scout_verification_fields on public.scout_profiles_v2;
create trigger protect_scout_verification_fields before update on public.scout_profiles_v2 for each row execute function public.protect_scout_verification_fields();

-- Sensitive workflows are deny-by-default and owner scoped.
alter table public.scout_profiles_v2 enable row level security;
alter table public.scout_saved_searches enable row level security;
alter table public.scout_board_items enable row level security;
alter table public.athlete_contact_requests enable row level security;
alter table public.athlete_representatives enable row level security;
alter table public.recruitment_opportunities enable row level security;
alter table public.recruitment_applications enable row level security;
alter table public.athlete_commercial_consents enable row level security;
alter table public.commercial_sponsors enable row level security;
alter table public.commercial_campaigns enable row level security;
alter table public.commercial_creatives enable row level security;
alter table public.commercial_placements enable row level security;
alter table public.commercial_campaign_placements enable row level security;
alter table public.commercial_ad_events enable row level security;
alter table public.commercial_revenue_allocations enable row level security;

create policy scout_profile_self on public.scout_profiles_v2 for select to authenticated using (user_id=(select auth.uid()));
create policy scout_profile_self_insert on public.scout_profiles_v2 for insert to authenticated with check (user_id=(select auth.uid()) and verification_status='unverified');
create policy scout_profile_self_update on public.scout_profiles_v2 for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy scout_search_owner on public.scout_saved_searches for all to authenticated using (exists(select 1 from public.scout_profiles_v2 s where s.id=scout_profile_id and s.user_id=(select auth.uid()))) with check (exists(select 1 from public.scout_profiles_v2 s where s.id=scout_profile_id and s.user_id=(select auth.uid())));
create policy scout_board_owner on public.scout_board_items for all to authenticated using (exists(select 1 from public.scout_profiles_v2 s where s.id=scout_profile_id and s.user_id=(select auth.uid()))) with check (exists(select 1 from public.scout_profiles_v2 s where s.id=scout_profile_id and s.user_id=(select auth.uid())));
create policy contact_request_parties on public.athlete_contact_requests for select to authenticated using (sport_person_id=public.current_sport_person_id() or exists(select 1 from public.scout_profiles_v2 s where s.id=scout_profile_id and s.user_id=(select auth.uid())));
create policy contact_request_scout_insert on public.athlete_contact_requests for insert to authenticated with check (exists(select 1 from public.scout_profiles_v2 s where s.id=scout_profile_id and s.user_id=(select auth.uid()) and s.status='active'));
create policy opportunity_public_read on public.recruitment_opportunities for select to anon,authenticated using (status='published' and verification_status='verified');
create policy application_athlete_read on public.recruitment_applications for select to authenticated using (applicant_user_id=(select auth.uid()));
create policy application_athlete_insert on public.recruitment_applications for insert to authenticated with check (applicant_user_id=(select auth.uid()) and sport_person_id=public.current_sport_person_id());
create policy consent_athlete_owner on public.athlete_commercial_consents for all to authenticated using (user_id=(select auth.uid()) and sport_person_id=public.current_sport_person_id()) with check (user_id=(select auth.uid()) and sport_person_id=public.current_sport_person_id());
create policy sponsor_public_read on public.commercial_sponsors for select to anon,authenticated using (status='active');
create policy campaign_public_read on public.commercial_campaigns for select to anon,authenticated using (status='active' and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()));
create policy creative_public_read on public.commercial_creatives for select to anon,authenticated using (status='approved');
create policy placement_public_read on public.commercial_placements for select to anon,authenticated using (availability_status in ('available','booked'));
create policy campaign_placement_public_read on public.commercial_campaign_placements for select to anon,authenticated using (status='active' and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()));

grant select,insert,update on public.scout_profiles_v2,public.scout_saved_searches,public.scout_board_items,public.athlete_contact_requests,public.recruitment_applications,public.athlete_commercial_consents to authenticated;
grant select on public.recruitment_opportunities,public.commercial_sponsors,public.commercial_campaigns,public.commercial_creatives,public.commercial_placements,public.commercial_campaign_placements to anon,authenticated;

comment on table public.scout_profiles_v2 is 'Canonical-user linked professional scout identity; evidence is private under RLS.';
comment on table public.commercial_ad_events is 'Deduplicated raw and qualified ad events. No client-computed revenue.';
comment on table public.commercial_revenue_allocations is 'Ledger allocation readiness only. Automated payouts remain disabled.';
