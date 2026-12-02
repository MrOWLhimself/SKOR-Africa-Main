-- SKOR Sport Engine Standards V12
-- Completes the remaining catalog engines and installs standards-based rule profiles.

create table if not exists public.sport_engine_performances (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  event_id uuid not null references public.sport_engine_events(id) on delete cascade,
  participant_id text not null,
  participant_name text,
  attempt_number integer not null default 1,
  primary_value numeric,
  secondary_value numeric,
  tertiary_value numeric,
  result_text text,
  status_code text not null default 'OK',
  rank integer,
  qualified boolean not null default false,
  detail jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  verified_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,participant_id,attempt_number)
);

create table if not exists public.sport_engine_leaderboard_entries (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  event_id uuid not null references public.sport_engine_events(id) on delete cascade,
  round_number integer not null,
  participant_id text not null,
  participant_name text,
  placement integer,
  eliminations numeric not null default 0,
  placement_points numeric not null default 0,
  bonus_points numeric not null default 0,
  penalty_points numeric not null default 0,
  total_points numeric generated always as (placement_points + eliminations + bonus_points - penalty_points) stored,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,round_number,participant_id)
);

alter table public.sport_engine_performances enable row level security;
alter table public.sport_engine_leaderboard_entries enable row level security;
drop policy if exists sport_engine_performances_public_read on public.sport_engine_performances;
create policy sport_engine_performances_public_read on public.sport_engine_performances for select to public using (exists(select 1 from public.sport_engine_bindings b where b.id=binding_id and b.status='active'));
drop policy if exists sport_engine_performances_manager_write on public.sport_engine_performances;
create policy sport_engine_performances_manager_write on public.sport_engine_performances for all to authenticated using(private.can_manage_sport_binding(binding_id)) with check(private.can_manage_sport_binding(binding_id));
drop policy if exists sport_engine_leaderboard_public_read on public.sport_engine_leaderboard_entries;
create policy sport_engine_leaderboard_public_read on public.sport_engine_leaderboard_entries for select to public using (exists(select 1 from public.sport_engine_bindings b where b.id=binding_id and b.status='active'));
drop policy if exists sport_engine_leaderboard_manager_write on public.sport_engine_leaderboard_entries;
create policy sport_engine_leaderboard_manager_write on public.sport_engine_leaderboard_entries for all to authenticated using(private.can_manage_sport_binding(binding_id)) with check(private.can_manage_sport_binding(binding_id));
grant select on public.sport_engine_performances,public.sport_engine_leaderboard_entries to anon,authenticated;
grant insert,update,delete on public.sport_engine_performances,public.sport_engine_leaderboard_entries to authenticated;

