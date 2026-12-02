-- SKOR Institution V1, Phase 2 operations and public experience.
-- Additive only. Canonical sports execution stays in the existing SKOR stack.

create table public.institution_sport_activations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  platform_sport_id uuid not null references public.platform_sports(id) on delete restrict,
  academic_session_id uuid references public.academic_sessions(id) on delete restrict,
  status text not null default 'active' check (status in ('draft','active','paused','archived')),
  settings jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, platform_sport_id, academic_session_id)
);

create table public.entity_follows (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  entity_type text not null check (entity_type in ('institution','institution_unit','sport_organization','club','competition','tournament','team','sport_person','player','single_match')),
  entity_id text not null,
  notification_preferences jsonb not null default '{}'::jsonb,
  source text not null default 'native',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, entity_type, entity_id)
);

create table public.institution_activity_feed (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  unit_id uuid references public.institution_units(id) on delete cascade,
  activity_type text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  target_type text not null,
  target_id text not null,
  title text not null,
  summary text,
  public_path text,
  visibility text not null default 'public' check (visibility in ('public','followers','staff')),
  metadata jsonb not null default '{}'::jsonb,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.institution_daily_analytics (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  unit_id uuid references public.institution_units(id) on delete cascade,
  metric_date date not null,
  page_views bigint not null default 0,
  unique_visitors bigint not null default 0,
  follower_count bigint not null default 0,
  athlete_count bigint not null default 0,
  eligible_athlete_count bigint not null default 0,
  team_count bigint not null default 0,
  competition_count bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, unit_id, metric_date)
);

alter table public.team_sport_organization_links
  add column if not exists team_type text,
  add column if not exists platform_sport_id uuid references public.platform_sports(id) on delete restrict,
  add column if not exists category text,
  add column if not exists gender_category text,
  add column if not exists manager_office_id uuid references public.institution_offices(id) on delete set null,
  add column if not exists public_settings jsonb not null default '{}'::jsonb;

alter table public.blog_posts
  add column if not exists institution_id uuid references public.institution_profiles(id) on delete set null,
  add column if not exists institution_unit_id uuid references public.institution_units(id) on delete set null,
  add column if not exists institution_office_id uuid references public.institution_offices(id) on delete set null,
  add column if not exists homepage_feature_status text,
  add column if not exists homepage_feature_requested_at timestamptz;

create index entity_follows_entity_idx on public.entity_follows(entity_type, entity_id, created_at desc);
create index entity_follows_user_idx on public.entity_follows(user_id, created_at desc);
create index institution_sport_activations_lookup_idx on public.institution_sport_activations(institution_id, academic_session_id, status);
create index institution_activity_public_idx on public.institution_activity_feed(institution_id, unit_id, published_at desc) where visibility='public';
create index institution_daily_analytics_lookup_idx on public.institution_daily_analytics(institution_id, unit_id, metric_date desc);
create index blog_posts_institution_idx on public.blog_posts(institution_id, institution_unit_id, published_at desc) where status='published';
create index team_org_sport_idx on public.team_sport_organization_links(institution_id, platform_sport_id, academic_session_id);
create index page_views_institution_entity_idx on public.page_views(entity_type, entity_id, created_at desc) where entity_type in ('institution','institution_unit');

-- Preserve existing follower records while establishing one reusable write model.
insert into public.entity_follows(user_id,entity_type,entity_id,source,created_at)
select user_id,'club',club_id,'legacy_club_followers',created_at from public.club_followers
where nullif(user_id,'') is not null and nullif(club_id,'') is not null
on conflict do nothing;
insert into public.entity_follows(user_id,entity_type,entity_id,notification_preferences,source,created_at,updated_at)
select user_id,'tournament',tournament_id,
 jsonb_build_object('push',coalesce(notify_push,false),'email',coalesce(notify_email,false),'telegram',coalesce(notify_telegram,false)),
 'legacy_tournament_followers',created_at,coalesce(updated_at,created_at)
from public.tournament_followers where nullif(user_id,'') is not null and nullif(tournament_id,'') is not null
on conflict do nothing;
insert into public.entity_follows(user_id,entity_type,entity_id,source,created_at,updated_at)
select user_id,'player',player_id,'legacy_player_followers',created_at,coalesce(updated_at,created_at)
from public.player_followers where nullif(user_id,'') is not null and nullif(player_id,'') is not null
on conflict do nothing;
insert into public.entity_follows(user_id,entity_type,entity_id,notification_preferences,source,created_at,updated_at)
select user_id,'single_match',event_id,
 jsonb_build_object('kickoff',coalesce(notify_kickoff,false),'goals',coalesce(notify_goals,false),'fulltime',coalesce(notify_fulltime,false)),
 'legacy_single_match_followers',created_at,coalesce(updated_at,created_at)
