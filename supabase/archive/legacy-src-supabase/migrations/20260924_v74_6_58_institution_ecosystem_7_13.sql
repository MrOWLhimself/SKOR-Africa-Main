-- V74.6.58 Institution ecosystem 7-13
-- Thin linkage layer only. Canonical match/statistics/newsroom/sponsor/social engines remain authoritative.
create table if not exists public.institution_social_account_links (
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.institution_profiles(id) on delete cascade,
 unit_id uuid references public.institution_units(id) on delete cascade, social_media_account_id uuid not null references public.social_media_accounts(id) on delete cascade,
 account_role text not null default 'official', is_public boolean not null default true, created_at timestamptz not null default now(),
 unique(institution_id,unit_id,social_media_account_id)
);
create table if not exists public.institution_sponsor_inventory_links (
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.institution_profiles(id) on delete cascade,
 unit_id uuid references public.institution_units(id) on delete cascade, sponsor_inventory_item_id uuid not null references public.sponsor_inventory_items(id) on delete cascade,
 academic_session_id uuid references public.academic_sessions(id) on delete set null, visibility text not null default 'public', created_at timestamptz not null default now(),
 unique(institution_id,unit_id,sponsor_inventory_item_id)
);
create table if not exists public.institution_report_snapshots (
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.institution_profiles(id) on delete cascade,
 academic_session_id uuid references public.academic_sessions(id) on delete set null, report_type text not null default 'annual_sports_report',
 title text not null, status text not null default 'draft', snapshot jsonb not null default '{}'::jsonb, published_at timestamptz, created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(institution_id,academic_session_id,report_type)
);
create index if not exists idx_inst_social_links on public.institution_social_account_links(institution_id,unit_id);
create index if not exists idx_inst_sponsor_links on public.institution_sponsor_inventory_links(institution_id,academic_session_id);
create index if not exists idx_inst_report_snapshots on public.institution_report_snapshots(institution_id,academic_session_id,status);
alter table public.institution_social_account_links enable row level security;
alter table public.institution_sponsor_inventory_links enable row level security;
alter table public.institution_report_snapshots enable row level security;
