-- OOU public athlete continuity, Institution-owned competition creation and ads.
-- Additive: canonical identities and the existing Competition/Sports Engine remain authoritative.

insert into public.player_profiles (sport_person_id, full_name, photo_url, public_slug, is_public, verification_status, primary_sport_id)
select distinct on (ga.sport_person_id)
  ga.sport_person_id,
  sp.full_name,
  coalesce(ga.photo_url, sp.photo_url),
  trim(both '-' from lower(regexp_replace(sp.full_name, '[^a-zA-Z0-9]+', '-', 'g'))) || '-' || left(ga.sport_person_id::text, 8),
  true,
  'unverified',
  gs.platform_sport_id
from public.game_athletes ga
join public.sport_people sp on sp.id = ga.sport_person_id
join public.institution_external_representations ier on ier.game_id = ga.game_id and ier.game_institution_id = ga.institution_id
join public.institution_profiles ip on ip.id = ier.institution_id and ip.public_slug = 'oou'
left join public.game_athlete_sport_entries gase on gase.athlete_id = ga.id and gase.status <> 'withdrawn'
left join public.game_sports gs on gs.id = gase.sport_id
left join public.player_profiles existing on existing.sport_person_id = ga.sport_person_id
where existing.id is null and ga.sport_person_id is not null
order by ga.sport_person_id, gs.display_order nulls last, gs.name;

create or replace function public.public_network_athletes(
 p_sport_slug text default null,p_position text default null,p_institution_slug text default null,p_verified_only boolean default false,p_limit integer default 24,p_offset integer default 0
) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with academic as (
 select distinct sp.id sport_person_id,sp.public_code,sp.full_name,coalesce(pp.photo_url,sp.photo_url) photo_url,pp.public_slug,pp.primary_position,
 ps.slug sport_slug,ps.name sport_name,ip.public_slug institution_slug,so.name institution_name,iam.academic_session_id,
 pp.verification_status,coalesce(pp.career_appearances,0) recorded_appearances,'academic_membership'::text relationship_source,null::text representation_name
 from public.sport_people sp join public.player_profiles pp on pp.sport_person_id=sp.id and pp.is_public=true
 left join public.platform_sports ps on ps.id=pp.primary_sport_id
 join public.institution_academic_memberships iam on iam.sport_person_id=sp.id and iam.is_primary=true
 join public.institution_profiles ip on ip.id=iam.institution_id and ip.status='active'
 join public.sport_organizations so on so.id=ip.sport_organization_id
 where sp.status='active'
), external as (
 select distinct on (sp.id) sp.id sport_person_id,sp.public_code,sp.full_name,coalesce(pp.photo_url,sp.photo_url,ga.photo_url) photo_url,pp.public_slug,
 coalesce(pp.primary_position,gase.position_role) primary_position,coalesce(ps.slug,gs.slug) sport_slug,coalesce(ps.name,gs.name) sport_name,
 ip.public_slug institution_slug,so.name institution_name,ier.academic_session_id,pp.verification_status,coalesce(pp.career_appearances,0) recorded_appearances,
 'external_representation'::text relationship_source,ier.competition_name representation_name
 from public.institution_external_representations ier
 join public.institution_profiles ip on ip.id=ier.institution_id and ip.status='active'
 join public.sport_organizations so on so.id=ip.sport_organization_id
 join public.game_athletes ga on ga.game_id=ier.game_id and ga.institution_id=ier.game_institution_id and ga.sport_person_id is not null
 join public.sport_people sp on sp.id=ga.sport_person_id and sp.status='active'
 join public.player_profiles pp on pp.sport_person_id=sp.id and pp.is_public=true
 left join public.game_athlete_sport_entries gase on gase.athlete_id=ga.id and gase.status<>'withdrawn'
 left join public.game_sports gs on gs.id=gase.sport_id
 left join public.platform_sports ps on ps.id=coalesce(gs.platform_sport_id,pp.primary_sport_id)
 where ier.status='active' and ier.verification_status='verified'
 order by sp.id,gs.display_order nulls last,gs.name
), rows as (
 select * from academic union all
 select e.* from external e where not exists(select 1 from academic a where a.sport_person_id=e.sport_person_id and a.institution_slug=e.institution_slug)
), filtered as (
 select * from rows where (p_sport_slug is null or sport_slug=p_sport_slug) and (p_position is null or lower(primary_position)=lower(p_position))
 and (p_institution_slug is null or institution_slug=p_institution_slug)
 and (not p_verified_only or verification_status in ('verified','official'))
), page as (select * from filtered order by full_name limit greatest(1,least(coalesce(p_limit,24),100)) offset greatest(coalesce(p_offset,0),0))
select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page) order by full_name) from page),'[]'::jsonb),'total',(select count(*) from filtered),'ordering_note','Alphabetical discovery results. This is not a ranking.','privacy_note','Private academic, matric and contact fields are excluded. External event representation does not imply current academic eligibility.');
$$;
revoke all on function public.public_network_athletes(text,text,text,boolean,integer,integer) from public;
grant execute on function public.public_network_athletes(text,text,text,boolean,integer,integer) to anon,authenticated;