from public.single_match_followers where nullif(user_id,'') is not null and nullif(event_id,'') is not null
on conflict do nothing;

create or replace function public.can_manage_institution_unit(p_unit_id uuid, p_permission text)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select public.has_unit_permission(p_unit_id,p_permission)
  or exists (
    select 1 from public.institution_units u
    where u.id=p_unit_id and public.has_institution_permission(u.institution_id,p_permission)
  )
$$;

create or replace function public.institution_user_capabilities(p_institution_id uuid)
returns table(scope_type text,unit_id uuid,office_id uuid,permissions text[])
language sql stable security definer set search_path=pg_catalog,public as $$
  select o.scope_type,o.unit_id,o.id,
    array(select distinct x from unnest(coalesce(o.default_permissions,'{}')||coalesce(a.permissions,'{}')) x)
  from public.institution_office_appointments a join public.institution_offices o on o.id=a.office_id
  where o.institution_id=p_institution_id and o.status='active' and a.status='active'
    and a.user_id=(select auth.uid()) and (a.end_at is null or a.end_at>now())
$$;

create or replace function public.follow_entity(p_entity_type text,p_entity_id text,p_preferences jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare uid text := (select auth.uid())::text; rid uuid;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if p_entity_type not in ('institution','institution_unit','sport_organization','club','competition','tournament','team','sport_person','player','single_match') then raise exception 'Unsupported entity type'; end if;
  insert into public.entity_follows(user_id,entity_type,entity_id,notification_preferences)
  values(uid,p_entity_type,p_entity_id,coalesce(p_preferences,'{}'))
  on conflict(user_id,entity_type,entity_id) do update set notification_preferences=excluded.notification_preferences,updated_at=now()
  returning id into rid;
  return jsonb_build_object('following',true,'id',rid);
end $$;

create or replace function public.unfollow_entity(p_entity_type text,p_entity_id text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  delete from public.entity_follows where user_id=(select auth.uid())::text and entity_type=p_entity_type and entity_id=p_entity_id;
  return jsonb_build_object('following',false);
end $$;

create or replace function public.entity_follower_count(p_entity_type text,p_entity_id text)
returns bigint language sql stable security definer set search_path=pg_catalog,public as $$
 select count(*) from public.entity_follows where entity_type=p_entity_type and entity_id=p_entity_id
$$;

create or replace function public.institution_readiness(p_institution_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with checks as (
 select
  exists(select 1 from public.academic_sessions where institution_id=p_institution_id and is_current) session_ready,
  exists(select 1 from public.institution_units where institution_id=p_institution_id and unit_type='faculty' and status='active') faculty_ready,
  exists(select 1 from public.institution_units where institution_id=p_institution_id and unit_type='department' and status='active') department_ready,
  exists(select 1 from public.institution_offices where institution_id=p_institution_id and status='active') office_ready,
  exists(select 1 from public.institution_office_appointments a join public.institution_offices o on o.id=a.office_id where o.institution_id=p_institution_id and a.status='active') leadership_ready,
  exists(select 1 from public.institution_sport_activations where institution_id=p_institution_id and status='active') sport_ready,
  exists(select 1 from public.institution_academic_memberships where institution_id=p_institution_id and status='active') athlete_ready,
  exists(select 1 from public.team_sport_organization_links where institution_id=p_institution_id) team_ready,
  exists(select 1 from public.institution_competition_scopes where institution_id=p_institution_id) competition_ready
), packed as (select to_jsonb(checks.*) j from checks)
select j || jsonb_build_object('percentage',round(100.0*(select count(*) from jsonb_each(j) where value='true'::jsonb)/9.0)) from packed
$$;

create or replace function public.public_institution_page(p_slug text)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with i as (
 select ip.id,ip.slug,ip.institution_type,ip.cover_media_asset_id,ip.sport_organization_id,
   so.name,so.short_name,so.logo_url from public.institution_profiles ip join public.sport_organizations so on so.id=ip.sport_organization_id
 where ip.slug=p_slug and ip.status='active'
)
select case when not exists(select 1 from i) then null else jsonb_build_object(
 'institution',(select to_jsonb(i.*) from i),
 'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'parent_unit_id',u.parent_unit_id,'unit_type',u.unit_type,'name',u.name,'short_name',u.short_name,'slug',u.slug,'logo_media_asset_id',u.logo_media_asset_id,'cover_media_asset_id',u.cover_media_asset_id,'sport_organization_id',u.sport_organization_id) order by u.unit_type,u.name) from public.institution_units u where u.institution_id=(select id from i) and u.status='active'),'[]'),
 'sports',coalesce((select jsonb_agg(jsonb_build_object('id',ps.id,'slug',ps.slug,'name',ps.name,'category',ps.category) order by ps.display_order) from public.institution_sport_activations a join public.platform_sports ps on ps.id=a.platform_sport_id where a.institution_id=(select id from i) and a.status='active'),'[]'),
 'competitions',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'slug',c.slug,'status',c.status,'representation_type',s.representation_type)) from public.institution_competition_scopes s join public.competitions c on c.id=s.competition_id where s.institution_id=(select id from i) and c.is_public),'[]'),
 'news',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'slug',b.slug,'excerpt',b.excerpt,'cover_image_url',coalesce(b.cover_image_url,b.cover_image),'published_at',b.published_at) order by b.published_at desc) from public.blog_posts b where b.institution_id=(select id from i) and b.status='published'),'[]'),
 'follower_count',public.entity_follower_count('institution',(select id::text from i))
) end from i limit 1
$$;

