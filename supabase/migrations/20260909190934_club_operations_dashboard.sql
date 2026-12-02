-- SKOR Africa v72.4.0: club operations dashboard foundation.

create table if not exists public.club_staff_members (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references public.clubs(id) on delete cascade,
  full_name text not null,
  role text not null,
  email text,
  phone text,
  photo_url text,
  public_visible boolean not null default true,
  status text not null default 'active' check (status in ('active','inactive')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.club_media_items (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references public.clubs(id) on delete cascade,
  title text not null,
  media_type text not null check (media_type in ('image','video','youtube')),
  url text not null,
  thumbnail_url text,
  caption text,
  public_visible boolean not null default true,
  status text not null default 'published' check (status in ('draft','published','archived')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.club_sponsor_inventory (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references public.clubs(id) on delete cascade,
  name text not null,
  placement text not null,
  description text,
  rate_minor bigint not null default 0 check (rate_minor >= 0),
  currency text not null default 'NGN',
  status text not null default 'available' check (status in ('available','reserved','active','completed','paused')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists club_staff_members_club_status_idx on public.club_staff_members(club_id,status);
create index if not exists club_media_items_club_status_idx on public.club_media_items(club_id,status,created_at desc);
create index if not exists club_sponsor_inventory_club_status_idx on public.club_sponsor_inventory(club_id,status);

alter table public.club_staff_members enable row level security;
alter table public.club_media_items enable row level security;
alter table public.club_sponsor_inventory enable row level security;

grant select,insert,update,delete on public.club_staff_members to authenticated;
grant select,insert,update,delete on public.club_media_items to authenticated;
grant select,insert,update,delete on public.club_sponsor_inventory to authenticated;
grant select on public.club_staff_members, public.club_media_items to anon;

drop policy if exists club_staff_public_read on public.club_staff_members;
create policy club_staff_public_read on public.club_staff_members for select to anon
using (public_visible and status='active');
drop policy if exists club_media_public_read on public.club_media_items;
create policy club_media_public_read on public.club_media_items for select to anon
using (public_visible and status='published');

drop policy if exists club_staff_manager_all on public.club_staff_members;
create policy club_staff_manager_all on public.club_staff_members for all to authenticated
using (
  exists (select 1 from public.clubs c where c.id=club_id and c.owner_user_id=(select auth.uid())::text)
  or exists (select 1 from public.club_roles r where r.club_id=club_id and r.user_id=(select auth.uid())::text and r.status='active')
)
with check (
  created_by=(select auth.uid()) and (
    exists (select 1 from public.clubs c where c.id=club_id and c.owner_user_id=(select auth.uid())::text)
    or exists (select 1 from public.club_roles r where r.club_id=club_id and r.user_id=(select auth.uid())::text and r.status='active')
  )
);

drop policy if exists club_media_manager_all on public.club_media_items;
create policy club_media_manager_all on public.club_media_items for all to authenticated
using (
  exists (select 1 from public.clubs c where c.id=club_id and c.owner_user_id=(select auth.uid())::text)
  or exists (select 1 from public.club_roles r where r.club_id=club_id and r.user_id=(select auth.uid())::text and r.status='active')
)
with check (
  created_by=(select auth.uid()) and (
    exists (select 1 from public.clubs c where c.id=club_id and c.owner_user_id=(select auth.uid())::text)
    or exists (select 1 from public.club_roles r where r.club_id=club_id and r.user_id=(select auth.uid())::text and r.status='active')
  )
);

drop policy if exists club_sponsor_manager_all on public.club_sponsor_inventory;
create policy club_sponsor_manager_all on public.club_sponsor_inventory for all to authenticated
using (
  exists (select 1 from public.clubs c where c.id=club_id and c.owner_user_id=(select auth.uid())::text)
  or exists (select 1 from public.club_roles r where r.club_id=club_id and r.user_id=(select auth.uid())::text and r.status='active')
)
with check (
  created_by=(select auth.uid()) and (
    exists (select 1 from public.clubs c where c.id=club_id and c.owner_user_id=(select auth.uid())::text)
    or exists (select 1 from public.club_roles r where r.club_id=club_id and r.user_id=(select auth.uid())::text and r.status='active')
  )
);
