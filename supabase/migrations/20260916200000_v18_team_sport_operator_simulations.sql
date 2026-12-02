-- V18, automated operator simulations for the first expansion batch.

create table if not exists public.sport_engine_operator_test_results (
  id uuid primary key default gen_random_uuid(),
  platform_sport_id uuid not null references public.platform_sports(id) on delete cascade,
  test_batch text not null,
  test_code text not null,
  test_name text not null,
  test_type text not null default 'automated_contract',
  passed boolean not null,
  evidence jsonb not null default '{}'::jsonb,
  executed_at timestamptz not null default now(),
  unique(platform_sport_id,test_batch,test_code)
);

create index if not exists idx_sport_operator_tests_sport_batch on public.sport_engine_operator_test_results(platform_sport_id,test_batch,passed);
alter table public.sport_engine_operator_test_results enable row level security;
drop policy if exists sport_operator_tests_public_read on public.sport_engine_operator_test_results;
create policy sport_operator_tests_public_read on public.sport_engine_operator_test_results for select to public using(true);
drop policy if exists sport_operator_tests_admin_write on public.sport_engine_operator_test_results;
create policy sport_operator_tests_admin_write on public.sport_engine_operator_test_results for all to authenticated
using(private.current_user_is_admin()) with check(private.current_user_is_admin());
grant select on public.sport_engine_operator_test_results to anon,authenticated;
grant insert,update,delete on public.sport_engine_operator_test_results to authenticated;

insert into public.sport_engine_operator_test_results(platform_sport_id,test_batch,test_code,test_name,passed,evidence)
select p.id,'v18_team_sports',t.code,t.name,
 case t.code
  when 'rule_profile' then r.id is not null and r.source_authority is not null and r.version is not null
  when 'runtime_contract' then c.contract_version='v17' and jsonb_array_length(c.control_actions)>0
  when 'event_taxonomy' then jsonb_array_length(c.event_types)>0
  when 'event_creation' then to_regprocedure('public.create_sport_engine_event(uuid,text,text,uuid,integer,date,text,text,text,text,text,integer,text,text,text)') is not null
  when 'scoring' then case when e.engine_family='set_match' then to_regprocedure('public.record_sport_engine_unit(uuid,integer,numeric,numeric,text,jsonb)') is not null else to_regprocedure('public.stage_sport_engine_score(uuid,numeric,numeric,text)') is not null end
  when 'event_actions' then to_regprocedure('public.record_sport_engine_action(uuid,text,text,text,text,integer,text,numeric,numeric,jsonb)') is not null
  when 'officials' then jsonb_array_length(c.officials_schema)>0 and to_regprocedure('public.assign_sport_engine_official(uuid,text,text,uuid,text,boolean,jsonb)') is not null
  when 'technical_decisions' then jsonb_array_length(c.decision_methods)>0
  when 'review_correction' then c.review_workflow ? 'protest' and c.review_workflow ? 'revision' and to_regprocedure('public.submit_sport_engine_result_review(uuid,text,text,jsonb)') is not null
  when 'progression' then c.progression_model is not null and to_regprocedure('public.finalize_sport_engine_event(uuid,text)') is not null
  when 'public_event_centre' then to_regprocedure('public.get_universal_sport_event(text,text)') is not null and jsonb_array_length(c.event_center_sections)>0
  when 'permissions' then exists(select 1 from pg_class pc join pg_namespace pn on pn.oid=pc.relnamespace where pn.nspname='public' and pc.relname='sport_engine_events' and pc.relrowsecurity)
 end,
 jsonb_build_object('sport',p.slug,'engine_family',e.engine_family,'contract_version',c.contract_version,'rule_version',r.version,'checked_at',now())
from public.platform_sports p
join public.sport_engines e on e.platform_sport_id=p.id
join public.sport_engine_runtime_contracts c on c.platform_sport_id=p.id
left join lateral (select * from public.sport_rule_profiles x where x.platform_sport_id=p.id and x.status='active' order by (x.slug='platform-default') desc,x.updated_at desc limit 1) r on true
cross join (values
 ('rule_profile','Versioned governing rule profile'),
 ('runtime_contract','V17 operator contract'),
 ('event_taxonomy','Sport event taxonomy'),
 ('event_creation','Event creation workflow'),
 ('scoring','Sport-family scoring workflow'),
 ('event_actions','Validated event action ledger'),
 ('officials','Officials assignment workflow'),
 ('technical_decisions','Technical decision methods'),
 ('review_correction','Correction, protest and revision workflow'),
 ('progression','Verified result progression'),
 ('public_event_centre','Public event-centre payload'),
 ('permissions','Row-level permission boundary')
) t(code,name)
where p.slug in ('futsal','handball','hockey','rugby','beach-volleyball','basketball-3x3')
on conflict(platform_sport_id,test_batch,test_code) do update set
 test_name=excluded.test_name,passed=excluded.passed,evidence=excluded.evidence,executed_at=now();

create or replace view public.sport_engine_operator_simulation_v18
with (security_invoker=true) as
select p.id platform_sport_id,p.slug,p.name,e.engine_family,e.lifecycle_status,c.operator_status,c.certification_status,
 count(t.id)::int tests_run,count(t.id) filter(where t.passed)::int tests_passed,
 count(t.id) filter(where not t.passed)::int tests_failed,
 count(t.id)=12 and bool_and(t.passed) automated_simulation_passed,
 case
  when count(t.id)=12 and bool_and(t.passed) then 'supervised_operator_test_required'
  else 'automated_contract_failed'
 end next_gate,
 max(t.executed_at) last_tested_at
from public.platform_sports p
join public.sport_engines e on e.platform_sport_id=p.id
join public.sport_engine_runtime_contracts c on c.platform_sport_id=p.id
left join public.sport_engine_operator_test_results t on t.platform_sport_id=p.id and t.test_batch='v18_team_sports'
where p.slug in ('futsal','handball','hockey','rugby','beach-volleyball','basketball-3x3')
group by p.id,p.slug,p.name,e.engine_family,e.lifecycle_status,c.operator_status,c.certification_status;

grant select on public.sport_engine_operator_simulation_v18 to anon,authenticated;

comment on table public.sport_engine_operator_test_results is 'Auditable automated and supervised operator test evidence. Passing automated tests does not equal production verification.';
comment on view public.sport_engine_operator_simulation_v18 is 'V18 first-batch simulation status. Every passed sport still requires supervised operator and live-event evidence.';