create or replace function public.public_institution_unit_page(p_institution_slug text,p_unit_slug text)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with u as (
 select iu.*,so.logo_url from public.institution_units iu join public.institution_profiles ip on ip.id=iu.institution_id
 join public.sport_organizations so on so.id=iu.sport_organization_id
 where ip.slug=p_institution_slug and iu.slug=p_unit_slug and ip.status='active' and iu.status='active'
)
select case when not exists(select 1 from u) then null else jsonb_build_object(
 'unit',(select jsonb_build_object('id',id,'institution_id',institution_id,'parent_unit_id',parent_unit_id,'unit_type',unit_type,'name',name,'short_name',short_name,'slug',slug,'logo_url',logo_url,'logo_media_asset_id',logo_media_asset_id,'cover_media_asset_id',cover_media_asset_id,'sport_organization_id',sport_organization_id) from u),
 'children',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'short_name',c.short_name,'slug',c.slug,'unit_type',c.unit_type)) from public.institution_units c where c.parent_unit_id=(select id from u) and c.status='active'),'[]'),
 'teams',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'logo_url',t.logo_url,'platform_sport_id',l.platform_sport_id,'team_type',l.team_type)) from public.team_sport_organization_links l join public.teams t on t.id=l.team_id where l.unit_id=(select id from u)),'[]'),
 'news',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'slug',b.slug,'excerpt',b.excerpt,'cover_image_url',coalesce(b.cover_image_url,b.cover_image),'published_at',b.published_at) order by b.published_at desc) from public.blog_posts b where b.institution_unit_id=(select id from u) and b.status='published'),'[]'),
 'follower_count',public.entity_follower_count('institution_unit',(select id::text from u))
) end from u limit 1
$$;

