alter table public.commercial_placements
  add column if not exists inventory_class text not null default 'organizer_allowed',
  add column if not exists base_price_minor bigint,
  add column if not exists currency text not null default 'NGN',
  add column if not exists max_active_campaigns integer not null default 4,
  add column if not exists rotation_mode text not null default 'weighted',
  add column if not exists platform_priority_boost integer not null default 100;
alter table public.commercial_campaigns
  add column if not exists frequency_cap_per_session integer not null default 3,
  add column if not exists frequency_cap_minutes integer not null default 30,
  add column if not exists delivery_weight integer not null default 100,
  add column if not exists inventory_source text not null default 'organizer';
alter table public.commercial_campaign_placements
  add column if not exists delivery_priority integer not null default 0,
  add column if not exists delivery_weight integer not null default 100,
  add column if not exists booked_price_minor bigint;
update public.commercial_placements set inventory_class='platform_only' where scope_type='platform' or surface in ('home','discover','newsroom');
update public.commercial_placements set inventory_class='organizer_allowed' where scope_type<>'platform' and surface not in ('home','discover','newsroom');
update public.commercial_placements set base_price_minor=case when min_sponsorship_tier='title_sponsor' then 25000000 when min_sponsorship_tier='official_sponsor' then 10000000 when min_sponsorship_tier='official_partner' then 5000000 else 2500000 end,max_active_campaigns=case when min_sponsorship_tier='title_sponsor' then 1 else 4 end,rotation_mode=case when min_sponsorship_tier='title_sponsor' then 'exclusive' else 'weighted' end where base_price_minor is null;
