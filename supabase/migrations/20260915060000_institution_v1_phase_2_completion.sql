-- Phase 2 product completion metadata, follow analytics and detailed readiness.

alter table public.institution_sport_activations
 add column if not exists department_competitions_enabled boolean not null default true,
 add column if not exists faculty_competitions_enabled boolean not null default true,
 add column if not exists institution_team_enabled boolean not null default true,
 add column if not exists gender_categories text[] not null default '{}',
 add column if not exists display_order integer not null default 0;

alter table public.institution_office_appointments
 add column if not exists is_public boolean not null default false;

create table public.entity_follow_events (
 id uuid primary key default gen_random_uuid(),
 user_id text not null,
 entity_type text not null,
 entity_id text not null,
 event_type text not null check(event_type in ('follow','unfollow','preferences_updated')),
 occurred_at timestamptz not null default now()
);
create index entity_follow_events_entity_date_idx on public.entity_follow_events(entity_type,entity_id,occurred_at desc);
alter table public.entity_follow_events enable row level security;
create policy entity_follow_events_own_read on public.entity_follow_events for select to authenticated using(user_id=(select auth.uid())::text);
grant select on public.entity_follow_events to authenticated;

create or replace function private.record_generic_follow_event()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_op='INSERT' then insert into public.entity_follow_events(user_id,entity_type,entity_id,event_type) values(new.user_id,new.entity_type,new.entity_id,'follow');
 elsif tg_op='DELETE' then insert into public.entity_follow_events(user_id,entity_type,entity_id,event_type) values(old.user_id,old.entity_type,old.entity_id,'unfollow');
 elsif new.notification_preferences is distinct from old.notification_preferences then insert into public.entity_follow_events(user_id,entity_type,entity_id,event_type) values(new.user_id,new.entity_type,new.entity_id,'preferences_updated');
 end if;
 return coalesce(new,old);
end $$;
drop trigger if exists entity_follows_event_history on public.entity_follows;
create trigger entity_follows_event_history after insert or update or delete on public.entity_follows for each row execute function private.record_generic_follow_event();

update public.institution_offices
set default_permissions=(
 select array_agg(distinct p) from unnest(default_permissions||
  case
   when scope_type='institution' then array['sport.manage','news.manage','analytics.read','analytics.manage']
   else array['news.manage','analytics.read']
  end
 ) p
)
where institution_id=(select id from public.institution_profiles where slug='olabisi-onabanjo-university');

create or replace function public.institution_readiness(p_institution_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with facts as (
 select
  exists(select 1 from public.institution_profiles where id=p_institution_id and status='active') profile,
  exists(select 1 from public.academic_sessions where institution_id=p_institution_id and is_current and status='active') academic_session,
  (select count(*) from public.institution_units where institution_id=p_institution_id and unit_type='faculty' and status='active') faculties,
  (select count(*) from public.institution_units where institution_id=p_institution_id and unit_type='department' and status='active') departments,
  exists(select 1 from public.institution_office_appointments a join public.institution_offices o on o.id=a.office_id where o.institution_id=p_institution_id and a.status='active') governance,
  exists(select 1 from public.institution_academic_memberships where institution_id=p_institution_id and status='active') athletes,
  exists(select 1 from public.team_sport_organization_links where institution_id=p_institution_id) teams,
  exists(select 1 from public.institution_sport_activations where institution_id=p_institution_id and status='active') sports,
  exists(select 1 from public.institution_competition_scopes where institution_id=p_institution_id) competitions,
  exists(select 1 from public.institution_profiles where id=p_institution_id and cover_media_asset_id is not null) media
), categories as (
 select jsonb_build_array(
  jsonb_build_object('key','profile','complete',profile,'percentage',case when profile then 100 else 0 end,'action','Complete Institution profile','path','settings','critical',true),
  jsonb_build_object('key','academic_session','complete',academic_session,'percentage',case when academic_session then 100 else 0 end,'action','Set the current academic session','path','sessions','critical',true),
  jsonb_build_object('key','structure','complete',faculties>0 and departments>0,'percentage',case when faculties>0 and departments>0 then 100 when faculties>0 then 50 else 0 end,'action','Add Faculties and Departments','path','structure','critical',true),
  jsonb_build_object('key','governance','complete',governance,'percentage',case when governance then 100 else 0 end,'action','Assign active office holders','path','offices','critical',true),
  jsonb_build_object('key','athletes','complete',athletes,'percentage',case when athletes then 100 else 0 end,'action','Register and approve athletes','path','athletes','critical',false),
  jsonb_build_object('key','teams','complete',teams,'percentage',case when teams then 100 else 0 end,'action','Create an Institution team','path','teams','critical',false),
  jsonb_build_object('key','sports','complete',sports,'percentage',case when sports then 100 else 0 end,'action','Activate Institution sports','path','sports','critical',true),
  jsonb_build_object('key','competitions','complete',competitions,'percentage',case when competitions then 100 else 0 end,'action','Scope a SKOR competition','path','competitions','critical',false),
  jsonb_build_object('key','media','complete',media,'percentage',case when media then 100 else 0 end,'action','Upload Institution cover media','path','settings','critical',false),
  jsonb_build_object('key','public_page','complete',profile and faculties>0 and departments>0,'percentage',case when profile and faculties>0 and departments>0 then 100 else 0 end,'action','Complete public identity','path','settings','critical',false)
 ) items from facts
), expanded as (select value item from categories,jsonb_array_elements(items))
select jsonb_build_object(
 'percentage',round(avg((item->>'percentage')::numeric)),
 'categories',jsonb_agg(item),
 'missing_actions',coalesce(jsonb_agg(item) filter(where not (item->>'complete')::boolean),'[]'::jsonb),
 'critical_blockers',coalesce(jsonb_agg(item) filter(where not (item->>'complete')::boolean and (item->>'critical')::boolean),'[]'::jsonb)
) from expanded
$$;

revoke execute on function public.institution_readiness(uuid) from anon;
grant execute on function public.institution_readiness(uuid) to authenticated;