create or replace function public.bulk_create_institution_units(p_institution_id uuid,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare row jsonb; fac uuid; org uuid; unit_id uuid; made int:=0; rejected jsonb:='[]';
begin
 if not public.has_institution_permission(p_institution_id,'unit.manage') then raise exception 'Permission denied'; end if;
 for row in select * from jsonb_array_elements(p_rows) loop
  begin
   fac:=null;
   if row->>'unit_type'='department' then select id into fac from public.institution_units where institution_id=p_institution_id and unit_type='faculty' and lower(name)=lower(row->>'parent_name') and status='active'; end if;
   if row->>'unit_type' not in ('faculty','department') or (row->>'unit_type'='department' and fac is null) then raise exception 'Invalid unit or parent'; end if;
   select sport_organization_id into org from public.institution_units where institution_id=p_institution_id and lower(name)=lower(row->>'name');
   if org is null then insert into public.sport_organizations(name,short_name,organization_type) values(row->>'name',nullif(row->>'short_name',''),row->>'unit_type') returning id into org; end if;
   insert into public.institution_units(institution_id,parent_unit_id,sport_organization_id,unit_type,name,short_name,slug,created_by)
   values(p_institution_id,fac,org,row->>'unit_type',row->>'name',nullif(row->>'short_name',''),row->>'slug',(select auth.uid()))
   on conflict(institution_id,slug) do update set name=excluded.name,short_name=excluded.short_name,updated_at=now() returning id into unit_id;
   made:=made+1;
  exception when others then rejected:=rejected||jsonb_build_array(jsonb_build_object('row',row,'reason',sqlerrm)); end;
 end loop;
 return jsonb_build_object('processed',made,'rejected',rejected);
end $$;

alter table public.institution_sport_activations enable row level security;
alter table public.entity_follows enable row level security;
alter table public.institution_activity_feed enable row level security;
alter table public.institution_daily_analytics enable row level security;

create policy institution_sports_public_read on public.institution_sport_activations for select to anon,authenticated using(status='active');
create policy institution_sports_manage on public.institution_sport_activations for all to authenticated using(public.has_institution_permission(institution_id,'sport.manage')) with check(public.has_institution_permission(institution_id,'sport.manage'));
create policy entity_follows_own_read on public.entity_follows for select to authenticated using(user_id=(select auth.uid())::text);
create policy institution_activity_public_read on public.institution_activity_feed for select to anon,authenticated using(visibility='public' or (visibility='followers' and exists(select 1 from public.entity_follows f where f.user_id=(select auth.uid())::text and ((f.entity_type='institution' and f.entity_id=institution_id::text) or (f.entity_type='institution_unit' and f.entity_id=unit_id::text)))));
create policy institution_activity_manage on public.institution_activity_feed for all to authenticated using(public.has_institution_permission(institution_id,'news.manage') or (unit_id is not null and public.has_unit_permission(unit_id,'news.manage'))) with check(public.has_institution_permission(institution_id,'news.manage') or (unit_id is not null and public.has_unit_permission(unit_id,'news.manage')));
create policy institution_analytics_manage_read on public.institution_daily_analytics for select to authenticated using(public.has_institution_permission(institution_id,'analytics.read') or (unit_id is not null and public.can_view_institution_unit(unit_id)));

grant select on public.institution_sport_activations,public.institution_activity_feed to anon,authenticated;
grant select on public.entity_follows,public.institution_daily_analytics to authenticated;
grant insert,update,delete on public.institution_sport_activations,public.institution_activity_feed to authenticated;
revoke all on function public.can_manage_institution_unit(uuid,text),public.institution_user_capabilities(uuid),public.follow_entity(text,text,jsonb),public.unfollow_entity(text,text),public.entity_follower_count(text,text),public.institution_readiness(uuid),public.public_institution_page(text),public.public_institution_unit_page(text,text),public.bulk_create_institution_units(uuid,jsonb) from public;
grant execute on function public.entity_follower_count(text,text),public.public_institution_page(text),public.public_institution_unit_page(text,text) to anon,authenticated;
grant execute on function public.can_manage_institution_unit(uuid,text),public.institution_user_capabilities(uuid),public.follow_entity(text,text,jsonb),public.unfollow_entity(text,text),public.institution_readiness(uuid),public.bulk_create_institution_units(uuid,jsonb) to authenticated;

do $$ declare t text; begin
 foreach t in array array['institution_sport_activations','institution_activity_feed'] loop
  execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function private.institution_audit_trigger()',t,t);
 end loop;
end $$;

-- OOU activation uses platform sports only. It creates no engine or fabricated results.
insert into public.platform_sports(slug,name,icon_key,category,legacy_name,display_order,is_active,is_competition_sport)
values
 ('snooker','Snooker','circle-dot','cue','Snooker',190,true,true),
 ('marching','Marching and judged events','badge-check','judged','Marching',200,true,true)
on conflict(slug) do update set name=excluded.name,category=excluded.category,is_active=true,is_competition_sport=true,updated_at=now();

insert into public.institution_sport_activations(institution_id,platform_sport_id,academic_session_id,status)
select ip.id,ps.id,s.id,'active' from public.institution_profiles ip
join public.academic_sessions s on s.institution_id=ip.id and s.is_current
join public.platform_sports ps on ps.is_active and ps.slug in ('football','basketball','volleyball','athletics','tennis','table-tennis','snooker','ea-sports-fc','marching')
where ip.slug='olabisi-onabanjo-university'
on conflict do nothing;
