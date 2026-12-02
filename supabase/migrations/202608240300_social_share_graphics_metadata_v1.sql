create table if not exists public.social_page_metadata (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('competition','tournament','club','player','match','article','user','page')),
  entity_id text not null,
  canonical_path text not null unique,
  custom_title text,
  custom_description text,
  custom_image_url text,
  auto_card_enabled boolean not null default true,
  image_version integer not null default 1 check (image_version > 0),
  health_status text not null default 'unchecked' check (health_status in ('unchecked','healthy','warning','broken')),
  health_issues jsonb not null default '[]'::jsonb,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique(entity_type,entity_id)
);

create table if not exists public.social_share_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id text,
  canonical_path text not null,
  platform text not null default 'native',
  event_type text not null default 'share' check (event_type in ('share','copy','preview','referral_visit')),
  user_id uuid references auth.users(id) on delete set null,
  session_key text,
  referrer text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_social_page_metadata_health on public.social_page_metadata(health_status,last_checked_at);
create index if not exists idx_social_share_events_entity on public.social_share_events(entity_type,entity_id,created_at desc);
create index if not exists idx_social_share_events_path on public.social_share_events(canonical_path,created_at desc);

alter table public.social_page_metadata enable row level security;
alter table public.social_share_events enable row level security;

create policy social_metadata_admin_read on public.social_page_metadata for select to authenticated
using ((select private.current_user_is_admin()));
create policy social_metadata_admin_insert on public.social_page_metadata for insert to authenticated
with check ((select private.current_user_is_admin()) and updated_by = (select auth.uid()));
create policy social_metadata_admin_update on public.social_page_metadata for update to authenticated
using ((select private.current_user_is_admin()))
with check ((select private.current_user_is_admin()) and updated_by = (select auth.uid()));
create policy social_metadata_admin_delete on public.social_page_metadata for delete to authenticated
using ((select private.current_user_is_admin()));

create policy social_share_events_admin_read on public.social_share_events for select to authenticated
using ((select private.current_user_is_admin()));

grant select,insert,update,delete on public.social_page_metadata to authenticated;
grant select on public.social_share_events to authenticated;
revoke all on public.social_page_metadata, public.social_share_events from anon;
