-- OOU campus sports hubs and annual SUG Games destination.
-- Additive only. Canonical identities, competitions and sports engines remain unchanged.

alter table public.institution_units drop constraint if exists institution_units_unit_type_check;
alter table public.institution_units add constraint institution_units_unit_type_check
  check (unit_type in ('sug','college','faculty','department'));

alter table public.institution_offices drop constraint if exists institution_offices_scope_type_check;
alter table public.institution_offices add constraint institution_offices_scope_type_check
  check (scope_type in ('institution','sug','college','faculty','department'));

create or replace function private.validate_institution_unit_parent()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare p public.institution_units;
begin
  if new.unit_type in ('sug','college') and new.parent_unit_id is not null then
    raise exception '% units cannot have a parent',new.unit_type;
  end if;
  if new.unit_type='faculty' and new.parent_unit_id is not null then
    select * into p from public.institution_units where id=new.parent_unit_id;
    if p.id is null or p.unit_type<>'college' or p.institution_id<>new.institution_id then
      raise exception 'Faculty parent must be a College in the same Institution';
    end if;
  end if;
  if new.unit_type='department' then
    if new.parent_unit_id is null then raise exception 'Department must belong to a Faculty'; end if;
    select * into p from public.institution_units where id=new.parent_unit_id;
    if p.id is null or p.unit_type<>'faculty' or p.institution_id<>new.institution_id then
      raise exception 'Department parent must be a Faculty in the same Institution';
    end if;
  end if;
  return new;
end $$;

create table public.institution_unit_public_profiles (
  unit_id uuid primary key references public.institution_units(id) on delete cascade,
  tagline text,
  description text,
  hero_media_asset_id text references public.media_assets(id) on delete set null,
  accent_color text,
  seo_title text,
  seo_description text,
  published boolean not null default true,
  settings jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.institution_unit_media_embeds (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  unit_id uuid references public.institution_units(id) on delete cascade,
  media_asset_id text references public.media_assets(id) on delete set null,
  provider text not null check(provider in ('skor_media','youtube','tiktok','instagram')),
  source_url text,
  title text not null,
  caption text,
  thumbnail_url text,
  featured boolean not null default false,
  status text not null default 'draft' check(status in ('draft','published','archived')),
  display_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (provider='skor_media' and media_asset_id is not null) or
    (provider='youtube' and source_url ~* '^https://(www\.)?(youtube\.com|youtu\.be)/') or
    (provider='tiktok' and source_url ~* '^https://(www\.)?tiktok\.com/') or
    (provider='instagram' and source_url ~* '^https://(www\.)?instagram\.com/')
  )
);

