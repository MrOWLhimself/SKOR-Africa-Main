-- SKOR Universal Sports Engine V15
-- Standard operating contracts and a public event-centre API for every sport family.

alter table public.sport_engine_runtime_contracts
  add column if not exists format_model text not null default 'competition',
  add column if not exists clock_model text not null default 'none',
  add column if not exists progression_model text not null default 'manual_verified',
  add column if not exists result_schema jsonb not null default '{}'::jsonb,
  add column if not exists officials_schema jsonb not null default '[]'::jsonb,
  add column if not exists statistics_schema jsonb not null default '[]'::jsonb,
  add column if not exists event_center_sections jsonb not null default '["summary","result","timeline"]'::jsonb,
  add column if not exists standard_authority text,
  add column if not exists certification_status text not null default 'contract_ready';

-- Family defaults provide complete operator and public-display contracts.
update public.sport_engine_runtime_contracts c set
 format_model=case
   when c.engine_family in ('performance','judged_performance') then 'qualification_final'
   when c.engine_family in ('combat_bracket') then 'category_knockout'
   when c.engine_family in ('leaderboard_points') then 'round_leaderboard'
   when c.engine_family in ('set_match','series_match','frame_match','board_match') then 'group_or_knockout'
   else 'league_or_knockout' end,
 clock_model=case
   when c.sport_slug in ('football','futsal','basketball','basketball-3x3','handball','hockey','rugby') then 'period_clock'
   when c.sport_slug in ('boxing','taekwondo','karate','wrestling') then 'round_clock'
   when c.sport_slug in ('chess','scrabble','ayo') then 'player_clock'
   else 'none' end,
 progression_model=case
   when c.engine_family in ('performance','judged_performance') then 'rank_then_qualify'
   when c.engine_family='leaderboard_points' then 'aggregate_then_rank'
   when c.engine_family='table_points' then 'table_then_qualify'
   else 'verified_winner_advances' end,
 result_schema=jsonb_build_object(
   'model',c.scoring_model,'unit',c.event_unit,'direction',c.result_direction,
   'requires_verification',true,'supports_protest',true,'supports_revision',true
 ),
 officials_schema=case
   when c.engine_family in ('performance','judged_performance') then '["chief_judge","judges","recorder","technical_delegate"]'::jsonb
   when c.engine_family='combat_bracket' then '["referee","judges","technical_delegate","medical_officer"]'::jsonb
   when c.sport_slug in ('football','futsal','rugby','hockey','handball') then '["referee","assistant_officials","match_commissioner"]'::jsonb
   else '["chief_official","scorekeeper","technical_delegate"]'::jsonb end,
 statistics_schema=case
   when c.engine_family in ('performance','judged_performance') then '["attempts","rank","qualification","record_status"]'::jsonb
   when c.engine_family in ('set_match','series_match','frame_match') then '["units_won","units_lost","points_for","points_against"]'::jsonb
   when c.engine_family='combat_bracket' then '["round_scores","penalties","decision_method"]'::jsonb
   when c.engine_family='leaderboard_points' then '["placement","eliminations","bonus","penalties","total"]'::jsonb
   else '["score_for","score_against","incidents","discipline"]'::jsonb end,
 event_center_sections='["summary","participants","result","timeline","statistics","officials","verification"]'::jsonb,
 contract_version='v15',updated_at=now();

-- Named standards are references, not claims of federation certification.
update public.sport_engine_runtime_contracts c set standard_authority=r.source_authority
from public.sport_rule_profiles r
where r.platform_sport_id=c.platform_sport_id and r.slug='platform-default' and r.status='active';

update public.sport_engine_runtime_contracts
set certification_status=case
  when sport_slug='football' then 'production_verified'
  when operator_status in ('staging_verified','production_verified') then operator_status
  when operator_status='operator_partial' then 'operator_testing'
  else 'contract_ready' end;

create or replace function public.get_universal_sport_event(p_source_type text,p_source_id text)
returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce((
   select jsonb_build_object(
     'event',to_jsonb(u),
     'contract',to_jsonb(c),
     'engine',jsonb_build_object('key',e.engine_key,'family',e.engine_family,'version',e.version,'status',e.lifecycle_status,'capabilities',e.capabilities),
     'rule_profile',case when r.id is null then null else jsonb_build_object(
       'name',r.name,'source_authority',r.source_authority,'version',r.version,
       'competition_format',r.competition_format,'scoring_mode',r.scoring_mode,
       'rules',r.rules,'qualification_rule',r.qualification_rule) end,
     'units',case when u.source_type='native_event' then coalesce((select jsonb_agg(to_jsonb(x) order by x.unit_number) from public.sport_engine_event_units x where x.event_id=u.source_id::uuid),'[]'::jsonb) else '[]'::jsonb end,
     'performances',case when u.source_type='native_event' then coalesce((select jsonb_agg(to_jsonb(x) order by x.rank nulls last,x.participant_name) from public.sport_engine_performances x where x.event_id=u.source_id::uuid),'[]'::jsonb) else '[]'::jsonb end,
     'leaderboard',case when u.source_type='native_event' then coalesce((select jsonb_agg(to_jsonb(x) order by x.round_number,x.total_points desc) from public.sport_engine_leaderboard_entries x where x.event_id=u.source_id::uuid),'[]'::jsonb) else '[]'::jsonb end
   )
   from public.universal_sport_events_v14 u
   join public.sport_engine_runtime_contracts c on c.platform_sport_id=u.platform_sport_id
   join public.sport_engines e on e.platform_sport_id=u.platform_sport_id
   left join public.sport_engine_bindings b on b.id=u.binding_id
   left join public.sport_rule_profiles r on r.id=b.rule_profile_id
   where u.source_type=p_source_type and u.source_id=p_source_id limit 1
 ),'{}'::jsonb)
$$;
revoke all on function public.get_universal_sport_event(text,text) from public;
grant execute on function public.get_universal_sport_event(text,text) to anon,authenticated;

create or replace function public.get_sport_engine_standards_matrix()
returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'sport_slug',c.sport_slug,'sport_name',p.name,'engine_family',c.engine_family,
   'format_model',c.format_model,'scoring_model',c.scoring_model,'event_unit',c.event_unit,
   'clock_model',c.clock_model,'progression_model',c.progression_model,
   'participant_mode',c.participant_mode,'operator_status',c.operator_status,
   'certification_status',c.certification_status,'standard_authority',c.standard_authority,
   'source_adapter',c.source_adapter,'contract_version',c.contract_version
 ) order by p.display_order),'[]'::jsonb)
 from public.sport_engine_runtime_contracts c
 join public.platform_sports p on p.id=c.platform_sport_id
 where p.is_active and p.is_competition_sport
$$;
revoke all on function public.get_sport_engine_standards_matrix() from public;
grant execute on function public.get_sport_engine_standards_matrix() to anon,authenticated;

comment on function public.get_universal_sport_event is 'Public event-centre payload using the authoritative source adapter and the sport V15 operating contract.';
comment on function public.get_sport_engine_standards_matrix is 'Truthful readiness matrix. Contract-ready and operator-testing do not imply federation certification.';