create or replace function public.record_sport_engine_performance(
 p_event_id uuid,p_participant_id text,p_participant_name text,p_attempt_number integer,
 p_primary_value numeric,p_secondary_value numeric default null,p_tertiary_value numeric default null,
 p_result_text text default null,p_status_code text default 'OK',p_detail jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; b public.sport_engine_bindings%rowtype; r public.sport_rule_profiles%rowtype; direction text; valid_codes text[]; ranked_count integer;
begin
 select * into e from public.sport_engine_events where id=p_event_id; if not found then raise exception 'Event not found'; end if;
 select * into b from public.sport_engine_bindings where id=e.binding_id; if not private.can_manage_sport_binding(b.id) then raise exception 'Sport engine management access required'; end if;
 select * into r from public.sport_rule_profiles where id=b.rule_profile_id;
 valid_codes:=array(select jsonb_array_elements_text(coalesce(r.rules->'status_codes','["OK","DNS","DNF","DQ","NM"]'::jsonb)));
 if not (upper(coalesce(p_status_code,'OK'))=any(valid_codes)) then raise exception 'Unsupported result status'; end if;
 insert into public.sport_engine_performances(binding_id,event_id,participant_id,participant_name,attempt_number,primary_value,secondary_value,tertiary_value,result_text,status_code,detail)
 values(b.id,e.id,p_participant_id,p_participant_name,greatest(coalesce(p_attempt_number,1),1),p_primary_value,p_secondary_value,p_tertiary_value,p_result_text,upper(coalesce(p_status_code,'OK')),coalesce(p_detail,'{}'::jsonb))
 on conflict(event_id,participant_id,attempt_number) do update set participant_name=excluded.participant_name,primary_value=excluded.primary_value,secondary_value=excluded.secondary_value,tertiary_value=excluded.tertiary_value,result_text=excluded.result_text,status_code=excluded.status_code,detail=excluded.detail,updated_at=now();
 direction:=coalesce(r.rules->>'ranking_direction','asc');
 if direction='desc' then
  with x as (select id,row_number() over(order by case when status_code='OK' then 0 else 1 end,primary_value desc nulls last,secondary_value desc nulls last) pos from public.sport_engine_performances where event_id=e.id)
  update public.sport_engine_performances p set rank=x.pos from x where p.id=x.id;
 else
  with x as (select id,row_number() over(order by case when status_code='OK' then 0 else 1 end,primary_value asc nulls last,secondary_value asc nulls last) pos from public.sport_engine_performances where event_id=e.id)
  update public.sport_engine_performances p set rank=x.pos from x where p.id=x.id;
 end if;
 select count(*) into ranked_count from public.sport_engine_performances where event_id=e.id;
 return jsonb_build_object('success',true,'event_id',e.id,'ranked',ranked_count,'direction',direction);
end $$;
grant execute on function public.record_sport_engine_performance(uuid,text,text,integer,numeric,numeric,numeric,text,text,jsonb) to authenticated;

create or replace function public.record_sport_engine_leaderboard_round(
 p_event_id uuid,p_round_number integer,p_participant_id text,p_participant_name text,
 p_placement integer,p_eliminations numeric default 0,p_bonus_points numeric default 0,p_penalty_points numeric default 0,p_detail jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; b public.sport_engine_bindings%rowtype; r public.sport_rule_profiles%rowtype; pp numeric:=0; placement_table jsonb; aggregate_total numeric;
begin
 select * into e from public.sport_engine_events where id=p_event_id; if not found then raise exception 'Event not found'; end if;
 select * into b from public.sport_engine_bindings where id=e.binding_id; if not private.can_manage_sport_binding(b.id) then raise exception 'Sport engine management access required'; end if;
 select * into r from public.sport_rule_profiles where id=b.rule_profile_id;
 placement_table:=coalesce(r.rules->'placement_points','{}'::jsonb);
 pp:=coalesce((placement_table->>p_placement::text)::numeric,0);
 insert into public.sport_engine_leaderboard_entries(binding_id,event_id,round_number,participant_id,participant_name,placement,eliminations,placement_points,bonus_points,penalty_points,detail)
 values(b.id,e.id,greatest(p_round_number,1),p_participant_id,p_participant_name,p_placement,coalesce(p_eliminations,0)*coalesce((r.rules->>'points_per_elimination')::numeric,1),pp,coalesce(p_bonus_points,0),coalesce(p_penalty_points,0),coalesce(p_detail,'{}'::jsonb))
 on conflict(event_id,round_number,participant_id) do update set participant_name=excluded.participant_name,placement=excluded.placement,eliminations=excluded.eliminations,placement_points=excluded.placement_points,bonus_points=excluded.bonus_points,penalty_points=excluded.penalty_points,detail=excluded.detail,updated_at=now();
 select sum(total_points) into aggregate_total from public.sport_engine_leaderboard_entries where event_id=e.id and participant_id=p_participant_id;
 return jsonb_build_object('success',true,'event_id',e.id,'participant_id',p_participant_id,'aggregate_points',coalesce(aggregate_total,0));
end $$;
grant execute on function public.record_sport_engine_leaderboard_round(uuid,integer,text,text,integer,numeric,numeric,numeric,jsonb) to authenticated;

-- Complete previously catalog-only esports engines.
update public.sport_engines e set engine_key=x.engine_key,engine_family=x.family,engine_type=x.engine_type,version='v12',lifecycle_status='ready',automation_enabled=true,supports_team=x.team,supports_individual=x.individual,supports_groups=x.groups,supports_knockout=x.knockout,supports_sets=x.sets,supports_timed_performance=false,supports_medals=true,capabilities=x.capabilities
from (values
 ('ea-sports-fc','ea-sports-fc-core','score_match','esports_football',true,true,true,true,true,'{"regulation_time":true,"extra_time":true,"penalty_shootout":true,"series":true,"disconnect_protocol":true,"lineup_lock":true}'::jsonb),
 ('free-fire','free-fire-core','leaderboard_points','battle_royale',true,true,false,false,false,'{"round_leaderboard":true,"placement_points":true,"elimination_points":true,"penalties":true,"aggregate_ranking":true}'::jsonb),
 ('moba','moba-core','series_match','moba_series',true,false,true,true,true,'{"draft":true,"map_wins":true,"best_of_series":true,"side_selection":true,"pause_protocol":true,"game_title_required":true}'::jsonb)
) x(slug,engine_key,family,engine_type,team,individual,groups,knockout,sets,capabilities)
join public.platform_sports p on p.slug=x.slug where e.platform_sport_id=p.id;

-- Promote v35 adapters after standards profiles and runtime support are installed.
update public.sport_engines e set version='v12',lifecycle_status='ready',automation_enabled=true,
 capabilities=coalesce(e.capabilities,'{}'::jsonb)||x.capabilities
from (values
 ('swimming','{"heats":true,"semifinals":true,"finals":true,"timed_results":true,"relay_events":true,"qualification":true,"records":true}'::jsonb),
 ('boxing','{"weight_categories":true,"round_scoring":true,"ten_point_must":true,"decision_methods":true,"medical_stoppage":true,"bracket_progression":true}'::jsonb),
 ('judo','{"weight_categories":true,"ippon":true,"waza_ari":true,"shido":true,"golden_score":true,"repechage":true}'::jsonb),
 ('karate','{"kata":true,"kumite":true,"weight_categories":true,"senshu":true,"penalties":true,"bracket_progression":true}'::jsonb),
 ('wrestling','{"freestyle":true,"greco_roman":true,"periods":true,"technical_superiority":true,"fall":true,"repechage":true}'::jsonb),
 ('hockey','{"quarters":true,"penalty_corner":true,"shootout":true,"cards":true,"group_tables":true}'::jsonb),
 ('rugby','{"variant_required":true,"tries":true,"conversions":true,"penalties":true,"drop_goals":true,"cards":true}'::jsonb),
 ('cricket','{"format_required":true,"innings":true,"overs":true,"wickets":true,"run_rate":true,"dl_s_method":true}'::jsonb),
 ('baseball-softball','{"variant_required":true,"innings":true,"runs_hits_errors":true,"extra_innings":true,"mercy_rule_configurable":true}'::jsonb),
 ('cycling','{"timed_results":true,"points_races":true,"laps":true,"time_trials":true,"status_codes":true}'::jsonb),
 ('weightlifting','{"snatch":true,"clean_and_jerk":true,"three_attempts":true,"best_lift":true,"total":true,"bodyweight_tiebreak":true}'::jsonb),
 ('archery','{"qualification_round":true,"set_system":true,"cumulative_score":true,"shoot_off":true,"team_events":true}'::jsonb),
 ('shooting','{"qualification":true,"finals":true,"decimal_scoring":true,"series":true,"shoot_off":true,"discipline_template_required":true}'::jsonb),
 ('gymnastics','{"difficulty_score":true,"execution_score":true,"penalties":true,"all_around":true,"team_total":true,"apparatus_finals":true}'::jsonb),
 ('rowing-canoe','{"heats":true,"repechage":true,"semifinals":true,"finals":true,"timed_results":true,"lane_draw":true}'::jsonb),
 ('beach-volleyball','{"best_of_three":true,"rally_scoring":true,"side_switches":true,"timeouts":true,"group_tables":true,"bracket_progression":true}'::jsonb),
 ('basketball-3x3','{"ten_minute_clock":true,"first_to_21":true,"twelve_second_shot_clock":true,"one_and_two_point_scoring":true,"overtime_first_to_two":true}'::jsonb),
 ('scrabble','{"game_points":true,"spread":true,"wins":true,"draws":true,"pairings":true,"tiebreaks":true}'::jsonb)
) x(slug,capabilities) join public.platform_sports p on p.slug=x.slug where e.platform_sport_id=p.id;

-- Standards-based reference defaults. Federation/publisher rules remain versioned and organizers can select a local profile.
insert into public.sport_rule_profiles(platform_sport_id,engine_id,slug,name,profile_type,source_authority,is_official,status,competition_format,scoring_mode,best_of_default,participant_mode,rules,qualification_rule,version,federation_code,source_url,effective_from,revision_notes)
select p.id,e.id,'platform-default',p.name||' Standard Reference','federation_reference',x.authority,false,'active',x.format,x.scoring,x.best_of,x.participant,x.rules,x.qualification,'v12',x.code,x.source,date '2026-01-01','Standards reference profile. Competition-specific regulations may override configurable fields.'
from (values
 ('ea-sports-fc','EA SPORTS / FIFAe','FIFAe','https://www.fifa.gg/','group_knockout','goals',1,'team','{"period_minutes":6,"match_legs":1,"draw_allowed_in_group":true,"extra_time_in_knockout":true,"penalty_shootout_in_knockout":true,"disconnect_review":true,"roster_lock":true}'::jsonb,'{"rank_by":["points","goal_difference","goals_for","head_to_head"],"points_win":3,"points_draw":1,"points_loss":0}'::jsonb),
 ('free-fire','Garena','FFWS','https://ff.garena.com/','leaderboard','aggregate_points',1,'team','{"rounds_configurable":true,"points_per_elimination":1,"placement_points":{"1":12,"2":9,"3":8,"4":7,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1},"tie_break":["booyahs","placement_points","eliminations","latest_round_placement"]}'::jsonb,'{"rank_by":["total_points","booyahs","placement_points","eliminations"]}'::jsonb),
 ('moba','Publisher-specific','MOBA','https://www.skor.africa/','group_knockout','map_wins',3,'team','{"game_title_required":true,"best_of_group":1,"best_of_playoff":3,"best_of_final":5,"draft_mode":true,"side_selection_rule_required":true,"pause_limit_configurable":true,"remake_protocol_required":true,"roster_lock":true}'::jsonb,'{"rank_by":["series_wins","map_difference","head_to_head","tiebreak_game"]}'::jsonb),
 ('swimming','World Aquatics','WA','https://www.worldaquatics.com/rules/competition-regulations','heats_finals','time',1,'athlete','{"ranking_direction":"asc","status_codes":["OK","DNS","DNF","DQ"],"timing_precision":0.01,"relay_takeover_validation":true,"stroke_and_distance_required":true}'::jsonb,'{"rank_by":["time"],"qualify_by":"place_then_time"}'::jsonb),
 ('boxing','World Boxing','WB','https://worldboxing.org/competition-rules/','category_knockout','judges_score',1,'athlete','{"rounds":3,"round_minutes":3,"rest_minutes":1,"judges":5,"ten_point_must":true,"result_methods":["WP","RSC","RSC-I","KO","ABD","DSQ","WO","NC"],"weight_category_required":true}'::jsonb,'{"winner_advances":true,"bronze_match":false}'::jsonb),
 ('judo','International Judo Federation','IJF','https://www.ijf.org/ijf/documents/5','category_knockout','combat_result',1,'athlete','{"contest_minutes":4,"golden_score":true,"ippon_ends_contest":true,"two_waza_ari_ippon":true,"shido_limit":3,"hansoku_make":true,"weight_category_required":true}'::jsonb,'{"winner_advances":true,"repechage":true,"two_bronze_medals":true}'::jsonb),
 ('karate','World Karate Federation','WKF','https://www.wkf.net/structure-statutes-rules','category_knockout','combat_points',1,'athlete','{"discipline_required":true,"kumite_duration_minutes":3,"scores":{"yuko":1,"waza_ari":2,"ippon":3},"senshu":true,"penalty_categories":true,"kata_judging":true,"weight_category_required_for_kumite":true}'::jsonb,'{"winner_advances":true,"repechage_configurable":true}'::jsonb),
 ('wrestling','United World Wrestling','UWW','https://uww.org/governance/regulations-olympic-wrestling','category_knockout','technical_points',1,'athlete','{"periods":2,"period_minutes":3,"break_seconds":30,"fall_ends_bout":true,"technical_superiority_freestyle":10,"technical_superiority_greco_roman":8,"style_required":true,"weight_category_required":true}'::jsonb,'{"winner_advances":true,"repechage":true,"two_bronze_medals":true}'::jsonb),
 ('hockey','International Hockey Federation','FIH','https://www.fih.hockey/about-fih/official-documents/rules-of-hockey','group_knockout','goals',1,'team','{"quarters":4,"quarter_minutes":15,"players_on_field":11,"green_yellow_red_cards":true,"penalty_corner":true,"shootout_in_knockout":true}'::jsonb,'{"points_win":3,"points_draw":1,"points_loss":0,"rank_by":["points","matches_won","goal_difference","goals_for","head_to_head"]}'::jsonb),
 ('rugby','World Rugby','WR','https://www.world.rugby/the-game/laws','group_knockout','points',1,'team','{"variant_required":true,"union_15":{"halves":2,"half_minutes":40,"players":15},"sevens":{"halves":2,"half_minutes":7,"players":7},"try_points":5,"conversion_points":2,"penalty_goal_points":3,"drop_goal_points":3,"yellow_red_cards":true}'::jsonb,'{"competition_points_configurable":true,"rank_by":["table_points","points_difference","tries_difference","points_for"]}'::jsonb),
 ('cricket','International Cricket Council','ICC','https://www.icc-cricket.com/about/cricket/rules-and-regulations/playing-conditions','league_knockout','runs_wickets',1,'team','{"format_required":true,"formats":{"T20":{"overs":20,"innings":1},"ODI":{"overs":50,"innings":1},"multi_day":{"innings":2}},"players":11,"balls_per_over":6,"super_over_configurable":true,"dls_for_interrupted_limited_overs":true}'::jsonb,'{"rank_by":["points","net_run_rate","head_to_head"],"result_types":["win","tie","no_result","abandoned"]}'::jsonb),
 ('baseball-softball','WBSC','WBSC','https://www.wbsc.org/en/organisation/governance/rules-and-regulations','group_knockout','runs',1,'team','{"variant_required":true,"baseball_innings":9,"softball_innings":7,"extra_innings":true,"three_outs_per_half_inning":true,"mercy_rule_configurable":true}'::jsonb,'{"rank_by":["wins","head_to_head","runs_allowed","run_difference"]}'::jsonb),
 ('cycling','Union Cycliste Internationale','UCI','https://www.uci.org/regulations/3MyLDDrwJCJJ0BGGOFzOat','discipline_specific','performance',1,'athlete','{"ranking_direction":"asc","discipline_required":true,"result_modes":["time","points","laps","place"],"status_codes":["OK","DNS","DNF","DSQ","OTL"],"photo_finish":true}'::jsonb,'{"rank_by_event_mode":true}'::jsonb),
 ('weightlifting','International Weightlifting Federation','IWF','https://iwf.sport/anti-doping/rules-documents/','category_final','total_weight',1,'athlete','{"ranking_direction":"desc","attempts_per_lift":3,"lifts":["snatch","clean_and_jerk"],"total_is_best_snatch_plus_best_clean_and_jerk":true,"no_total_without_valid_lift_in_both":true,"weight_category_required":true,"status_codes":["OK","NM","DNS","DQ"]}'::jsonb,'{"rank_by":["total","successful_attempt_order"],"medals_by_lift_configurable":true}'::jsonb),
 ('archery','World Archery','WA','https://www.worldarchery.sport/rulebook','qualification_knockout','score_sets',1,'athlete','{"ranking_direction":"desc","discipline_required":true,"qualification_arrows_outdoor_recurve":72,"set_points_win":2,"set_points_tie":1,"individual_recurve_first_to_set_points":6,"shoot_off":true,"team_events":true,"status_codes":["OK","DNS","DNF","DSQ"]}'::jsonb,'{"qualification_rank_by":["score","tens","xs"],"winner_advances":true}'::jsonb),
 ('shooting','International Shooting Sport Federation','ISSF','https://www.issf-sports.org/theissf/rules_and_regulations.ashx','qualification_final','score',1,'athlete','{"ranking_direction":"desc","discipline_template_required":true,"integer_and_decimal_scoring":true,"qualification_and_final":true,"series_tracking":true,"shoot_off":true,"status_codes":["OK","DNS","DNF","DSQ"]}'::jsonb,'{"rank_by":["score","inner_tens","shoot_off"]}'::jsonb),
 ('gymnastics','Federation Internationale de Gymnastique','FIG','https://www.gymnastics.sport/site/rules/','qualification_final','judged_score',1,'athlete','{"ranking_direction":"desc","discipline_required":true,"difficulty_plus_execution_minus_penalties":true,"apparatus_required":true,"all_around":true,"team_total":true,"status_codes":["OK","DNS","DNF","DQ"]}'::jsonb,'{"rank_by":["final_score","execution_score"],"qualification_by_place":true}'::jsonb),
 ('rowing-canoe','World Rowing / ICF','WR-ICF','https://worldrowing.com/technical/rules/','heats_finals','time',1,'team','{"ranking_direction":"asc","discipline_required":true,"boat_class_required":true,"heats_repechage_semifinals_finals":true,"lane_draw":true,"status_codes":["OK","DNS","DNF","DQ"]}'::jsonb,'{"rank_by":["time"],"qualify_by":"place_then_time"}'::jsonb),
 ('beach-volleyball','FIVB','FIVB','https://www.fivb.com/inside-fivb/legal/official-volleyball-rules/','group_knockout','sets',3,'team','{"best_of":3,"set_targets":[21,21,15],"win_by":2,"players_on_court":2,"rally_scoring":true,"side_switch_points_regular":7,"side_switch_points_deciding":5,"timeouts_per_set":1}'::jsonb,'{"rank_by":["match_points","matches_won","set_ratio","point_ratio","head_to_head"]}'::jsonb),
 ('basketball-3x3','FIBA','FIBA3X3','https://fiba3x3.com/en/rules.html','group_knockout','points',1,'team','{"game_minutes":10,"first_to_points":21,"inside_arc_points":1,"outside_arc_points":2,"free_throw_points":1,"shot_clock_seconds":12,"team_size":4,"players_on_court":3,"overtime_first_to_points":2,"draw_allowed":false}'::jsonb,'{"rank_by":["wins","head_to_head","points_scored_average","seed"]}'::jsonb),
 ('scrabble','World English-Language Scrabble Players Association','WESPA','https://www.wespa.org/rules/','swiss_or_round_robin','wins_spread',1,'athlete','{"ranking_direction":"desc","clock_minutes_per_player":25,"challenge_rule_configurable":true,"bye_and_forfeit_rules":true,"result_fields":["score_for","score_against","spread"],"pairing_system_required":true}'::jsonb,'{"rank_by":["wins","draws","cumulative_spread","head_to_head"]}'::jsonb)
) x(slug,authority,code,source,format,scoring,best_of,participant,rules,qualification)
join public.platform_sports p on p.slug=x.slug join public.sport_engines e on e.platform_sport_id=p.id
on conflict(platform_sport_id,slug) do update set engine_id=excluded.engine_id,name=excluded.name,profile_type=excluded.profile_type,source_authority=excluded.source_authority,status='active',competition_format=excluded.competition_format,scoring_mode=excluded.scoring_mode,best_of_default=excluded.best_of_default,participant_mode=excluded.participant_mode,rules=excluded.rules,qualification_rule=excluded.qualification_rule,version=excluded.version,federation_code=excluded.federation_code,source_url=excluded.source_url,effective_from=excluded.effective_from,revision_notes=excluded.revision_notes,updated_at=now();

comment on table public.sport_engine_performances is 'Universal verified result attempts for timed, measured and judged sport engines.';
comment on table public.sport_engine_leaderboard_entries is 'Round-level placement and elimination ledger for battle royale sport engines.';
