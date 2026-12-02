-- Phase 3 public-safe reporting, milestone evaluation and OOU/GATIG summaries.

alter table public.sport_achievements
  add column if not exists institution_id uuid references public.institution_profiles(id) on delete set null,
  add column if not exists academic_session_id uuid references public.academic_sessions(id) on delete set null,
  add column if not exists scope_type text,
  add column if not exists scope_id text,
  add column if not exists source_type text,
  add column if not exists source_id text,
  add column if not exists calculation_version text not null default 'skor-v1',
  add column if not exists last_recalculated_at timestamptz,
  add column if not exists invalidated_at timestamptz,
  add column if not exists invalidation_reason text;
create unique index if not exists sport_achievements_milestone_source_uq on public.sport_achievements(institution_id,achievement_type,person_id,organization_id,source_type,source_id,category) where achievement_type='milestone' and verification_status='verified';
create index if not exists sport_achievements_institution_scope_idx on public.sport_achievements(institution_id,scope_type,scope_id,event_date desc) where verification_status='verified';

create or replace function public.evaluate_institution_milestone(
 p_institution_id uuid,p_rule_id uuid,p_subject_id uuid,p_metric_value numeric,p_source_type text,p_source_id text,p_event_date date,
 p_competition_id text default null,p_tournament_id text default null,p_game_id uuid default null,p_source_event_id text default null,p_scope_id text default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare rule public.sport_milestone_rules; achieved boolean:=false; achievement_id uuid; coverage public.sport_history_coverage; title text;
begin
 if not public.has_institution_permission(p_institution_id,'history.manage') then raise exception 'History management permission required'; end if;
 select * into rule from public.sport_milestone_rules where id=p_rule_id and active and (institution_id is null or institution_id=p_institution_id);
 if rule.id is null then raise exception 'Active milestone rule not found'; end if;
 achieved:=case rule.operator when 'eq' then p_metric_value=rule.threshold when 'gte' then p_metric_value>=rule.threshold when 'lte' then p_metric_value<=rule.threshold when 'first' then p_metric_value>=coalesce(rule.threshold,1) else false end;
 if not achieved then return jsonb_build_object('achieved',false); end if;
 select * into coverage from public.sport_history_coverage where institution_id=p_institution_id order by (completeness='complete') desc,coverage_starts_on asc limit 1;
 title:=case when coverage.completeness='complete' then rule.title_template else rule.archive_title_template end;
 title:=replace(replace(title,'{value}',p_metric_value::text),'{metric}',rule.metric_key);
 insert into public.sport_achievements(platform_sport_id,achievement_type,person_id,organization_id,title,category,value_numeric,event_date,competition_id,tournament_id,game_id,source_event_id,verification_status,metadata,institution_id,scope_type,scope_id,source_type,source_id,calculation_version,last_recalculated_at)
 values(rule.platform_sport_id,'milestone',case when rule.subject_type='person' then p_subject_id end,case when rule.subject_type='organization' then p_subject_id end,title,rule.rule_key,p_metric_value,p_event_date,p_competition_id,p_tournament_id,p_game_id,p_source_event_id,'verified',jsonb_build_object('rule_id',rule.id,'coverage_wording',coverage.public_wording),p_institution_id,rule.scope_type,coalesce(p_scope_id,p_institution_id::text),p_source_type,p_source_id,'institution-v1-phase3',now())
 on conflict(institution_id,achievement_type,person_id,organization_id,source_type,source_id,category) where achievement_type='milestone' and verification_status='verified' do update set value_numeric=excluded.value_numeric,title=excluded.title,last_recalculated_at=now(),updated_at=now() returning id into achievement_id;
 insert into public.institution_audit_log(institution_id,actor_user_id,action,target_type,target_id,new_value) values(p_institution_id,auth.uid(),'institution_milestone_created','sport_achievements',achievement_id::text,jsonb_build_object('rule_id',rule.id,'source_id',p_source_id));
 return jsonb_build_object('achieved',true,'achievement_id',achievement_id,'title',title);
end $$;

create or replace function public.public_institution_record_centre(p_slug text,p_filters jsonb default '{}'::jsonb)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with ip as (
 select p.id,p.sport_organization_id,o.name,o.short_name from public.institution_profiles p join public.sport_organizations o on o.id=p.sport_organization_id where p.slug=p_slug and p.status='active'
), records as (
 select e.id,e.record_id,e.scope_type,e.scope_id,e.event_key,e.record_category,e.performance_value,e.performance_unit,e.better_direction,e.established_at,e.ended_at,e.status,e.representation_context,e.platform_sport_id,
  ps.name sport_name,coalesce(sp.full_name,so.name) holder_name,e.holder_sport_person_id,e.holder_sport_organization_id,e.performance_source_type,e.performance_source_id,
  e.competition_id,e.tournament_id,e.game_id,e.match_id,e.supersedes_event_id,e.superseded_by_event_id
 from public.sport_record_events e join ip on ip.id=e.institution_id join public.platform_sports ps on ps.id=e.platform_sport_id
 left join public.sport_people sp on sp.id=e.holder_sport_person_id left join public.sport_organizations so on so.id=e.holder_sport_organization_id
 where e.status in ('current','superseded')
  and (not (p_filters?'sport_id') or e.platform_sport_id=(p_filters->>'sport_id')::uuid)
  and (not (p_filters?'scope_type') or e.scope_type=p_filters->>'scope_type')
  and (not (p_filters?'event_key') or e.event_key=p_filters->>'event_key')
  and (not (p_filters?'status') or e.status=p_filters->>'status')
  and (not (p_filters?'context') or e.representation_context=p_filters->>'context')
), coverage as (
 select jsonb_agg(jsonb_build_object('dataset_key',dataset_key,'starts_on',coverage_starts_on,'ends_on',coverage_ends_on,'completeness',completeness,'wording',public_wording) order by coverage_starts_on) rows from public.sport_history_coverage where institution_id=(select id from ip)
)
select jsonb_build_object('institution',(select jsonb_build_object('id',id,'name',name,'short_name',short_name) from ip),'records',coalesce((select jsonb_agg(to_jsonb(records) order by established_at desc) from records),'[]'::jsonb),'coverage',coalesce((select rows from coverage),'[]'::jsonb))
$$;

create or replace function public.public_institution_h2h(p_slug text,p_entity_type text default null,p_platform_sport_id uuid default null)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with ip as (select id from public.institution_profiles where slug=p_slug and status='active'), h as (
 select h.*,ps.name sport_name,
  case when h.entity_type in ('department','faculty','institution') then oa.name else coalesce(ta.name,oa.name) end entity_a_name,
  case when h.entity_type in ('department','faculty','institution') then ob.name else coalesce(tb.name,ob.name) end entity_b_name
 from public.sport_h2h_summaries h join ip on ip.id=h.institution_id join public.platform_sports ps on ps.id=h.platform_sport_id
 left join public.sport_organizations oa on oa.id::text=h.entity_a_id left join public.sport_organizations ob on ob.id::text=h.entity_b_id
 left join public.teams ta on ta.id=h.entity_a_id left join public.teams tb on tb.id=h.entity_b_id
 where (p_entity_type is null or h.entity_type=p_entity_type) and (p_platform_sport_id is null or h.platform_sport_id=p_platform_sport_id)
)
select coalesce(jsonb_agg(to_jsonb(h) order by meetings desc,last_recalculated_at desc),'[]'::jsonb) from h
$$;

create or replace function public.public_institution_history(p_slug text)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with ip as (select p.id,p.sport_organization_id,p.slug,o.name,o.short_name from public.institution_profiles p join public.sport_organizations o on o.id=p.sport_organization_id where p.slug=p_slug and p.status='active'), reps as (
 select r.id,r.competition_name,r.edition_name,r.edition_year,r.status,r.public_path,r.game_id,r.game_institution_id,r.source_type,r.source_id,
  (select count(*) from public.game_athletes ga where ga.institution_id=r.game_institution_id) athlete_count,
  (select count(distinct e.sport_id) from public.game_athlete_sport_entries e join public.game_athletes ga on ga.id=e.athlete_id where ga.institution_id=r.game_institution_id) sport_count,
  (select count(*) from public.game_events ge where ge.game_id=r.game_id and (ge.home_institution_id=r.game_institution_id or ge.away_institution_id=r.game_institution_id)) event_count,
  (select jsonb_build_object('gold',count(*) filter(where lower(gm.medal)='gold'),'silver',count(*) filter(where lower(gm.medal)='silver'),'bronze',count(*) filter(where lower(gm.medal)='bronze'),'total',count(*)) from public.game_medals gm where gm.game_id=r.game_id and gm.institution_id=r.game_institution_id) medals
 from public.institution_external_representations r join ip on ip.id=r.institution_id where r.verification_status='verified'
), honours as (
 select a.id,a.title,a.category,a.event_date,a.competition_id,a.tournament_id,a.game_id,a.value_text,a.rank,ps.name sport_name
 from public.sport_achievements a join ip on ip.id=a.institution_id join public.platform_sports ps on ps.id=a.platform_sport_id where a.verification_status='verified' and a.achievement_type in ('title','honour','medal','championship')
), milestones as (
 select a.id,a.title,a.category,a.event_date,a.person_id,a.organization_id,a.value_numeric,ps.name sport_name
 from public.sport_achievements a join ip on ip.id=a.institution_id join public.platform_sports ps on ps.id=a.platform_sport_id where a.verification_status='verified' and a.achievement_type='milestone'
)
select jsonb_build_object('institution',(select jsonb_build_object('id',id,'sport_organization_id',sport_organization_id,'slug',slug,'name',name,'short_name',short_name) from ip),'external_representations',coalesce((select jsonb_agg(to_jsonb(reps) order by edition_year desc) from reps),'[]'::jsonb),'honours',coalesce((select jsonb_agg(to_jsonb(honours) order by event_date desc) from honours),'[]'::jsonb),'milestones',coalesce((select jsonb_agg(to_jsonb(milestones) order by event_date desc) from milestones),'[]'::jsonb),'coverage',coalesce((select jsonb_agg(jsonb_build_object('dataset_key',dataset_key,'starts_on',coverage_starts_on,'ends_on',coverage_ends_on,'completeness',completeness,'wording',public_wording) order by coverage_starts_on) from public.sport_history_coverage where institution_id=(select id from ip)),'[]'::jsonb))
$$;

create or replace function public.public_athlete_representation_history(p_sport_person_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with person as (select id,full_name,photo_url from public.sport_people where id=p_sport_person_id and status='active'), academic as (
 select m.academic_session_id,s.session_code,ip.slug institution_slug,o.name institution_name,fu.name faculty_name,du.name department_name,m.status,m.joined_on,m.graduated_on
 from public.institution_academic_memberships m join public.academic_sessions s on s.id=m.academic_session_id join public.institution_profiles ip on ip.id=m.institution_id join public.sport_organizations o on o.id=ip.sport_organization_id join public.institution_units fu on fu.id=m.faculty_unit_id join public.institution_units du on du.id=m.department_unit_id where m.sport_person_id=p_sport_person_id
), external as (
 select distinct r.competition_name,r.edition_name,r.edition_year,r.public_path,ip.slug institution_slug,o.name institution_name
 from public.game_athletes ga join public.game_institutions gi on gi.id=ga.institution_id join public.institution_external_representations r on r.game_institution_id=gi.id and r.verification_status='verified' join public.institution_profiles ip on ip.id=r.institution_id join public.sport_organizations o on o.id=ip.sport_organization_id where ga.sport_person_id=p_sport_person_id
), stats as (
 select game_id,tournament_id,display_name,appearances,starts,goals,assists,yellow_cards,red_cards,motm_awards,clean_sheets from public.gatig_history_player_stats where sport_person_id=p_sport_person_id
)
select jsonb_build_object('athlete',(select to_jsonb(person) from person),'academic_representations',coalesce((select jsonb_agg(to_jsonb(academic) order by session_code) from academic),'[]'::jsonb),'external_representations',coalesce((select jsonb_agg(to_jsonb(external) order by edition_year desc) from external),'[]'::jsonb),'external_statistics',coalesce((select jsonb_agg(to_jsonb(stats)) from stats),'[]'::jsonb))
$$;

create or replace function public.institution_phase3_command(p_institution_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
select case when public.has_institution_permission(p_institution_id,'history.read') then jsonb_build_object(
 'recognition',(select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from public.institution_competition_recognition r where r.institution_id=p_institution_id),
 'record_policies',(select coalesce(jsonb_agg(to_jsonb(p) order by p.scope_type,p.event_key),'[]'::jsonb) from public.institution_record_policies p where p.institution_id=p_institution_id),
 'records',(select coalesce(jsonb_agg(to_jsonb(e) order by e.established_at desc),'[]'::jsonb) from public.sport_record_events e where e.institution_id=p_institution_id),
 'external_representations',(select coalesce(jsonb_agg(to_jsonb(r) order by r.edition_year desc),'[]'::jsonb) from public.institution_external_representations r where r.institution_id=p_institution_id),
 'reconciliation',(select coalesce(jsonb_agg(to_jsonb(r) order by r.resolution_status,r.created_at desc),'[]'::jsonb) from public.institution_identity_reconciliations r where r.institution_id=p_institution_id),
 'coverage',(select coalesce(jsonb_agg(to_jsonb(c) order by c.coverage_starts_on),'[]'::jsonb) from public.sport_history_coverage c where c.institution_id=p_institution_id),
 'recalculation_runs',(select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from public.sport_historical_recalculation_runs r where r.institution_id=p_institution_id limit 50)
) else null end
$$;

revoke all on function public.evaluate_institution_milestone(uuid,uuid,uuid,numeric,text,text,date,text,text,uuid,text,text) from public;
revoke all on function public.public_institution_record_centre(text,jsonb) from public;
revoke all on function public.public_institution_h2h(text,text,uuid) from public;
revoke all on function public.public_institution_history(text) from public;
revoke all on function public.public_athlete_representation_history(uuid) from public;
revoke all on function public.institution_phase3_command(uuid) from public;
grant execute on function public.evaluate_institution_milestone(uuid,uuid,uuid,numeric,text,text,date,text,text,uuid,text,text) to authenticated;
grant execute on function public.public_institution_record_centre(text,jsonb),public.public_institution_h2h(text,text,uuid),public.public_institution_history(text),public.public_athlete_representation_history(uuid) to anon,authenticated;
grant execute on function public.institution_phase3_command(uuid) to authenticated;