create table public.institution_follower_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  faculty_unit_id uuid references public.institution_units(id) on delete set null,
  department_unit_id uuid references public.institution_units(id) on delete set null,
  favorite_platform_sport_ids uuid[] not null default '{}',
  favorite_sport_names text[] not null default '{}',
  onboarding_status text not null default 'complete' check(onboarding_status in ('started','complete','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,institution_id)
);

create or replace function private.validate_institution_follower_units()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare f public.institution_units; d public.institution_units;
begin
 if new.faculty_unit_id is not null then
  select * into f from public.institution_units where id=new.faculty_unit_id;
  if f.id is null or f.unit_type<>'faculty' or f.institution_id<>new.institution_id then raise exception 'Invalid Faculty selection'; end if;
 end if;
 if new.department_unit_id is not null then
  select * into d from public.institution_units where id=new.department_unit_id;
  if d.id is null or d.unit_type<>'department' or d.institution_id<>new.institution_id then raise exception 'Invalid Department selection'; end if;
  if new.faculty_unit_id is null or d.parent_unit_id<>new.faculty_unit_id then raise exception 'Department must belong to selected Faculty'; end if;
 end if;
 return new;
end $$;
create trigger institution_follower_validate_units before insert or update on public.institution_follower_profiles
for each row execute function private.validate_institution_follower_units();

create table public.institution_competition_destinations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  competition_id text not null references public.competitions(id) on delete cascade,
  owner_unit_id uuid references public.institution_units(id) on delete restrict,
  public_slug text not null,
  edition_label text,
  event_type text not null default 'annual_games' check(event_type in ('annual_games','festival','championship')),
  tagline text,
  description text,
  poster_media_asset_id text references public.media_assets(id) on delete set null,
  registration_status text not null default 'closed' check(registration_status in ('coming_soon','open','closed')),
  registration_url text,
  theme jsonb not null default '{}'::jsonb,
  programme jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check(status in ('draft','published','archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(institution_id,public_slug),
  unique(competition_id,edition_label)
);

create index institution_units_directory_idx on public.institution_units(institution_id,unit_type,status,name);
create index institution_unit_media_public_idx on public.institution_unit_media_embeds(institution_id,unit_id,featured desc,display_order) where status='published';
create index institution_destinations_public_idx on public.institution_competition_destinations(institution_id,public_slug) where status='published';

alter table public.institution_unit_public_profiles enable row level security;
alter table public.institution_unit_media_embeds enable row level security;
alter table public.institution_follower_profiles enable row level security;
alter table public.institution_competition_destinations enable row level security;

create policy institution_unit_profiles_public_read on public.institution_unit_public_profiles for select to anon,authenticated
using(published or public.has_unit_permission(unit_id,'unit.manage'));
create policy institution_unit_profiles_manage on public.institution_unit_public_profiles for all to authenticated
using(public.has_unit_permission(unit_id,'unit.manage')) with check(public.has_unit_permission(unit_id,'unit.manage'));
create policy institution_unit_media_public_read on public.institution_unit_media_embeds for select to anon,authenticated using(status='published');
create policy institution_unit_media_manage on public.institution_unit_media_embeds for all to authenticated
using(public.has_institution_permission(institution_id,'news.manage') or (unit_id is not null and public.has_unit_permission(unit_id,'news.manage')))
with check(public.has_institution_permission(institution_id,'news.manage') or (unit_id is not null and public.has_unit_permission(unit_id,'news.manage')));
create policy institution_follower_self on public.institution_follower_profiles for all to authenticated
using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy institution_destinations_public_read on public.institution_competition_destinations for select to anon,authenticated using(status='published');
create policy institution_destinations_manage on public.institution_competition_destinations for all to authenticated
using(public.has_institution_permission(institution_id,'competition.manage') or (owner_unit_id is not null and public.has_unit_permission(owner_unit_id,'competition.manage')))
with check(public.has_institution_permission(institution_id,'competition.manage') or (owner_unit_id is not null and public.has_unit_permission(owner_unit_id,'competition.manage')));

grant select on public.institution_unit_public_profiles,public.institution_unit_media_embeds,public.institution_competition_destinations to anon,authenticated;
grant select,insert,update,delete on public.institution_follower_profiles to authenticated;
grant insert,update,delete on public.institution_unit_public_profiles,public.institution_unit_media_embeds,public.institution_competition_destinations to authenticated;

create or replace function public.public_institution_hierarchy(p_slug text)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
with i as (
 select id from public.institution_profiles where status='active' and (lower(slug)=lower(p_slug) or lower(public_slug)=lower(p_slug)) limit 1
), units as (
 select u.*,p.tagline,p.description,p.hero_media_asset_id,so.logo_url,
   (select count(*) from public.institution_units c where c.parent_unit_id=u.id and c.status='active') child_count,
   (select count(*) from public.institution_academic_memberships m where m.institution_id=u.institution_id and m.status='active' and (m.faculty_unit_id=u.id or m.department_unit_id=u.id)) athlete_count
 from public.institution_units u join public.sport_organizations so on so.id=u.sport_organization_id
 left join public.institution_unit_public_profiles p on p.unit_id=u.id and p.published
 where u.institution_id=(select id from i) and u.status='active'
)
select jsonb_build_object(
 'units',coalesce((select jsonb_agg(jsonb_build_object('id',id,'parent_unit_id',parent_unit_id,'unit_type',unit_type,'name',name,'short_name',short_name,'slug',slug,'logo_url',logo_url,'tagline',tagline,'description',description,'child_count',child_count,'athlete_count',athlete_count) order by case unit_type when 'sug' then 0 when 'college' then 1 when 'faculty' then 2 else 3 end,name) from units),'[]'::jsonb),
 'directors',coalesce((select jsonb_agg(jsonb_build_object('unit_id',o.unit_id,'office_title',o.title,'sport_person_id',a.sport_person_id,'display_name',sp.full_name,'photo_url',sp.photo_url)) from public.institution_offices o join public.institution_office_appointments a on a.office_id=o.id and a.status='active' and a.is_primary left join public.sport_people sp on sp.id=a.sport_person_id where o.institution_id=(select id from i) and o.is_primary_director),'[]'::jsonb)
);
$$;

create or replace function public.public_institution_destination(p_institution_slug text,p_destination_slug text)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
select jsonb_build_object(
 'destination',jsonb_build_object('id',d.id,'public_slug',d.public_slug,'edition_label',d.edition_label,'event_type',d.event_type,'tagline',d.tagline,'description',d.description,'poster_media_asset_id',d.poster_media_asset_id,'registration_status',d.registration_status,'registration_url',d.registration_url,'theme',d.theme,'programme',d.programme),
 'competition',jsonb_build_object('id',c.id,'name',c.name,'slug',c.slug,'status',c.status,'platform_sport_id',c.platform_sport_id,'sport_engine_binding_id',c.sport_engine_binding_id),
 'owner_unit',jsonb_build_object('id',u.id,'name',u.name,'slug',u.slug,'unit_type',u.unit_type)
)
from public.institution_competition_destinations d
join public.institution_profiles i on i.id=d.institution_id
join public.competitions c on c.id=d.competition_id
left join public.institution_units u on u.id=d.owner_unit_id
where d.status='published' and lower(d.public_slug)=lower(p_destination_slug)
and (lower(i.slug)=lower(p_institution_slug) or lower(i.public_slug)=lower(p_institution_slug)) limit 1;
$$;

revoke all on function public.public_institution_hierarchy(text),public.public_institution_destination(text,text) from public;
grant execute on function public.public_institution_hierarchy(text),public.public_institution_destination(text,text) to anon,authenticated;

do $$
declare inst uuid; parent_id uuid; org uuid; rec record;
begin
 select id into inst from public.institution_profiles where slug='olabisi-onabanjo-university';
 if inst is null then return; end if;
 for rec in select * from (values
  ('college','College of Agricultural Sciences','CAS','college-of-agricultural-sciences',null),
  ('college','College of Engineering and Environmental Studies','CEES','college-of-engineering-and-environmental-studies',null),
  ('college','Obafemi Awolowo College of Health Sciences','OACHS','obafemi-awolowo-college-of-health-sciences',null),
  ('faculty','Faculty of Agricultural Management and Rural Development',null,'faculty-of-agricultural-management-and-rural-development','college-of-agricultural-sciences'),
  ('faculty','Faculty of Agricultural Production and Renewable Resources',null,'faculty-of-agricultural-production-and-renewable-resources','college-of-agricultural-sciences'),
  ('faculty','Faculty of Engineering',null,'faculty-of-engineering','college-of-engineering-and-environmental-studies'),
  ('faculty','Faculty of Environmental Studies',null,'faculty-of-environmental-studies','college-of-engineering-and-environmental-studies'),
  ('faculty','Faculty of Basic Medical Sciences',null,'faculty-of-basic-medical-sciences','obafemi-awolowo-college-of-health-sciences'),
  ('faculty','Faculty of Basic Clinical Sciences',null,'faculty-of-basic-clinical-sciences','obafemi-awolowo-college-of-health-sciences'),
  ('faculty','Faculty of Clinical Sciences',null,'faculty-of-clinical-sciences','obafemi-awolowo-college-of-health-sciences'),
  ('faculty','Faculty of Administration and Management Sciences','FAMS','faculty-of-administration-and-management-sciences',null),
  ('faculty','Faculty of Arts',null,'faculty-of-arts',null),
  ('faculty','Faculty of Education',null,'faculty-of-education',null),
  ('faculty','Faculty of Law',null,'faculty-of-law',null),
  ('faculty','Faculty of Pharmacy',null,'faculty-of-pharmacy',null),
  ('faculty','Faculty of Social Sciences',null,'faculty-of-social-sciences',null)
 ) v(unit_type,name,short_name,slug,parent_slug) loop
   if exists(select 1 from public.institution_units where institution_id=inst and slug=rec.slug) then continue; end if;
   parent_id:=null;
   if rec.parent_slug is not null then select id into parent_id from public.institution_units where institution_id=inst and slug=rec.parent_slug; end if;
   insert into public.sport_organizations(name,short_name,organization_type,city,state,country,status)
   values(rec.name,rec.short_name,rec.unit_type,'Ago-Iwoye','Ogun','Nigeria','active') returning id into org;
   insert into public.institution_units(institution_id,parent_unit_id,sport_organization_id,unit_type,name,short_name,slug,status)
   values(inst,parent_id,org,rec.unit_type,rec.name,rec.short_name,rec.slug,'active');
 end loop;
end $$;

insert into public.institution_competition_destinations(institution_id,competition_id,owner_unit_id,public_slug,edition_label,event_type,tagline,description,registration_status,theme,programme,status)
select s.institution_id,c.id,s.owner_unit_id,'sug-games','2026','annual_games','Legacy','OOU Student Union Games is the annual multi-sport campus festival organised through the SUG sports office.','open',
 jsonb_build_object('accent','#BFFE00','background','#07110D','poster_fallback','/oou-sug-games-2026.jpeg'),
 jsonb_build_array(
  jsonb_build_object('sport','Basketball','categories','Male and Female','fee','₦30,000 male / ₦20,000 female'),
  jsonb_build_object('sport','Track and Field','categories','Sprints, relay, long jump and marching competition','fee','Free'),
  jsonb_build_object('sport','Table Tennis','categories','Male and Female, two players','fee','₦15,000'),
  jsonb_build_object('sport','Snooker','categories','Male and Female, two players','fee','₦15,000'),
  jsonb_build_object('sport','Volleyball','categories','Open','fee','Free'),
  jsonb_build_object('sport','Lawn Tennis','categories','Open','fee','Free'),
  jsonb_build_object('sport','PS5 Tournament','categories','Two players each','fee','₦10,000')
 ),'published'
from public.competitions c join public.institution_competition_scopes s on s.competition_id=c.id
where c.slug='oou-sug-games'
on conflict(competition_id,edition_label) do update set public_slug=excluded.public_slug,programme=excluded.programme,registration_status=excluded.registration_status,status='published',updated_at=now();

insert into public.institution_audit_log(institution_id,action,target_type,target_id,new_value,reason)
select id,'oou_structure_seeded','institution',id::text,jsonb_build_object('colleges',3,'faculties',14,'verified_departments',1),'Official OOU colleges and faculties structure; unverified departments intentionally excluded'
from public.institution_profiles where slug='olabisi-onabanjo-university';
