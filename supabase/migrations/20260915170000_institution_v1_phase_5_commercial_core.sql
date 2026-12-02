-- SKOR Institution V1 Phase 5: shared commercial products, billing and entitlements.
-- Additive bridge over existing Club Pro, Paystack and commercial ledger infrastructure.

create extension if not exists pgcrypto;

create table if not exists public.commercial_products (
  id uuid primary key default gen_random_uuid(),
  product_key text not null unique,
  name text not null,
  entity_type text not null check (entity_type in ('institution','sports_office','competition','club','athlete','scout','api')),
  description text,
  status text not null default 'active' check (status in ('draft','active','inactive','archived')),
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commercial_features (
  id uuid primary key default gen_random_uuid(),
  feature_key text not null unique,
  name text not null,
  description text,
  value_type text not null default 'boolean' check (value_type in ('boolean','integer','decimal','text','json')),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commercial_plans (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.commercial_products(id) on delete restrict,
  plan_key text not null unique,
  name text not null,
  tier text not null check (tier in ('free','pro','enterprise','custom')),
  description text,
  status text not null default 'active',
  limits jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commercial_plan_features (
  plan_id uuid not null references public.commercial_plans(id) on delete cascade,
  feature_id uuid not null references public.commercial_features(id) on delete cascade,
  entitlement_value jsonb not null default 'true'::jsonb,
  created_at timestamptz not null default now(),
  primary key (plan_id, feature_id)
);

create table if not exists public.commercial_prices (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.commercial_plans(id) on delete restrict,
  currency text not null check (currency in ('NGN','USD','GHS','KES','ZAR')),
  billing_interval text not null check (billing_interval in ('monthly','quarterly','annual','custom','one_time')),
  amount_minor bigint not null check (amount_minor >= 0),
  introductory_amount_minor bigint check (introductory_amount_minor >= 0),
  effective_from timestamptz not null default now(),
  effective_until timestamptz,
  is_active boolean not null default false,
  provider_price_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (effective_until is null or effective_until > effective_from)
);

create table if not exists public.commercial_billing_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_type text not null check (owner_type in ('person','institution','sports_office','club','competition','scout_organization','api_consumer','platform')),
  owner_id text not null,
  display_name text not null,
  billing_email text,
  country_code text not null default 'NG',
  default_currency text not null default 'NGN',
  status text not null default 'active' check (status in ('active','suspended','archived')),
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_type, owner_id)
);

create table if not exists public.commercial_billing_account_members (
  billing_account_id uuid not null references public.commercial_billing_accounts(id) on delete cascade,
  user_id uuid not null,
  role_key text not null default 'viewer',
  permissions text[] not null default '{}',
  status text not null default 'active',
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (billing_account_id, user_id)
);

create table if not exists public.commercial_subscriptions (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references public.commercial_billing_accounts(id) on delete restrict,
  plan_id uuid not null references public.commercial_plans(id) on delete restrict,
  price_id uuid references public.commercial_prices(id) on delete restrict,
  access_type text not null default 'paid' check (access_type in ('paid','trial','complimentary','sponsored','partner_pilot','custom_contract')),
  status text not null default 'active' check (status in ('active','trialing','past_due','grace_period','cancelled','expired','suspended')),
  provider text,
  provider_customer_id text,
  provider_subscription_id text,
  starts_at timestamptz not null default now(),
  current_period_start timestamptz,
  current_period_end timestamptz,
  expires_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists commercial_subscription_provider_uidx
  on public.commercial_subscriptions(provider, provider_subscription_id)
  where provider_subscription_id is not null;

create table if not exists public.commercial_entitlement_grants (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references public.commercial_billing_accounts(id) on delete restrict,
  feature_id uuid not null references public.commercial_features(id) on delete restrict,
  source_type text not null check (source_type in ('manual','pilot','partner','sponsored','migration','support')),
  entitlement_value jsonb not null default 'true'::jsonb,
  reason text not null,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active','revoked','expired')),
  granted_by uuid,
  revoked_by uuid,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at is null or expires_at > starts_at)
);

create table if not exists public.commercial_transactions (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references public.commercial_billing_accounts(id) on delete restrict,
  subscription_id uuid references public.commercial_subscriptions(id) on delete restrict,
  price_id uuid references public.commercial_prices(id) on delete restrict,
  transaction_type text not null default 'charge' check (transaction_type in ('charge','refund','credit','adjustment')),
  provider text,
  provider_reference text,
  idempotency_key text not null unique,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null,
  status text not null default 'pending' check (status in ('pending','processing','verified','failed','refunded','partially_refunded','cancelled','disputed')),
  provider_response jsonb not null default '{}'::jsonb,
  failure_reason text,
  verified_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists commercial_transaction_provider_ref_uidx
  on public.commercial_transactions(provider, provider_reference)
  where provider_reference is not null;

create table if not exists public.commercial_invoices (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid not null references public.commercial_billing_accounts(id) on delete restrict,
  subscription_id uuid references public.commercial_subscriptions(id) on delete restrict,
  invoice_number text not null unique,
  status text not null default 'draft' check (status in ('draft','issued','paid','void','refunded')),
  currency text not null,
  subtotal_minor bigint not null default 0,
  tax_minor bigint not null default 0,
  total_minor bigint not null default 0,
  provider_reference text,
  issued_at timestamptz,
  paid_at timestamptz,
  line_items jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.commercial_usage_events (
  id uuid primary key default gen_random_uuid(),
  billing_account_id uuid references public.commercial_billing_accounts(id) on delete set null,
  event_key text not null,
  entity_type text,
  entity_id text,
  quantity numeric not null default 1,
  session_hash text,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index if not exists commercial_usage_account_event_idx on public.commercial_usage_events(billing_account_id,event_key,occurred_at desc);
create index if not exists commercial_subscriptions_account_idx on public.commercial_subscriptions(billing_account_id,status,expires_at);
create index if not exists commercial_grants_account_idx on public.commercial_entitlement_grants(billing_account_id,status,expires_at);

-- Additive compatibility bridges. Existing Club Pro customers keep their original records.
alter table public.club_entitlements add column if not exists billing_account_id uuid references public.commercial_billing_accounts(id) on delete set null;
alter table public.club_subscription_payments add column if not exists commercial_transaction_id uuid references public.commercial_transactions(id) on delete set null;
alter table public.subscription_payments add column if not exists commercial_transaction_id uuid references public.commercial_transactions(id) on delete set null;
alter table public.payment_webhook_events add column if not exists signature_verified boolean not null default false;
alter table public.payment_webhook_events add column if not exists processing_error text;

create schema if not exists app_private;
revoke all on schema app_private from public,anon,authenticated;

create or replace function app_private.current_user_can_manage_billing_account(p_account_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists (
    select 1 from public.commercial_billing_account_members m
    where m.billing_account_id=p_account_id and m.user_id=(select auth.uid())
      and m.status='active' and ('commercial.manage_billing'=any(m.permissions) or m.role_key in ('owner','billing_admin'))
  ) or exists (
    select 1 from public.app_users u where u.id=(select auth.uid())::text
      and u.role in ('super_admin','admin')
  );
$$;

create or replace function public.has_commercial_entitlement(p_owner_type text,p_owner_id text,p_feature_key text)
returns boolean language sql stable security invoker set search_path=public as $$
  with account as (
    select id from public.commercial_billing_accounts
    where owner_type=p_owner_type and owner_id=p_owner_id and status='active'
  ), direct_grant as (
    select 1 from public.commercial_entitlement_grants g
    join public.commercial_features f on f.id=g.feature_id
    where g.billing_account_id in (select id from account)
      and f.feature_key=p_feature_key and g.status='active'
      and g.starts_at<=now() and (g.expires_at is null or g.expires_at>now())
      and coalesce((g.entitlement_value #>> '{}')::boolean,true)
  ), subscribed as (
    select 1 from public.commercial_subscriptions s
    join public.commercial_plan_features pf on pf.plan_id=s.plan_id
    join public.commercial_features f on f.id=pf.feature_id
    where s.billing_account_id in (select id from account)
      and f.feature_key=p_feature_key and s.status in ('active','trialing','grace_period')
      and s.starts_at<=now() and (s.expires_at is null or s.expires_at>now())
      and (s.current_period_end is null or s.current_period_end>now())
      and coalesce((pf.entitlement_value #>> '{}')::boolean,true)
  ), legacy_club as (
    select 1 from public.club_entitlements ce
    where p_owner_type='club' and ce.club_id=p_owner_id and ce.status='active'
      and ce.starts_at<=now() and (ce.ends_at is null or ce.ends_at>now())
      and (ce.features ? p_feature_key or ce.plan_key in ('pro','plus','club_pro'))
  )
  select exists(select 1 from direct_grant) or exists(select 1 from subscribed) or exists(select 1 from legacy_club);
$$;

revoke all on function app_private.current_user_can_manage_billing_account(uuid) from public,anon;
grant usage on schema app_private to authenticated;
grant execute on function app_private.current_user_can_manage_billing_account(uuid) to authenticated;
grant execute on function public.has_commercial_entitlement(text,text,text) to anon, authenticated;

alter table public.commercial_products enable row level security;
alter table public.commercial_features enable row level security;
alter table public.commercial_plans enable row level security;
alter table public.commercial_plan_features enable row level security;
alter table public.commercial_prices enable row level security;
alter table public.commercial_billing_accounts enable row level security;
alter table public.commercial_billing_account_members enable row level security;
alter table public.commercial_subscriptions enable row level security;
alter table public.commercial_entitlement_grants enable row level security;
alter table public.commercial_transactions enable row level security;
alter table public.commercial_invoices enable row level security;
alter table public.commercial_usage_events enable row level security;

create policy commercial_catalog_read_products on public.commercial_products for select to anon,authenticated using (status='active');
create policy commercial_catalog_read_features on public.commercial_features for select to anon,authenticated using (status='active');
create policy commercial_catalog_read_plans on public.commercial_plans for select to anon,authenticated using (status='active');
create policy commercial_catalog_read_plan_features on public.commercial_plan_features for select to anon,authenticated using (true);
create policy commercial_catalog_read_prices on public.commercial_prices for select to anon,authenticated using (is_active and effective_from<=now() and (effective_until is null or effective_until>now()));
create policy billing_account_member_read on public.commercial_billing_accounts for select to authenticated using (app_private.current_user_can_manage_billing_account(id));
create policy billing_member_read on public.commercial_billing_account_members for select to authenticated using (user_id=(select auth.uid()) or app_private.current_user_can_manage_billing_account(billing_account_id));
create policy subscription_account_read on public.commercial_subscriptions for select to authenticated using (app_private.current_user_can_manage_billing_account(billing_account_id));
create policy grant_account_read on public.commercial_entitlement_grants for select to authenticated using (app_private.current_user_can_manage_billing_account(billing_account_id));
create policy transaction_account_read on public.commercial_transactions for select to authenticated using (app_private.current_user_can_manage_billing_account(billing_account_id));
create policy invoice_account_read on public.commercial_invoices for select to authenticated using (app_private.current_user_can_manage_billing_account(billing_account_id));
create policy usage_account_read on public.commercial_usage_events for select to authenticated using (billing_account_id is not null and app_private.current_user_can_manage_billing_account(billing_account_id));

grant select on public.commercial_products,public.commercial_features,public.commercial_plans,public.commercial_plan_features,public.commercial_prices to anon,authenticated;
grant select on public.commercial_billing_accounts,public.commercial_billing_account_members,public.commercial_subscriptions,public.commercial_entitlement_grants,public.commercial_transactions,public.commercial_invoices,public.commercial_usage_events to authenticated;

insert into public.commercial_products(product_key,name,entity_type,description) values
('institution','SKOR Institution','institution','Persistent institutional sports identity and operations'),
('sports_office','SKOR Sports Office','sports_office','Capability-driven office operations'),
('competition','SKOR Competition','competition','Normal SKOR competition commercial capabilities'),
('club','SKOR Club','club','Backward-compatible SKOR Club products'),
('athlete','SKOR Athlete','athlete','Canonical athlete profile products'),
('scout','SKOR Scout','scout','Consent-led scouting and recruitment'),
('data_api','SKOR Data/API','api','Controlled approved data services')
on conflict(product_key) do update set name=excluded.name,description=excluded.description;

insert into public.commercial_features(feature_key,name) values
('institution.advanced_analytics','Institution Advanced Analytics'),('institution.custom_branding','Institution Custom Branding'),
('institution.advanced_reports','Institution Advanced Reports'),('office.bulk_operations','Sports Office Bulk Operations'),
('office.commercial_analytics','Sports Office Commercial Analytics'),('competition.advanced_reports','Competition Advanced Reports'),
('competition.custom_branding','Competition Custom Branding'),('competition.sponsor_placement','Competition Sponsor Placement'),
('club.pro','Club Pro Compatibility'),('athlete.advanced_profile','Athlete Advanced Profile'),
('athlete.sports_cv','Athlete Sports CV'),('athlete.performance_trends','Athlete Performance Trends'),
('scout.advanced_search','Scout Advanced Search'),('scout.shortlists','Scout Private Shortlists'),
('scout.saved_searches','Scout Saved Searches'),('scout.private_notes','Scout Private Notes'),
('scout.contact_requests','Consent-based Contact Requests'),('scout.data_export','Scout Authorised Data Export'),
('api.approved_endpoints','Approved API Endpoints')
on conflict(feature_key) do update set name=excluded.name;

insert into public.commercial_plans(product_id,plan_key,name,tier,description)
select p.id, v.plan_key,v.name,v.tier,v.description from public.commercial_products p
join (values
('institution','institution.free','Institution Free','free','Core public institutional sporting history'),
('institution','institution.pro','Institution Pro','pro','Advanced institutional capabilities'),
('sports_office','sports_office.free','Sports Office Free','free','Core office operations'),
('sports_office','sports_office.pro','Sports Office Pro','pro','Scaled office operations and analytics'),
('competition','competition.free','Competition Free','free','Core results and match operations'),
('competition','competition.pro','Competition Pro','pro','Advanced competition capabilities'),
('club','club.free','Club Free','free','Core Club capabilities'),
('club','club.pro','Club Pro','pro','Existing Club Pro compatibility'),
('athlete','athlete.free','Athlete Free','free','Canonical public athlete history'),
('athlete','athlete.pro','Athlete Pro','pro','Professional presentation and analytics'),
('scout','scout.free','Scout Free','free','Public athlete discovery'),
('scout','scout.pro','Scout Pro','pro','Professional scouting workflow'),
('data_api','data_api.pro','SKOR Data/API','pro','Controlled entitled API access')
) v(product_key,plan_key,name,tier,description) on v.product_key=p.product_key
on conflict(plan_key) do update set name=excluded.name,description=excluded.description;

insert into public.commercial_plan_features(plan_id,feature_id)
select p.id,f.id from public.commercial_plans p join public.commercial_features f on
 (p.plan_key='institution.pro' and f.feature_key like 'institution.%') or
 (p.plan_key='sports_office.pro' and f.feature_key like 'office.%') or
 (p.plan_key='competition.pro' and f.feature_key like 'competition.%') or
 (p.plan_key='club.pro' and f.feature_key='club.pro') or
 (p.plan_key='athlete.pro' and f.feature_key like 'athlete.%') or
 (p.plan_key='scout.pro' and f.feature_key like 'scout.%') or
 (p.plan_key='data_api.pro' and f.feature_key like 'api.%')
on conflict do nothing;

-- Prices intentionally remain unconfigured until commercially approved.
comment on table public.commercial_prices is 'Server-owned versioned pricing. Phase 5 does not invent or activate prices.';

-- Explicit OOU pilot, no fake payment and no invented expiry.
insert into public.commercial_billing_accounts(owner_type,owner_id,display_name,default_currency,metadata)
select 'institution',ip.id::text,so.name,'NGN',jsonb_build_object('phase','institution_v1_phase_5')
from public.institution_profiles ip join public.sport_organizations so on so.id=ip.sport_organization_id
where ip.slug in ('oou','olabisi-onabanjo-university')
on conflict(owner_type,owner_id) do update set display_name=excluded.display_name;

insert into public.commercial_subscriptions(billing_account_id,plan_id,access_type,status,starts_at,metadata)
select ba.id,p.id,'partner_pilot','active',now(),jsonb_build_object('reason','SKOR Institution Production Pilot','expiry','NOT CONFIGURED','cost','NGN 0 during approved pilot')
from public.commercial_billing_accounts ba join public.commercial_plans p on p.plan_key='institution.pro'
where ba.owner_type='institution' and exists(select 1 from public.institution_profiles ip where ip.id::text=ba.owner_id and ip.slug in ('oou','olabisi-onabanjo-university'))
and not exists(select 1 from public.commercial_subscriptions s where s.billing_account_id=ba.id and s.plan_id=p.id and s.access_type='partner_pilot' and s.status='active');
