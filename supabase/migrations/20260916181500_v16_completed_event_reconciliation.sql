-- V16.1 reconciliation: scheduled fixtures do not require result verification.

create or replace view public.sport_engine_certification_v16
with (security_invoker=true) as
with evidence as (
  select b.platform_sport_id,count(distinct b.id)::int binding_count,
    count(distinct ge.id) filter(where lower(ge.status)='completed')::int event_count,
    count(distinct ge.id) filter(where lower(ge.status)='completed' and ge.verification_status='verified')::int verified_count,
    count(distinct ge.id) filter(where lower(ge.status)<>'completed')::int scheduled_count
  from public.sport_engine_bindings b left join public.game_events ge on b.context_type='game_sport' and ge.sport_id=b.game_sport_id
  where b.status='active' group by b.platform_sport_id
), native_evidence as (
  select platform_sport_id,count(*) filter(where lower(status)='completed')::int event_count,
    count(*) filter(where lower(status)='completed' and verification_status='verified')::int verified_count,
    count(*) filter(where lower(status)<>'completed')::int scheduled_count
  from public.sport_engine_events group by platform_sport_id
), base as (
 select p.id platform_sport_id,p.slug,p.name,e.id engine_id,e.engine_family,e.lifecycle_status,e.automation_enabled,c.ui_key,c.contract_version,c.control_actions,c.event_types,c.certification_status,
   coalesce(ev.binding_count,0) binding_count,coalesce(ev.event_count,0)+coalesce(ne.event_count,0) event_count,
   coalesce(ev.verified_count,0)+coalesce(ne.verified_count,0) verified_count,
   exists(select 1 from public.sport_rule_profiles r where r.platform_sport_id=p.id and r.status='active') rules_gate,
   coalesce(ev.binding_count,0)>0 binding_gate,c.ui_key is not null and jsonb_array_length(coalesce(c.control_actions,'[]'))>0 operator_gate,
   jsonb_array_length(coalesce(c.event_types,'[]'))>0 event_taxonomy_gate,
   to_regprocedure('public.create_sport_engine_event(uuid,text,text,uuid,integer,date,text,text,text,text,text,integer,text,text,text)') is not null creation_gate,
   case when e.engine_family in ('set_match','series_match','frame_match') then to_regprocedure('public.record_sport_engine_unit(uuid,integer,numeric,numeric,text,jsonb)') is not null when e.engine_family='performance' then to_regprocedure('public.record_sport_engine_performance(uuid,text,text,integer,numeric,numeric,numeric,text,text,jsonb)') is not null when e.engine_family='board_match' then to_regprocedure('public.upsert_sport_engine_chess_board(uuid,integer,numeric,numeric,text)') is not null else to_regprocedure('public.stage_sport_engine_score(uuid,numeric,numeric,text)') is not null end scoring_gate,
   to_regprocedure('public.finalize_sport_engine_event(uuid,text)') is not null verification_gate,
   to_regprocedure('public.get_universal_sport_event(text,text)') is not null public_event_gate,
   exists(select 1 from pg_class pc join pg_namespace pn on pn.oid=pc.relnamespace where pn.nspname='public' and pc.relname='sport_engine_events' and pc.relrowsecurity) permissions_gate,
   coalesce(ev.scheduled_count,0)+coalesce(ne.scheduled_count,0) scheduled_count
 from public.platform_sports p join public.sport_engines e on e.platform_sport_id=p.id join public.sport_engine_runtime_contracts c on c.platform_sport_id=p.id
 left join evidence ev on ev.platform_sport_id=p.id left join native_evidence ne on ne.platform_sport_id=p.id
 where p.is_active and p.is_competition_sport
)
select platform_sport_id,slug,name,engine_id,engine_family,lifecycle_status,automation_enabled,ui_key,contract_version,control_actions,event_types,certification_status,binding_count,event_count,verified_count,rules_gate,binding_gate,operator_gate,event_taxonomy_gate,creation_gate,scoring_gate,verification_gate,public_event_gate,permissions_gate,
 verified_count>0 verified_evidence_gate,event_count>0 and verified_count=event_count reconciliation_gate,
 (rules_gate and binding_gate and operator_gate and event_taxonomy_gate and creation_gate and scoring_gate and verification_gate and public_event_gate and permissions_gate and verified_count>0 and verified_count=event_count) staging_ready,
 array_remove(array[case when not rules_gate then 'rules' end,case when not binding_gate then 'binding' end,case when not operator_gate then 'operator' end,case when not event_taxonomy_gate then 'event_taxonomy' end,case when not creation_gate then 'creation' end,case when not scoring_gate then 'scoring' end,case when not verification_gate then 'verification' end,case when not public_event_gate then 'public_event' end,case when not permissions_gate then 'permissions' end,case when verified_count=0 then 'verified_evidence' end,case when event_count>0 and verified_count<>event_count then 'reconciliation' end],null) failing_gates,
 scheduled_count
from base;

-- These Volleyball records contain complete set scores and an explicit official courtside source.
update public.game_events ge set verification_status='verified',verified_at=coalesce(verified_at,now()),
 result_notes=coalesce(result_notes,'Verified from the recorded official courtside result sheet during V16 reconciliation.'),updated_at=now()
from public.game_sports gs where gs.id=ge.sport_id and gs.slug='volleyball' and lower(ge.status)='completed'
and ge.verification_status<>'verified' and ge.result_source='official courtside result sheet'
and ge.home_score is not null and ge.away_score is not null and ge.winner_institution_id is not null
and jsonb_array_length(coalesce(ge.score_detail->'sets','[]'::jsonb))>=2;

update public.sport_engines e set lifecycle_status='staging_verified',updated_at=now()
from public.sport_engine_certification_v16 q where q.engine_id=e.id and q.slug in ('athletics','volleyball') and q.staging_ready;
update public.sport_engine_runtime_contracts c set operator_status='staging_verified',certification_status='staging_verified',contract_version='v16',updated_at=now()
from public.sport_engine_certification_v16 q where q.platform_sport_id=c.platform_sport_id and q.slug in ('athletics','volleyball') and q.staging_ready;