create or replace function public.finalize_institution_competition_wizard(p_session_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare w public.competition_wizard_sessions%rowtype; institution_id uuid; session_id uuid; office_id uuid; unit_id uuid; representation text; result jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into w from public.competition_wizard_sessions where id=p_session_id and user_id=auth.uid() for update;
 if not found then raise exception 'Wizard session not found'; end if;
 institution_id := nullif(w.configuration->>'institution_id','')::uuid;
 session_id := nullif(w.configuration->>'academic_session_id','')::uuid;
 office_id := nullif(w.configuration->>'owner_office_id','')::uuid;
 unit_id := nullif(w.configuration->>'owner_unit_id','')::uuid;
 representation := coalesce(nullif(w.configuration->>'representation_type',''),'department');
 if institution_id is null or session_id is null or office_id is null then raise exception 'Institution, academic session and owner office are required'; end if;
 if representation not in ('department','faculty','institution_team','open_team','individual') then raise exception 'Invalid representation type'; end if;
 if not exists(
  select 1 from public.institution_office_appointments a join public.institution_offices o on o.id=a.office_id
  where a.office_id=office_id and a.user_id=auth.uid() and a.status='active' and o.status='active' and o.institution_id=institution_id
  and (a.end_at is null or a.end_at>now()) and (a.start_at is null or a.start_at<=now())
  and ('competition.manage'=any(coalesce(a.permissions,'{}')) or 'competition.scope.manage'=any(coalesce(a.permissions,'{}')) or '*'=any(coalesce(a.permissions,'{}')) or 'competition.manage'=any(coalesce(o.default_permissions,'{}')) or 'competition.scope.manage'=any(coalesce(o.default_permissions,'{}')))
 ) then raise exception 'Your active office appointment cannot create competitions for this scope'; end if;
 if not exists(select 1 from public.academic_sessions s where s.id=session_id and s.institution_id=institution_id) then raise exception 'Academic session does not belong to Institution'; end if;
 if unit_id is not null and not exists(select 1 from public.institution_units u where u.id=unit_id and u.institution_id=institution_id) then raise exception 'Owner unit does not belong to Institution'; end if;
 result := public.finalize_competition_wizard(p_session_id);
 insert into public.institution_competition_scopes(institution_id,academic_session_id,competition_id,tournament_id,owner_unit_id,owner_office_id,representation_type,oversight_context,created_by)
 values(institution_id,session_id,result->>'competition_id',result->>'tournament_id',unit_id,office_id,representation,jsonb_build_object('source','institution_competition_wizard'),auth.uid());
 insert into public.institution_audit_log(institution_id,actor_user_id,actor_office_id,action,target_type,target_id,new_value)
 values(institution_id,auth.uid(),office_id,'competition_scope_created','institution_competition_scopes',result->>'competition_id',jsonb_build_object('representation_type',representation,'owner_unit_id',unit_id));
 return result || jsonb_build_object('institution_scoped',true,'owner_office_id',office_id);
end $$;
revoke all on function public.finalize_institution_competition_wizard(uuid) from public;
grant execute on function public.finalize_institution_competition_wizard(uuid) to authenticated;

insert into public.ad_placements(placement_key,name,page_group,format,is_enabled,config)
values ('institution_oou_home','OOU Sports homepage','institution','leaderboard',true,jsonb_build_object('institution','oou'))
on conflict (placement_key) do update set name=excluded.name,page_group=excluded.page_group,format=excluded.format,config=excluded.config,updated_at=now();
