-- SKOR Universal Sports Engine V17
-- Global operating layer shared by every sport while keeping football authoritative.

alter table public.sport_engine_runtime_contracts
  add column if not exists discipline_schema jsonb not null default '{}'::jsonb,
  add column if not exists completion_schema jsonb not null default '{}'::jsonb,
  add column if not exists tie_break_schema jsonb not null default '[]'::jsonb,
  add column if not exists decision_methods jsonb not null default '[]'::jsonb,
  add column if not exists review_workflow jsonb not null default '{"protest":true,"appeal":true,"revision":true,"audit_log":true}'::jsonb,
  add column if not exists governing_body_code text,
  add column if not exists rules_effective_from date;

create table if not exists public.sport_engine_event_officials (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  event_id uuid not null references public.sport_engine_events(id) on delete cascade,
  official_id uuid,
  official_name text not null,
  role_code text not null,
  accreditation_code text,
  is_chief boolean not null default false,
  signed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,role_code,official_name)
);

create table if not exists public.sport_engine_event_actions (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  event_id uuid not null references public.sport_engine_events(id) on delete cascade,
  action_type text not null,
  participant_id text,
  team_id text,
  athlete_id text,
  unit_number integer,
  clock_value text,
  value numeric,
  secondary_value numeric,
  status text not null default 'confirmed' check(status in ('draft','confirmed','overturned','void')),
  detail jsonb not null default '{}'::jsonb,
  recorded_by uuid,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sport_engine_result_reviews (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  event_id uuid not null references public.sport_engine_events(id) on delete cascade,
  review_type text not null check(review_type in ('correction','protest','appeal','technical_review')),
  status text not null default 'open' check(status in ('open','under_review','upheld','rejected','withdrawn','resolved')),
  reason text not null,
  previous_result jsonb not null default '{}'::jsonb,
  proposed_result jsonb not null default '{}'::jsonb,
  decision text,
  submitted_by uuid,
  decided_by uuid,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_sport_event_officials_event on public.sport_engine_event_officials(event_id);
create index if not exists idx_sport_event_actions_event_time on public.sport_engine_event_actions(event_id,recorded_at);
create index if not exists idx_sport_result_reviews_event_status on public.sport_engine_result_reviews(event_id,status);

alter table public.sport_engine_event_officials enable row level security;
alter table public.sport_engine_event_actions enable row level security;
alter table public.sport_engine_result_reviews enable row level security;

drop policy if exists sport_event_officials_public_read on public.sport_engine_event_officials;
create policy sport_event_officials_public_read on public.sport_engine_event_officials for select to public
using (exists(select 1 from public.sport_engine_bindings b where b.id=binding_id and b.status='active'));
drop policy if exists sport_event_officials_manager_write on public.sport_engine_event_officials;
create policy sport_event_officials_manager_write on public.sport_engine_event_officials for all to authenticated
using(private.can_manage_sport_binding(binding_id)) with check(private.can_manage_sport_binding(binding_id));

drop policy if exists sport_event_actions_public_read on public.sport_engine_event_actions;
create policy sport_event_actions_public_read on public.sport_engine_event_actions for select to public
using (status='confirmed' and exists(select 1 from public.sport_engine_bindings b where b.id=binding_id and b.status='active'));
drop policy if exists sport_event_actions_manager_write on public.sport_engine_event_actions;
create policy sport_event_actions_manager_write on public.sport_engine_event_actions for all to authenticated
using(private.can_manage_sport_binding(binding_id)) with check(private.can_manage_sport_binding(binding_id));

drop policy if exists sport_result_reviews_manager_access on public.sport_engine_result_reviews;
create policy sport_result_reviews_manager_access on public.sport_engine_result_reviews for all to authenticated
using(private.can_manage_sport_binding(binding_id)) with check(private.can_manage_sport_binding(binding_id));

grant select on public.sport_engine_event_officials,public.sport_engine_event_actions to anon,authenticated;
grant insert,update,delete on public.sport_engine_event_officials,public.sport_engine_event_actions to authenticated;
grant select,insert,update,delete on public.sport_engine_result_reviews to authenticated;

create or replace function public.assign_sport_engine_official(
 p_event_id uuid,p_official_name text,p_role_code text,p_official_id uuid default null,
 p_accreditation_code text default null,p_is_chief boolean default false,p_metadata jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; allowed boolean;
begin
 select * into e from public.sport_engine_events where id=p_event_id;
 if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 select exists(select 1 from public.sport_engine_runtime_contracts c
   where c.platform_sport_id=e.platform_sport_id
   and c.officials_schema ? p_role_code) into allowed;
 if not allowed then raise exception 'Official role % is not allowed by this sport contract',p_role_code; end if;
 insert into public.sport_engine_event_officials(binding_id,event_id,official_id,official_name,role_code,accreditation_code,is_chief,metadata)
 values(e.binding_id,e.id,p_official_id,trim(p_official_name),p_role_code,p_accreditation_code,coalesce(p_is_chief,false),coalesce(p_metadata,'{}'::jsonb))
 on conflict(event_id,role_code,official_name) do update set official_id=excluded.official_id,
 accreditation_code=excluded.accreditation_code,is_chief=excluded.is_chief,metadata=excluded.metadata,updated_at=now();
 return jsonb_build_object('success',true,'event_id',e.id,'role',p_role_code);
end $$;

create or replace function public.record_sport_engine_action(
 p_event_id uuid,p_action_type text,p_participant_id text default null,p_team_id text default null,
 p_athlete_id text default null,p_unit_number integer default null,p_clock_value text default null,
 p_value numeric default null,p_secondary_value numeric default null,p_detail jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; c public.sport_engine_runtime_contracts%rowtype; action_id uuid;
begin
 select * into e from public.sport_engine_events where id=p_event_id;
 if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 select * into c from public.sport_engine_runtime_contracts where platform_sport_id=e.platform_sport_id;
 if not (coalesce(c.event_types,'[]'::jsonb) ? p_action_type) then
   raise exception 'Action % is not allowed by the % contract',p_action_type,c.sport_slug;
 end if;
 insert into public.sport_engine_event_actions(binding_id,event_id,action_type,participant_id,team_id,athlete_id,unit_number,clock_value,value,secondary_value,detail,recorded_by)
 values(e.binding_id,e.id,p_action_type,p_participant_id,p_team_id,p_athlete_id,p_unit_number,p_clock_value,p_value,p_secondary_value,coalesce(p_detail,'{}'::jsonb),auth.uid())
 returning id into action_id;
 return jsonb_build_object('success',true,'action_id',action_id,'event_id',e.id);
end $$;

create or replace function public.submit_sport_engine_result_review(
 p_event_id uuid,p_review_type text,p_reason text,p_proposed_result jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; review_id uuid;
begin
 select * into e from public.sport_engine_events where id=p_event_id;
 if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 if p_review_type not in ('correction','protest','appeal','technical_review') then raise exception 'Unsupported review type'; end if;
 insert into public.sport_engine_result_reviews(binding_id,event_id,review_type,reason,previous_result,proposed_result,submitted_by)
 values(e.binding_id,e.id,p_review_type,trim(p_reason),jsonb_build_object('home_score',e.home_score,'away_score',e.away_score,'winner_participant_id',e.winner_participant_id,'verification_status',e.verification_status),coalesce(p_proposed_result,'{}'::jsonb),auth.uid())
 returning id into review_id;
 return jsonb_build_object('success',true,'review_id',review_id);
end $$;

revoke all on function public.assign_sport_engine_official(uuid,text,text,uuid,text,boolean,jsonb) from public,anon;
revoke all on function public.record_sport_engine_action(uuid,text,text,text,text,integer,text,numeric,numeric,jsonb) from public,anon;
revoke all on function public.submit_sport_engine_result_review(uuid,text,text,jsonb) from public,anon;
grant execute on function public.assign_sport_engine_official(uuid,text,text,uuid,text,boolean,jsonb) to authenticated;
grant execute on function public.record_sport_engine_action(uuid,text,text,text,text,integer,text,numeric,numeric,jsonb) to authenticated;
grant execute on function public.submit_sport_engine_result_review(uuid,text,text,jsonb) to authenticated;

-- Family-level operator contracts. Competition profiles may override configurable rules.
update public.sport_engine_runtime_contracts c set
 control_actions=case
  when c.engine_family in ('performance','judged_performance') then '["create_event","seed_heats","record_attempt","apply_penalty","rank","qualify","verify","correct","protest"]'::jsonb
  when c.engine_family='combat_bracket' then '["create_bout","start_round","record_score","record_penalty","record_stoppage","declare_decision","advance","verify","correct","protest"]'::jsonb
  when c.engine_family='leaderboard_points' then '["create_round","record_placement","record_eliminations","apply_bonus","apply_penalty","rank","qualify","verify","correct"]'::jsonb
  when c.engine_family in ('set_match','series_match','frame_match') then '["create_match","start_unit","record_point","record_unit","timeout","substitution","technical_decision","verify","advance","correct","protest"]'::jsonb
  when c.engine_family='board_match' then '["create_pairing","start_clock","record_board_result","forfeit","aggregate","verify","advance","correct","protest"]'::jsonb
  else '["create_match","start_period","record_score","record_incident","timeout","substitution","technical_decision","verify","advance","correct","protest"]'::jsonb end,
 event_types=case
  when c.sport_slug='futsal' then '["goal","own_goal","assist","foul","accumulated_foul","yellow_card","red_card","timeout","substitution","penalty","shootout_score"]'::jsonb
  when c.sport_slug='handball' then '["goal","assist","save","seven_metre_goal","seven_metre_miss","warning","two_minute_suspension","red_card","blue_card","timeout","turnover"]'::jsonb
  when c.sport_slug='hockey' then '["goal","assist","penalty_corner","penalty_stroke","green_card","yellow_card","red_card","shootout_score","substitution"]'::jsonb
  when c.sport_slug='rugby' then '["try","conversion","penalty_goal","drop_goal","yellow_card","red_card","substitution","sin_bin","tmo_decision"]'::jsonb
  when c.sport_slug in ('basketball','basketball-3x3') then '["one_point","two_point","three_point","free_throw","foul","technical_foul","unsportsmanlike_foul","timeout","substitution","rebound","assist","steal","block","turnover"]'::jsonb
  when c.sport_slug='cricket' then '["run","four","six","wicket","wide","no_ball","bye","leg_bye","over_complete","review","innings_complete","super_over"]'::jsonb
  when c.sport_slug='baseball-softball' then '["ball","strike","hit","run","out","error","walk","home_run","inning_complete","pitching_change"]'::jsonb
  when c.engine_family='combat_bracket' then '["score","penalty","warning","knockdown","stoppage","medical_review","decision","disqualification","walkover"]'::jsonb
  when c.engine_family in ('performance','judged_performance') then '["attempt","valid_mark","foul_attempt","penalty","record","qualification","disqualification","withdrawal"]'::jsonb
  when c.engine_family='leaderboard_points' then '["placement","elimination","bonus","penalty","round_complete","qualification"]'::jsonb
  when c.engine_family in ('set_match','series_match','frame_match') then '["point","unit_won","timeout","substitution","penalty","injury","retirement","walkover"]'::jsonb
  when c.engine_family='board_match' then '["move_clock","win","draw","resignation","time_forfeit","illegal_move","bye","forfeit"]'::jsonb
  else '["score","penalty","timeout","substitution","technical_decision"]'::jsonb end,
 discipline_schema=jsonb_build_object('variant_required',coalesce((select (r.rules->>'variant_required')::boolean from public.sport_rule_profiles r where r.platform_sport_id=c.platform_sport_id and r.status='active' order by (r.slug='platform-default') desc limit 1),false),'category_supported',true,'gender_supported',true,'age_class_supported',true,'classification_supported',true),
 completion_schema=jsonb_build_object('official_verification',true,'officials_required',true,'result_source_required',true,'winner_or_classification_required',true,'unresolved_review_blocks_finalization',true),
 tie_break_schema=coalesce((select r.qualification_rule->'rank_by' from public.sport_rule_profiles r where r.platform_sport_id=c.platform_sport_id and r.status='active' order by (r.slug='platform-default') desc limit 1),'[]'::jsonb),
 decision_methods=case
  when c.engine_family='combat_bracket' then '["points","technical_superiority","stoppage","submission","fall","disqualification","walkover","no_contest"]'::jsonb
  when c.engine_family in ('performance','judged_performance','leaderboard_points') then '["ranking","qualification_standard","judges_score","technical_decision"]'::jsonb
  else '["regulation","overtime","extra_time","shootout","tie_break","forfeit","walkover","technical_decision","abandoned","no_result"]'::jsonb end,
 governing_body_code=(select r.federation_code from public.sport_rule_profiles r where r.platform_sport_id=c.platform_sport_id and r.status='active' order by (r.slug='platform-default') desc limit 1),
 rules_effective_from=(select r.effective_from from public.sport_rule_profiles r where r.platform_sport_id=c.platform_sport_id and r.status='active' order by (r.slug='platform-default') desc limit 1),
 contract_version='v17',
 operator_status=case when c.sport_slug='football' then c.operator_status when c.operator_status in ('staging_verified','production_verified') then c.operator_status else 'operator_testing' end,
 certification_status=case when c.sport_slug='football' then c.certification_status when c.certification_status in ('staging_verified','production_verified') then c.certification_status else 'operator_testing' end,
 updated_at=now();

update public.sport_engines e set lifecycle_status='operator_partial',version='v17',updated_at=now()
from public.platform_sports p where p.id=e.platform_sport_id and p.is_active and p.is_competition_sport
and p.slug not in ('football','basketball','volleyball','tennis','table-tennis','athletics','badminton','chess','ayo','taekwondo','other')
and e.lifecycle_status in ('profile_ready','ready','adapter_ready');

-- The platform owner confirmed these corrected Basketball results.
update public.game_events ge set verification_status='verified',verified_at=coalesce(verified_at,now()),
 result_source=coalesce(result_source,'SKOR platform owner confirmed corrected result'),
 result_notes=coalesce(result_notes,'Corrected Basketball result confirmed by the SKOR platform owner during V17 reconciliation.'),
 updated_at=now()
from public.game_sports gs where gs.id=ge.sport_id and gs.slug='basketball'
and ge.id in ('5442f5e9-15c9-45ec-b727-44c44686de84','2123928d-67b7-4f79-aba1-fbd532b8f3cf')
and lower(ge.status)='completed' and ge.home_score is not null and ge.away_score is not null and ge.winner_institution_id is not null;

update public.sport_engines e set lifecycle_status='staging_verified',version='v17',updated_at=now()
from public.sport_engine_certification_v16 q where q.engine_id=e.id and q.slug='basketball' and q.staging_ready;
update public.sport_engine_runtime_contracts c set operator_status='staging_verified',certification_status='staging_verified',contract_version='v17',updated_at=now()
from public.sport_engine_certification_v16 q where q.platform_sport_id=c.platform_sport_id and q.slug='basketball' and q.staging_ready;

create or replace view public.sport_engine_global_readiness_v17
with (security_invoker=true) as
select p.id platform_sport_id,p.slug,p.name,e.engine_family,e.lifecycle_status,c.operator_status,c.certification_status,c.contract_version,
 r.source_authority,r.federation_code,r.version rule_version,r.effective_from,
 jsonb_array_length(c.control_actions)>0 operator_contract_ready,
 jsonb_array_length(c.event_types)>0 event_taxonomy_ready,
 jsonb_array_length(c.officials_schema)>0 officials_ready,
 c.completion_schema ? 'official_verification' completion_ready,
 c.review_workflow ? 'protest' and c.review_workflow ? 'revision' review_ready,
 to_regprocedure('public.record_sport_engine_action(uuid,text,text,text,text,integer,text,numeric,numeric,jsonb)') is not null action_api_ready,
 to_regprocedure('public.assign_sport_engine_official(uuid,text,text,uuid,text,boolean,jsonb)') is not null officials_api_ready,
 to_regprocedure('public.submit_sport_engine_result_review(uuid,text,text,jsonb)') is not null review_api_ready,
 case when e.lifecycle_status='production_verified' then 'production_verified'
      when e.lifecycle_status='staging_verified' then 'staging_verified'
      else 'operator_testing' end readiness_stage
from public.platform_sports p
join public.sport_engines e on e.platform_sport_id=p.id
join public.sport_engine_runtime_contracts c on c.platform_sport_id=p.id
left join lateral (select * from public.sport_rule_profiles x where x.platform_sport_id=p.id and x.status='active' order by (x.slug='platform-default') desc,x.updated_at desc limit 1) r on true
where p.is_active and p.is_competition_sport;

grant select on public.sport_engine_global_readiness_v17 to anon,authenticated;

comment on view public.sport_engine_global_readiness_v17 is 'V17 capability and truthful maturity matrix. Operator testing does not imply production verification.';
comment on table public.sport_engine_event_actions is 'Sport-specific event ledger validated against each runtime contract event taxonomy.';
comment on table public.sport_engine_result_reviews is 'Private correction, protest, appeal and technical review workflow for verified sport results.';
