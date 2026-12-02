create table if not exists public.youtube_media_sources (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('channel','playlist','video')),
  youtube_id text not null,
  title text not null,
  description text,
  thumbnail_url text,
  channel_name text,
  section text not null default 'newsroom' check (section in ('newsroom','media','both')),
  entity_type text,
  entity_id text,
  is_featured boolean not null default false,
  status text not null default 'published' check (status in ('draft','published','archived')),
  display_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_type, youtube_id)
);

create table if not exists public.growth_referral_codes (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  owner_email text,
  code text not null unique,
  owner_type text not null default 'organizer' check (owner_type in ('organizer','regional_representative','partner','affiliate')),
  commission_rate numeric(7,4) not null default 0 check (commission_rate between 0 and 100),
  attribution_days integer not null default 30 check (attribution_days between 1 and 365),
  status text not null default 'active' check (status in ('active','paused','archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.growth_attributions (
  id uuid primary key default gen_random_uuid(),
  visitor_id text,
  session_id text,
  referral_code text references public.growth_referral_codes(code) on delete set null,
  landing_path text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  converted_user_id uuid references auth.users(id) on delete set null,
  conversion_event text,
  conversion_value_minor bigint not null default 0,
  currency text not null default 'NGN',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists growth_attribution_visitor_ref_unique
  on public.growth_attributions(visitor_id, referral_code)
  where visitor_id is not null and referral_code is not null;
create index if not exists growth_attributions_campaign_idx on public.growth_attributions(utm_campaign, created_at desc);
create index if not exists growth_attributions_conversion_idx on public.growth_attributions(conversion_event, created_at desc);

create table if not exists public.growth_campaign_costs (
  id uuid primary key default gen_random_uuid(),
  campaign_name text not null,
  channel text not null,
  cost_minor bigint not null default 0 check (cost_minor >= 0),
  currency text not null default 'NGN',
  period_start date not null,
  period_end date not null,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create table if not exists public.growth_commission_ledger (
  id uuid primary key default gen_random_uuid(),
  referral_code_id uuid not null references public.growth_referral_codes(id) on delete restrict,
  attribution_id uuid references public.growth_attributions(id) on delete set null,
  transaction_reference text not null unique,
  transaction_type text not null,
  gross_amount_minor bigint not null check (gross_amount_minor >= 0),
  commission_rate numeric(7,4) not null check (commission_rate between 0 and 100),
  commission_amount_minor bigint not null check (commission_amount_minor >= 0),
  currency text not null default 'NGN',
  status text not null default 'pending' check (status in ('pending','approved','paid','reversed')),
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ad_placements (
  id uuid primary key default gen_random_uuid(),
  placement_key text not null unique,
  name text not null,
  page_group text not null,
  format text not null default 'auto',
  adsense_slot_id text,
  is_enabled boolean not null default false,
  minimum_plan text,
  config jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.blog_posts add column if not exists youtube_url text;
alter table public.blog_posts add column if not exists youtube_video_id text;

insert into public.ad_placements (placement_key,name,page_group,format)
values
  ('newsroom_inline','Newsroom article inline','newsroom','inline'),
  ('newsroom_sidebar','Newsroom sidebar','newsroom','rectangle'),
  ('match_public_footer','Public match footer','match','banner'),
  ('competition_public_inline','Competition public page','competition','inline'),
  ('player_public_footer','Player public footer','player','banner')
on conflict (placement_key) do nothing;

insert into public.site_settings (key,value)
select v.key,v.value from (values
  ('google_ads_conversion_id',''),
  ('google_ads_conversion_label_subscription',''),
  ('google_ads_conversion_label_registration',''),
  ('google_ads_remarketing_enabled','false'),
  ('youtube_channel_url',''),
  ('youtube_channel_name','SKOR Africa')
) as v(key,value)
where not exists (select 1 from public.site_settings s where s.key=v.key);

alter table public.youtube_media_sources enable row level security;
alter table public.growth_referral_codes enable row level security;
alter table public.growth_attributions enable row level security;
alter table public.growth_campaign_costs enable row level security;
alter table public.growth_commission_ledger enable row level security;
alter table public.ad_placements enable row level security;

create policy youtube_media_public_read on public.youtube_media_sources for select to anon, authenticated using (status='published');
create policy youtube_media_admin_read on public.youtube_media_sources for select to authenticated using ((select private.current_user_is_admin()));
create policy youtube_media_admin_write on public.youtube_media_sources for all to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy referral_codes_owner_read on public.growth_referral_codes for select to authenticated using (owner_user_id=(select auth.uid()) or (select private.current_user_is_admin()));
create policy referral_codes_admin_write on public.growth_referral_codes for all to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy growth_attributions_admin_read on public.growth_attributions for select to authenticated using ((select private.current_user_is_admin()));
create policy growth_campaign_costs_admin_all on public.growth_campaign_costs for all to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy growth_commissions_owner_read on public.growth_commission_ledger for select to authenticated using (
  (select private.current_user_is_admin()) or exists (
    select 1 from public.growth_referral_codes r where r.id=referral_code_id and r.owner_user_id=(select auth.uid())
  )
);
create policy growth_commissions_admin_write on public.growth_commission_ledger for all to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy ad_placements_public_read on public.ad_placements for select to anon, authenticated using (true);
create policy ad_placements_admin_write on public.ad_placements for all to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));

grant select on public.youtube_media_sources, public.ad_placements to anon, authenticated;
grant select on public.growth_referral_codes, public.growth_commission_ledger to authenticated;
grant select,insert,update,delete on public.youtube_media_sources, public.growth_referral_codes, public.growth_campaign_costs, public.ad_placements to authenticated;
grant select on public.growth_attributions to authenticated;
grant select,insert,update,delete on public.growth_commission_ledger to authenticated;
grant all on public.youtube_media_sources, public.growth_referral_codes, public.growth_attributions, public.growth_campaign_costs, public.growth_commission_ledger, public.ad_placements to service_role;
