create table if not exists public.analytics_ingest_limits(
 ip_hash text not null,
 hour_bucket timestamptz not null,
 request_count integer not null default 0,
 updated_at timestamptz not null default now(),
 primary key(ip_hash,hour_bucket)
);
alter table public.analytics_ingest_limits enable row level security;
revoke all on public.analytics_ingest_limits from anon,authenticated;
grant all on public.analytics_ingest_limits to service_role;

alter table public.page_views add column if not exists trust_level text not null default 'raw';
alter table public.page_views add column if not exists source_ip_hash text;
alter table public.analytics_events add column if not exists trust_level text not null default 'raw';
alter table public.analytics_events add column if not exists source_ip_hash text;
create index if not exists page_views_trust_created_idx on public.page_views(trust_level,created_at desc);
create index if not exists analytics_events_trust_created_idx on public.analytics_events(trust_level,created_at desc);
