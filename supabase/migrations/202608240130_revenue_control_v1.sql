create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  monthly_price_minor integer not null default 0,
  annual_price_minor integer not null default 0,
  currency text not null default 'NGN',
  features jsonb not null default '[]'::jsonb,
  limits jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.revenue_feature_config (
  id uuid primary key default gen_random_uuid(),
  feature_key text not null unique,
  name text not null,
  description text,
  revenue_product text not null check (revenue_product in ('competition_os','player_intelligence','transactions','sponsorship')),
  is_enabled boolean not null default true,
  requires_subscription boolean not null default true,
  allowed_plans jsonb not null default '["starter","pro","elite"]'::jsonb,
  price_minor integer not null default 0,
  currency text not null default 'NGN',
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organizer_email text not null,
  plan_code text not null,
  billing_cycle text not null check (billing_cycle in ('monthly','annual')),
  amount_minor integer not null,
  currency text not null default 'NGN',
  provider text not null default 'paystack',
  payment_reference text not null unique,
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  provider_response jsonb not null default '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.feature_usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feature_key text not null,
  entity_type text,
  entity_id text,
  plan_code text,
  allowed boolean not null,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists feature_usage_user_created_idx on public.feature_usage_events(user_id,created_at desc);
create index if not exists feature_usage_key_created_idx on public.feature_usage_events(feature_key,created_at desc);

alter table public.organizer_subscriptions add column if not exists user_email text;
alter table public.organizer_subscriptions add column if not exists plan_code text;
alter table public.organizer_subscriptions add column if not exists billing_cycle text default 'monthly';
alter table public.organizer_subscriptions add column if not exists starts_at timestamptz;
alter table public.organizer_subscriptions add column if not exists expires_at timestamptz;
alter table public.organizer_subscriptions add column if not exists amount_paid integer default 0;
alter table public.organizer_subscriptions add column if not exists currency text default 'NGN';
alter table public.organizer_subscriptions add column if not exists payment_reference text;
alter table public.organizer_subscriptions add column if not exists notes text;
alter table public.organizer_subscriptions add column if not exists organization_id text references public.organizations(id) on delete set null;

update public.organizer_subscriptions set
  user_email=coalesce(user_email,organizer_email),
  organizer_email=coalesce(organizer_email,user_email),
  plan_code=coalesce(plan_code,lower(plan)),
  starts_at=coalesce(starts_at,created_at),
  expires_at=coalesce(expires_at,current_period_end),
  status=lower(coalesce(status,'active'));

insert into public.subscription_plans(code,name,description,monthly_price_minor,annual_price_minor,currency,features,limits,display_order)
values
 ('starter','Starter','For small competitions moving fixtures, results and basic documents online.',1500000,15000000,'NGN','["score_sheet_download","player_card_generate","player_card_download"]','{"competitions":1,"admins":2,"players":250}',1),
 ('pro','Pro','For active leagues, academies and tournament operators using accreditation, printing and reports.',3500000,35000000,'NGN','["score_sheet_download","player_card_generate","player_card_download","accreditation_issue","accreditation_print","bulk_print","official_report_download","player_intelligence"]','{"competitions":5,"admins":8,"players":2000}',2),
 ('elite','Elite','For federations, multi-sport games and commercial competition operations.',7500000,75000000,'NGN','["*"]','{"competitions":-1,"admins":-1,"players":-1}',3)
on conflict(code) do nothing;

insert into public.revenue_feature_config(feature_key,name,description,revenue_product,is_enabled,requires_subscription,allowed_plans,price_minor,config)
values
 ('score_sheet_download','Score-sheet downloads','Open, download and print official match score sheets.','competition_os',true,true,'["starter","pro","elite"]',0,'{}'),
 ('accreditation_issue','Accreditation issuing','Issue competition credentials and accreditation records.','competition_os',true,true,'["pro","elite"]',0,'{}'),
 ('accreditation_print','Accreditation printing','Generate print-ready accreditation cards and badges.','competition_os',true,true,'["pro","elite"]',0,'{}'),
 ('player_card_generate','Player-card generation','Generate branded player identity cards.','player_intelligence',true,true,'["starter","pro","elite"]',0,'{}'),
 ('player_card_download','Player-card downloads','Download generated player cards for digital or print use.','player_intelligence',true,true,'["starter","pro","elite"]',0,'{}'),
 ('player_intelligence','Verified player intelligence','Player comparisons, verified data and scouting outputs.','player_intelligence',true,true,'["pro","elite"]',0,'{}'),
 ('bulk_print','Bulk printing','Print player cards, credentials, squad lists and operational documents in bulk.','competition_os',true,true,'["pro","elite"]',0,'{}'),
 ('official_report_download','Official report downloads','Generate branded competition, sponsor and performance reports.','sponsorship',true,true,'["pro","elite"]',0,'{}'),
 ('registration_transactions','Registration transaction fees','Platform fee on team and player registrations.','transactions',true,false,'[]',500,'{"fee_type":"percentage_basis_points","payer":"organizer"}'),
 ('ticketing_transactions','Ticketing transaction fees','Platform fee on competition tickets and access products.','transactions',true,false,'[]',500,'{"fee_type":"percentage_basis_points","payer":"buyer"}'),
 ('paid_media_transactions','Paid media transaction fees','Platform share on paid sports media and downloads.','transactions',true,false,'[]',1000,'{"fee_type":"percentage_basis_points","payer":"seller"}'),
 ('sponsorship_management','Sponsorship management fee','Platform share on sponsorship sold or managed through SKOR.','sponsorship',true,false,'[]',1000,'{"fee_type":"percentage_basis_points","payer":"organizer"}')
on conflict(feature_key) do nothing;

insert into public.platform_configs(key,value,description)
select * from (values
 ('revenue_system_enabled','false','Master switch for subscriptions, feature gates and revenue collection.'),
 ('subscription_checkout_enabled','false','Allow organizers to purchase subscriptions through Paystack.'),
 ('subscription_grace_days','3','Number of grace days after a subscription expires.')
) as seed(key,value,description)
where not exists(select 1 from public.platform_configs existing where existing.key=seed.key);

alter table public.subscription_plans enable row level security;
alter table public.revenue_feature_config enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.feature_usage_events enable row level security;

drop policy if exists subscription_plans_public_read on public.subscription_plans;
create policy subscription_plans_public_read on public.subscription_plans for select to anon,authenticated using(is_active=true);
drop policy if exists revenue_feature_public_read on public.revenue_feature_config;
create policy revenue_feature_public_read on public.revenue_feature_config for select to anon,authenticated using(true);
drop policy if exists subscription_payments_owner_read on public.subscription_payments;
create policy subscription_payments_owner_read on public.subscription_payments for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists feature_usage_owner_read on public.feature_usage_events;
create policy feature_usage_owner_read on public.feature_usage_events for select to authenticated using(user_id=(select auth.uid()));

grant select on public.subscription_plans,public.revenue_feature_config to anon,authenticated;
grant select on public.subscription_payments,public.feature_usage_events to authenticated;
