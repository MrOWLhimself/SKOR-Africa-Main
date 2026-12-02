-- Phase 5 amendment: premium root-level Institution public URLs.
-- Internal slugs and private operational routes remain unchanged.

alter table public.institution_profiles
  add column if not exists public_slug text,
  add column if not exists public_slug_updated_at timestamptz;

create unique index if not exists institution_profiles_public_slug_uidx
  on public.institution_profiles(lower(public_slug)) where public_slug is not null;

create table if not exists public.platform_reserved_root_slugs (
  slug text primary key,
  reason text not null default 'SKOR platform route',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.platform_reserved_root_slugs(slug) values
('login'),('signup'),('register'),('admin'),('athlete'),('athletes'),('players'),('clubs'),('club'),
('competitions'),('competition'),('tournaments'),('tournament'),('matches'),('match'),('news'),('newsroom'),
('search'),('settings'),('account'),('api'),('about'),('pricing'),('scout'),('scouts'),('institutions'),
('institution'),('sports'),('media'),('records'),('rankings'),('compare'),('help'),('contact'),('privacy'),
('terms'),('wallet'),('dashboard'),('discover'),('referees'),('coaches'),('fans'),('predict'),('gatig'),
('nuga28'),('eko2026'),('npfl'),('slplu'),('products')
on conflict(slug) do update set active=true;

create table if not exists public.institution_public_slug_redirects (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  old_path text not null unique,
  target_path text not null,
  redirect_status smallint not null default 308 check (redirect_status in (301,308)),
  active boolean not null default true,
  reason text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.institution_custom_domain_mappings (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  hostname text not null unique,
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_token_hash text,
  verified_at timestamptz,
  status text not null default 'inactive' check (status in ('inactive','active','suspended','archived')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.validate_institution_public_slug()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare normalized text;
begin
 if new.public_slug is null then return new; end if;
 normalized:=lower(trim(new.public_slug));
 if normalized !~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' then
   raise exception 'Public Institution slug must be 3-40 lowercase letters, numbers or hyphens';
 end if;
 if exists(select 1 from public.platform_reserved_root_slugs r where r.slug=normalized and r.active) then
   raise exception 'Public Institution slug is reserved by SKOR Africa';
 end if;
 if tg_op='UPDATE' and normalized is distinct from old.public_slug then
   if not exists(select 1 from public.app_users u where u.id=(select auth.uid())::text and u.role in('super_admin','admin'))
      and (select auth.uid()) is not null then
     raise exception 'Public Institution slug changes require SKOR platform authority';
   end if;
   if old.public_slug is not null then
     insert into public.institution_public_slug_redirects(institution_id,old_path,target_path,reason,created_by)
     values(new.id,'/'||old.public_slug,'/'||normalized,'Institution public slug changed',(select auth.uid()))
     on conflict(old_path) do update set target_path=excluded.target_path,active=true,reason=excluded.reason;
   end if;
 end if;
 new.public_slug:=normalized;
 new.public_slug_updated_at:=now();
 return new;
end $$;

drop trigger if exists validate_institution_public_slug on public.institution_profiles;
create trigger validate_institution_public_slug before insert or update of public_slug on public.institution_profiles
for each row execute function public.validate_institution_public_slug();

update public.institution_profiles set public_slug='oou'
where slug='olabisi-onabanjo-university' and public_slug is distinct from 'oou';

insert into public.institution_public_slug_redirects(institution_id,old_path,target_path,redirect_status,reason)
select id,'/institutions/olabisi-onabanjo-university','/oou',308,'Phase 5 premium Institution URL migration'
from public.institution_profiles where slug='olabisi-onabanjo-university'
on conflict(old_path) do update set target_path=excluded.target_path,redirect_status=excluded.redirect_status,active=true;

create or replace function public.resolve_public_institution_slug(p_slug text)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('id',ip.id,'internal_slug',ip.slug,'public_slug',ip.public_slug,'canonical_path','/'||ip.public_slug,'sport_organization_id',ip.sport_organization_id)
 from public.institution_profiles ip
 where ip.status='active' and (lower(ip.public_slug)=lower(p_slug) or lower(ip.slug)=lower(p_slug))
 limit 1;
$$;

revoke all on function public.resolve_public_institution_slug(text) from public;
grant execute on function public.resolve_public_institution_slug(text) to anon,authenticated;

alter table public.platform_reserved_root_slugs enable row level security;
alter table public.institution_public_slug_redirects enable row level security;
alter table public.institution_custom_domain_mappings enable row level security;

create policy reserved_slugs_public_read on public.platform_reserved_root_slugs for select to anon,authenticated using(active);
create policy institution_slug_redirect_public_read on public.institution_public_slug_redirects for select to anon,authenticated using(active);
create policy institution_domain_admin_read on public.institution_custom_domain_mappings for select to authenticated
using (app_private.is_platform_commercial_admin() or public.has_institution_permission(institution_id,'institution.manage'));

grant select on public.platform_reserved_root_slugs,public.institution_public_slug_redirects to anon,authenticated;
grant select on public.institution_custom_domain_mappings to authenticated;

comment on column public.institution_profiles.public_slug is 'Globally unique governed root-level public URL slug. Internal slug remains stable.';
comment on table public.institution_custom_domain_mappings is 'Readiness only. Full custom-domain provisioning is not activated in Phase 5.';

