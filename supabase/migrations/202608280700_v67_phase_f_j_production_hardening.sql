-- SKOR Africa V67.0, production hardening Phases F-J
-- F: canonical player statistics integrity
-- G: ratings and official leaderboards
-- H: verification drift detection
-- I: document upload finalization and checksums
-- J: public contracts and release diagnostics

-- F. Canonical player-match record projection. Phase 8 rows win when both reconstructed and Phase 8 rows coexist.
drop view if exists public.canonical_player_match_records;
create view public.canonical_player_match_records with (security_invoker=true) as
select distinct on (r.match_id,coalesce(r.tournament_player_id,r.profile_id,r.player_name)) r.*
from public.player_match_records r
where coalesce(r.verification_status,'')<>'disputed'
order by r.match_id,coalesce(r.tournament_player_id,r.profile_id,r.player_name),
  case when r.evidence_source='phase8_derived' then 0 else 1 end,
  coalesce(r.calculation_version,0) desc,r.last_calculated_at desc nulls last,r.updated_at desc nulls last,r.id desc;
grant select on public.canonical_player_match_records to anon,authenticated;

create or replace function private.phase8_recalculate_match_stats(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  m public.matches%rowtype; cov jsonb; level text; dur integer; off_count integer; ana_count integer; player_count integer; team_count integer; anomalies integer;
begin
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;
  cov:=private.phase8_coverage(p_match_id);
  level:=case when coalesce((cov->>'analysis')::boolean,false) then 'ADVANCED' else 'BASIC' end;
  dur:=coalesce(private.phase8_match_duration_seconds(p_match_id),5400);
  select count(*) into off_count from public.match_events where match_id=p_match_id and private.event_is_verified(status);
  select count(*) into ana_count from public.match_analysis_events where match_id=p_match_id and deleted_at is null;

  insert into public.match_statistics_state(match_id,tournament_id,competition_id,coverage_level,coverage,calculation_status,calculation_version)
  values(p_match_id,m.tournament_id,m.competition_id,level,cov,'CALCULATING',8)
  on conflict(match_id) do update set coverage_level=excluded.coverage_level,coverage=excluded.coverage,calculation_status='CALCULATING',last_error=null,updated_at=now();

  -- Ensure one derived row for every locked-lineup participant. Unused substitutes stay appearance=false, minutes=0.
  insert into public.player_match_records(record_key,match_id,tournament_id,competition_id,season_id,team_id,tournament_player_id,profile_id,player_name,is_starter,appearance,appearance_confirmed,entered_minute,exited_minute,minutes_played,evidence_source,verification_status,confidence,source_ids,coverage_level,coverage,calculation_version,calculation_status,last_calculated_at)
  select
    'phase8:'||p_match_id||':'||mp.lineup_player_id,
    p_match_id,m.tournament_id,m.competition_id,m.season_id,mp.team_id,mp.tournament_player_id,tp.profile_id,coalesce(mp.display_name,tp.display_name,'Unknown player'),
    mp.started,
    (mp.started or mp.entered_minute is not null or mp.appearance_confirmed),
    (mp.started or mp.entered_minute is not null or mp.appearance_confirmed),
    case when mp.started then 0 else mp.entered_minute end,
    coalesce(mp.exited_minute,mp.sent_off_minute),
    private.phase8_player_minutes(mp,dur),
    'phase8_derived','provisional',100,jsonb_build_array(mp.lineup_player_id),level,cov,8,'CALCULATING',now()
  from public.match_player_participation mp
  left join public.tournament_players tp on tp.id=mp.tournament_player_id
  where mp.match_id=p_match_id
  on conflict(record_key) do update set
    team_id=excluded.team_id,tournament_player_id=excluded.tournament_player_id,profile_id=excluded.profile_id,player_name=excluded.player_name,
    is_starter=excluded.is_starter,appearance=excluded.appearance,appearance_confirmed=excluded.appearance_confirmed,entered_minute=excluded.entered_minute,
    exited_minute=excluded.exited_minute,minutes_played=excluded.minutes_played,coverage_level=excluded.coverage_level,coverage=excluded.coverage,
    calculation_version=8,calculation_status='CALCULATING',last_calculated_at=now(),updated_at=now();

  -- Remove obsolete phase8-derived rows if participation was corrected away.
  delete from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:%'
    and not exists(select 1 from public.match_player_participation mp where mp.match_id=p_match_id and r.record_key='phase8:'||p_match_id||':'||mp.lineup_player_id);

  -- Official counts only from match_events. This prevents linked analytical GOAL shots/ASSIST qualifiers from double-counting.
  update public.player_match_records r set
    goals=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type in ('goal','penalty_goal') and e.player_id in (r.tournament_player_id,r.profile_id)),
    assists=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='assist' and e.player_id in (r.tournament_player_id,r.profile_id)),
    own_goals=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='own_goal' and e.player_id in (r.tournament_player_id,r.profile_id)),
    yellow_cards=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='yellow_card' and e.player_id in (r.tournament_player_id,r.profile_id)),
    second_yellows=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type in ('second_yellow','second_yellow_red') and e.player_id in (r.tournament_player_id,r.profile_id)),
    red_cards=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='red_card' and e.player_id in (r.tournament_player_id,r.profile_id)),
    penalties_scored=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='penalty_goal' and e.player_id in (r.tournament_player_id,r.profile_id)),
    penalties_missed=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='penalty_miss' and e.player_id in (r.tournament_player_id,r.profile_id)),
    starts=case when r.is_starter and r.appearance then 1 else 0 end,
    substitute_appearances=case when r.appearance and not r.is_starter then 1 else 0 end,
    rating=null,rating_confidence='no_rating',stat_version=8
  where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%';

  -- Analytical player metrics. Fields remain NULL when that category was not captured for the match.
  update public.player_match_records r set
    shots=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT') end,
    shots_on_target=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome in ('GOAL','SAVED')) end,
    shots_off_target=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome='OFF_TARGET') end,
    shots_blocked=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome='BLOCKED') end,
    shots_woodwork=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome='WOODWORK') end,
    big_chances=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and 'BIG_CHANCE'=any(a.qualifiers)) end,
    big_chances_scored=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome='GOAL' and 'BIG_CHANCE'=any(a.qualifiers)) end,
    big_chances_missed=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome<>'GOAL' and 'BIG_CHANCE'=any(a.qualifiers)) end,
    passes_attempted=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS') end,
    passes_completed=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and a.outcome='COMPLETED') end,
    passes_failed=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and coalesce(a.outcome,'')<>'COMPLETED') end,
    key_passes=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'KEY_PASS'=any(a.qualifiers)) end,
    progressive_passes=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'PROGRESSIVE'=any(a.qualifiers)) end,
    through_balls=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'THROUGH_BALL'=any(a.qualifiers)) end,
    final_third_passes=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'FINAL_THIRD'=any(a.qualifiers)) end,
    passes_into_penalty_area=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'INTO_PENALTY_AREA'=any(a.qualifiers)) end,
    long_passes_attempted=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'LONG'=any(a.qualifiers)) end,
    long_passes_completed=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and a.outcome='COMPLETED' and 'LONG'=any(a.qualifiers)) end,
    crosses_attempted=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='CROSS') end,
    crosses_completed=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='CROSS' and a.outcome='COMPLETED') end,
    dribbles_attempted=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DRIBBLE') end,
    dribbles_completed=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DRIBBLE' and a.outcome='SUCCESSFUL') end,
    ground_duels=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='GROUND_DUEL') end,
    ground_duels_won=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='GROUND_DUEL' and a.outcome='WON') end,
    aerial_duels=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='AERIAL_DUEL') end,
    aerial_duels_won=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='AERIAL_DUEL' and a.outcome='WON') end,
    offensive_duels=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='OFFENSIVE_DUEL') end,
    offensive_duels_won=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='OFFENSIVE_DUEL' and a.outcome='WON') end,
    defensive_duels=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DEFENSIVE_DUEL') end,
    defensive_duels_won=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DEFENSIVE_DUEL' and a.outcome='WON') end,
    tackles_attempted=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='TACKLE') end,
    tackles_won=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='TACKLE' and a.outcome='WON') end,
    interceptions=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='INTERCEPTION') end,
    clearances=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='CLEARANCE') end,
    blocks=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type in ('BLOCK','BLOCKED_SHOT','BLOCKED_CROSS')) end,
    recoveries=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='RECOVERY') end,
    pressures=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PRESSURE') end,
    successful_pressures=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PRESSURE' and a.outcome='SUCCESSFUL') end,
    ball_wins=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='BALL_WON') end,
    errors=case when (cov->>'errors')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='ERROR') end,
    errors_leading_to_shot=case when (cov->>'errors')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='ERROR' and 'LEADING_TO_SHOT'=any(a.qualifiers)) end,
    errors_leading_to_goal=case when (cov->>'errors')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='ERROR' and 'LEADING_TO_GOAL'=any(a.qualifiers)) end,
    possession_losses=case when (cov->>'errors')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='POSSESSION_LOSS') end,
    fouls_won=case when exists(select 1 from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.event_type='FOUL_WON') then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='FOUL_WON') end,
    offsides=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='OFFSIDE') end,
    penalties_won=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PENALTY_WON') end,
    goalkeeper_saves=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SAVE') end,
    claims=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type in ('CATCH','HIGH_CLAIM','CROSS_CLAIM')) end,
    punches=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PUNCH') end,
    distributions_attempted=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DISTRIBUTION') end,
    distributions_completed=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DISTRIBUTION' and a.outcome='SUCCESSFUL') end,
    coverage_level=level,coverage=cov,official_event_count_used=off_count,analysis_event_count_used=ana_count,calculation_version=8,calculation_status='CURRENT',last_calculated_at=now(),updated_at=now()
  where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%';

  -- Ratios and goalkeeper conceded attribution. Woodwork is explicitly NOT on target.
  update public.player_match_records r set
    pass_accuracy=case when r.passes_attempted is null then null when r.passes_attempted=0 then null else round(100.0*r.passes_completed/r.passes_attempted,2) end,
    long_pass_accuracy=case when r.long_passes_attempted is null then null when r.long_passes_attempted=0 then null else round(100.0*r.long_passes_completed/r.long_passes_attempted,2) end,
    cross_accuracy=case when r.crosses_attempted is null then null when r.crosses_attempted=0 then null else round(100.0*r.crosses_completed/r.crosses_attempted,2) end,
    dribble_success_rate=case when r.dribbles_attempted is null then null when r.dribbles_attempted=0 then null else round(100.0*r.dribbles_completed/r.dribbles_attempted,2) end,
    ground_duel_success_rate=case when r.ground_duels is null then null when r.ground_duels=0 then null else round(100.0*r.ground_duels_won/r.ground_duels,2) end,
    aerial_duel_success_rate=case when r.aerial_duels is null then null when r.aerial_duels=0 then null else round(100.0*r.aerial_duels_won/r.aerial_duels,2) end,
    tackle_success_rate=case when r.tackles_attempted is null then null when r.tackles_attempted=0 then null else round(100.0*r.tackles_won/r.tackles_attempted,2) end,
    tackle_success=case when r.tackles_attempted is null then null when r.tackles_attempted=0 then null else round(100.0*r.tackles_won/r.tackles_attempted,2) end,
    pressure_success_rate=case when r.pressures is null then null when r.pressures=0 then null else round(100.0*r.successful_pressures/r.pressures,2) end,
    distribution_accuracy=case when r.distributions_attempted is null then null when r.distributions_attempted=0 then null else round(100.0*r.distributions_completed/r.distributions_attempted,2) end
  where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%';

  -- Goals conceded are assigned only to an active goalkeeper at the official goal match-time.
  update public.player_match_records r set goals_conceded=(
    select count(*) from public.match_events e
    where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type in ('goal','penalty_goal','own_goal')
      and e.team_id<>r.team_id and exists(
        select 1 from public.match_player_participation mp where mp.match_id=p_match_id and mp.team_id=r.team_id and mp.is_goalkeeper=true
          and mp.tournament_player_id=r.tournament_player_id
          and (mp.started or mp.entered_minute is not null)
          and (coalesce(e.minute,0)*60+coalesce(e.event_second,0)) >= (case when mp.started then 0 else coalesce(mp.entered_minute,0)*60+coalesce(mp.entered_second,0) end)
          and (mp.exited_minute is null or (coalesce(e.minute,0)*60+coalesce(e.event_second,0)) < mp.exited_minute*60+coalesce(mp.exited_second,0))
          and (mp.sent_off_minute is null or coalesce(e.minute,0)<mp.sent_off_minute)
      )
  ) where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and exists(select 1 from public.match_player_participation mp where mp.match_id=p_match_id and mp.tournament_player_id=r.tournament_player_id and mp.is_goalkeeper=true);

  update public.player_match_records r set
    shots_on_target_faced=case when r.goalkeeper_saves is null then null else coalesce(r.goalkeeper_saves,0)+coalesce(r.goals_conceded,0) end,
    save_percentage=case when r.goalkeeper_saves is null then null when coalesce(r.goalkeeper_saves,0)+coalesce(r.goals_conceded,0)=0 then null else round(100.0*r.goalkeeper_saves/(r.goalkeeper_saves+r.goals_conceded),2) end
  where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%';

  -- Team rows are deterministic sums of player analytical metrics plus official team facts.
  insert into public.match_team_statistics_v2(match_id,tournament_id,competition_id,team_id,goals,yellow_cards,red_cards,coverage_level,coverage,calculation_version,calculation_status,official_event_count_used,analysis_event_count_used,last_calculated_at)
  select p_match_id,m.tournament_id,m.competition_id,t.team_id,
    case when t.team_id=m.home_team_id then coalesce(m.home_score,0) else coalesce(m.away_score,0) end,
    (select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.team_id=t.team_id and e.event_type='yellow_card'),
    (select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.team_id=t.team_id and e.event_type in ('red_card','second_yellow','second_yellow_red')),
    level,cov,8,'CALCULATING',off_count,ana_count,now()
  from (values(m.home_team_id),(m.away_team_id)) t(team_id) where t.team_id is not null
  on conflict(match_id,team_id) do update set goals=excluded.goals,yellow_cards=excluded.yellow_cards,red_cards=excluded.red_cards,coverage_level=excluded.coverage_level,coverage=excluded.coverage,calculation_version=8,calculation_status='CALCULATING',official_event_count_used=excluded.official_event_count_used,analysis_event_count_used=excluded.analysis_event_count_used,last_calculated_at=now();

  update public.match_team_statistics_v2 t set
    shots=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    shots_on_target=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots_on_target),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    shots_off_target=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots_off_target),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    shots_blocked=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots_blocked),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    shots_woodwork=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots_woodwork),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    passes_attempted=case when (cov->>'passing')::boolean then (select coalesce(sum(r.passes_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    passes_completed=case when (cov->>'passing')::boolean then (select coalesce(sum(r.passes_completed),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    key_passes=case when (cov->>'passing')::boolean then (select coalesce(sum(r.key_passes),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    progressive_passes=case when (cov->>'passing')::boolean then (select coalesce(sum(r.progressive_passes),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    through_balls=case when (cov->>'passing')::boolean then (select coalesce(sum(r.through_balls),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    final_third_passes=case when (cov->>'passing')::boolean then (select coalesce(sum(r.final_third_passes),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    passes_into_penalty_area=case when (cov->>'passing')::boolean then (select coalesce(sum(r.passes_into_penalty_area),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    long_passes_attempted=case when (cov->>'passing')::boolean then (select coalesce(sum(r.long_passes_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    long_passes_completed=case when (cov->>'passing')::boolean then (select coalesce(sum(r.long_passes_completed),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    crosses_attempted=case when (cov->>'attack')::boolean then (select coalesce(sum(r.crosses_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    crosses_completed=case when (cov->>'attack')::boolean then (select coalesce(sum(r.crosses_completed),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    dribbles_attempted=case when (cov->>'attack')::boolean then (select coalesce(sum(r.dribbles_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    dribbles_successful=case when (cov->>'attack')::boolean then (select coalesce(sum(r.dribbles_completed),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    ground_duels=case when (cov->>'duels')::boolean then (select coalesce(sum(r.ground_duels),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    ground_duels_won=case when (cov->>'duels')::boolean then (select coalesce(sum(r.ground_duels_won),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    aerial_duels=case when (cov->>'duels')::boolean then (select coalesce(sum(r.aerial_duels),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    aerial_duels_won=case when (cov->>'duels')::boolean then (select coalesce(sum(r.aerial_duels_won),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    tackles=case when (cov->>'defence')::boolean then (select coalesce(sum(r.tackles_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    tackles_won=case when (cov->>'defence')::boolean then (select coalesce(sum(r.tackles_won),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    interceptions=case when (cov->>'defence')::boolean then (select coalesce(sum(r.interceptions),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    clearances=case when (cov->>'defence')::boolean then (select coalesce(sum(r.clearances),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    blocks=case when (cov->>'defence')::boolean then (select coalesce(sum(r.blocks),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    recoveries=case when (cov->>'defence')::boolean then (select coalesce(sum(r.recoveries),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    pressures=case when (cov->>'defence')::boolean then (select coalesce(sum(r.pressures),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    successful_pressures=case when (cov->>'defence')::boolean then (select coalesce(sum(r.successful_pressures),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    errors=case when (cov->>'errors')::boolean then (select coalesce(sum(r.errors),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    errors_leading_to_shot=case when (cov->>'errors')::boolean then (select coalesce(sum(r.errors_leading_to_shot),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    errors_leading_to_goal=case when (cov->>'errors')::boolean then (select coalesce(sum(r.errors_leading_to_goal),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    saves=case when (cov->>'goalkeeping')::boolean then (select coalesce(sum(r.goalkeeper_saves),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    calculation_status='CURRENT',last_calculated_at=now(),updated_at=now()
  where t.match_id=p_match_id;

  update public.match_team_statistics_v2 t set
    pass_accuracy=case when t.passes_attempted is null or t.passes_attempted=0 then null else round(100.0*t.passes_completed/t.passes_attempted,2) end,
    long_pass_accuracy=case when t.long_passes_attempted is null or t.long_passes_attempted=0 then null else round(100.0*t.long_passes_completed/t.long_passes_attempted,2) end,
    cross_accuracy=case when t.crosses_attempted is null or t.crosses_attempted=0 then null else round(100.0*t.crosses_completed/t.crosses_attempted,2) end,
    dribble_success_rate=case when t.dribbles_attempted is null or t.dribbles_attempted=0 then null else round(100.0*t.dribbles_successful/t.dribbles_attempted,2) end,
    ground_duel_success_rate=case when t.ground_duels is null or t.ground_duels=0 then null else round(100.0*t.ground_duels_won/t.ground_duels,2) end,
    aerial_duel_success_rate=case when t.aerial_duels is null or t.aerial_duels=0 then null else round(100.0*t.aerial_duels_won/t.aerial_duels,2) end,
    tackle_success_rate=case when t.tackles is null or t.tackles=0 then null else round(100.0*t.tackles_won/t.tackles,2) end,
    pressure_success_rate=case when t.pressures is null or t.pressures=0 then null else round(100.0*t.successful_pressures/t.pressures,2) end
  where t.match_id=p_match_id;

  -- Rebuild current anomaly set.
  update public.match_statistics_anomalies set status='RESOLVED',resolved_at=now() where match_id=p_match_id and status='OPEN';
  if exists(select 1 from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.event_type='SHOT' and a.outcome='GOAL' and a.official_match_event_id is null) then
    insert into public.match_statistics_anomalies(anomaly_key,match_id,anomaly_type,details)
    values(p_match_id||':unlinked_goal_shot',p_match_id,'UNLINKED_GOAL_SHOT',jsonb_build_object('count',(select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.event_type='SHOT' and a.outcome='GOAL' and a.official_match_event_id is null)))
    on conflict(anomaly_key) do update set status='OPEN',details=excluded.details,detected_at=now(),resolved_at=null;
  end if;
  if (select coalesce(sum(goals),0) from public.match_team_statistics_v2 where match_id=p_match_id) <> coalesce(m.home_score,0)+coalesce(m.away_score,0) then
    insert into public.match_statistics_anomalies(anomaly_key,match_id,severity,anomaly_type,details)
    values(p_match_id||':team_goal_score_mismatch',p_match_id,'BLOCKING','TEAM_GOAL_SCORE_MISMATCH',jsonb_build_object('score',jsonb_build_array(m.home_score,m.away_score)))
    on conflict(anomaly_key) do update set status='OPEN',details=excluded.details,detected_at=now(),resolved_at=null;
  end if;
  if exists(select 1 from public.match_team_statistics_v2 t where t.match_id=p_match_id and t.passes_attempted is distinct from (select sum(r.passes_attempted) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id)) then
    insert into public.match_statistics_anomalies(anomaly_key,match_id,anomaly_type) values(p_match_id||':pass_reconciliation',p_match_id,'PASS_RECONCILIATION')
    on conflict(anomaly_key) do update set status='OPEN',detected_at=now(),resolved_at=null;
  end if;
  select count(*) into anomalies from public.match_statistics_anomalies where match_id=p_match_id and status='OPEN';
  select count(*) into player_count from public.player_match_records where match_id=p_match_id and record_key like 'phase8:'||p_match_id||':%';
  select count(*) into team_count from public.match_team_statistics_v2 where match_id=p_match_id;
  update public.match_statistics_state set calculation_status='CURRENT',calculation_version=8,official_event_count_used=off_count,analysis_event_count_used=ana_count,player_rows=player_count,team_rows=team_count,anomaly_count=anomalies,last_calculated_at=now(),updated_at=now() where match_id=p_match_id;
  return jsonb_build_object('match_id',p_match_id,'status','CURRENT','coverage_level',level,'official_events',off_count,'analysis_events',ana_count,'player_rows',player_count,'team_rows',team_count,'anomalies',anomalies);
exception when others then
  update public.match_statistics_state set calculation_status='FAILED',last_error=sqlerrm,updated_at=now() where match_id=p_match_id;
  raise;
end $$;

create or replace function public.get_match_player_stats(p_match_id text)
returns setof public.player_match_records language sql stable security definer set search_path='' as $$
 select r from public.canonical_player_match_records r where r.match_id=p_match_id order by r.team_id,r.is_starter desc,r.player_name
$$;

create or replace function public.get_public_match_player_stats(p_match_id text)
returns table(
  id uuid, match_id text, team_id text, tournament_player_id text, profile_id text, player_name text,
  is_starter boolean, appearance boolean, minutes_played integer, goals integer, assists integer,
  own_goals integer, yellow_cards integer, second_yellows integer, red_cards integer,
  shots integer, shots_on_target integer, shots_off_target integer, shots_blocked integer, shots_woodwork integer,
  passes_attempted integer, passes_completed integer, pass_accuracy numeric, key_passes integer,
  progressive_passes integer, final_third_passes integer, long_passes_attempted integer,
  long_passes_completed integer, long_pass_accuracy numeric, crosses_attempted integer,
  crosses_completed integer, cross_accuracy numeric, dribbles_attempted integer, dribbles_completed integer,
  dribble_success_rate numeric, ground_duels integer, ground_duels_won integer, ground_duel_success_rate numeric,
  aerial_duels integer, aerial_duels_won integer, aerial_duel_success_rate numeric,
  tackles_attempted integer, tackles_won integer, tackle_success numeric, interceptions integer,
  clearances integer, blocks integer, recoveries integer, pressures integer, successful_pressures integer,
  pressure_success_rate numeric, errors integer, errors_leading_to_shot integer, errors_leading_to_goal integer,
  goalkeeper_saves integer, goals_conceded integer, shots_on_target_faced integer, save_percentage numeric,
  claims integer, punches integer, distributions_attempted integer, distributions_completed integer,
  distribution_accuracy numeric, coverage_level text, coverage jsonb, calculation_status text,
  last_calculated_at timestamptz
) language sql stable security definer set search_path='' as $$
 select r.id,r.match_id,r.team_id,r.tournament_player_id,r.profile_id,r.player_name,r.is_starter,r.appearance,r.minutes_played,r.goals,r.assists,r.own_goals,r.yellow_cards,r.second_yellows,r.red_cards,r.shots,r.shots_on_target,r.shots_off_target,r.shots_blocked,r.shots_woodwork,r.passes_attempted,r.passes_completed,r.pass_accuracy,r.key_passes,r.progressive_passes,r.final_third_passes,r.long_passes_attempted,r.long_passes_completed,r.long_pass_accuracy,r.crosses_attempted,r.crosses_completed,r.cross_accuracy,r.dribbles_attempted,r.dribbles_completed,r.dribble_success_rate,r.ground_duels,r.ground_duels_won,r.ground_duel_success_rate,r.aerial_duels,r.aerial_duels_won,r.aerial_duel_success_rate,r.tackles_attempted,r.tackles_won,r.tackle_success,r.interceptions,r.clearances,r.blocks,r.recoveries,r.pressures,r.successful_pressures,r.pressure_success_rate,r.errors,r.errors_leading_to_shot,r.errors_leading_to_goal,r.goalkeeper_saves,r.goals_conceded,r.shots_on_target_faced,r.save_percentage,r.claims,r.punches,r.distributions_attempted,r.distributions_completed,r.distribution_accuracy,r.coverage_level,r.coverage,r.calculation_status,r.last_calculated_at
 from public.canonical_player_match_records r where r.match_id=p_match_id order by r.team_id,r.is_starter desc,r.player_name
$$;

-- G. Ratings always consume the canonical Phase 8 record, never an arbitrary legacy duplicate.
create or replace function private.phase9_calculate_one(p_match_id text,p_tournament_player_id text,p_configuration_id uuid) returns public.player_match_ratings language plpgsql security definer set search_path='' as $$
declare s public.player_match_records%rowtype; c public.rating_configurations%rowtype; r public.rating_rules%rowtype; tp public.tournament_players%rowtype; pos text; mode text; raw numeric; contribution numeric; statv numeric; breakdown jsonb:='[]'::jsonb; outrow public.player_match_ratings%rowtype; eligible boolean; reason text; beforej jsonb;
begin
 select x into s from public.canonical_player_match_records x where x.match_id=p_match_id and x.tournament_player_id=p_tournament_player_id limit 1; if not found then raise exception 'Canonical player match statistics not found'; end if;
 select * into c from public.rating_configurations where id=p_configuration_id; if not found then raise exception 'Rating configuration not found'; end if;
 select * into tp from public.tournament_players where id=p_tournament_player_id; pos:=private.phase9_position_group(coalesce(s.position_played,tp.position)); mode:=case when s.coverage_level='ADVANCED' then 'ADVANCED' when c.allow_basic_ratings then 'BASIC' else 'UNAVAILABLE' end; eligible:=coalesce(s.appearance,false) and coalesce(s.minutes_played,0)>=c.minimum_minutes_for_public_rating and mode<>'UNAVAILABLE'; reason:=case when not coalesce(s.appearance,false) then 'NO_APPEARANCE' when coalesce(s.minutes_played,0)<c.minimum_minutes_for_public_rating then 'MINIMUM_MINUTES' when mode='UNAVAILABLE' then 'COVERAGE_UNAVAILABLE' else null end; raw:=c.baseline_rating;
 if eligible then for r in select * from public.rating_rules where rating_configuration_id=c.id and enabled and (position_group is null or position_group=pos) and (required_coverage='BASIC' or mode='ADVANCED') order by sort_order,id loop statv:=private.phase9_stat_value(to_jsonb(s),r.stat_code); if r.threshold is not null and abs(statv)<r.threshold then contribution:=0; else contribution:=(statv/nullif(r.per_unit,0))*r.weight; end if; if contribution>0 and r.cap_positive is not null then contribution:=least(contribution,r.cap_positive); end if; if contribution<0 and r.cap_negative is not null then contribution:=greatest(contribution,r.cap_negative); end if; if contribution<>0 then breakdown:=breakdown||jsonb_build_array(jsonb_build_object('stat',r.stat_code,'label',coalesce(r.label,r.stat_code),'value',statv,'weight',r.weight,'contribution',round(contribution,3),'position_rule',r.position_group)); end if; raw:=raw+contribution; end loop; end if;
 select to_jsonb(x) into beforej from public.player_match_ratings x where x.match_id=p_match_id and x.tournament_player_id=p_tournament_player_id;
 insert into public.player_match_ratings(id,match_id,tournament_id,tournament_player_id,rating,rated_by,created_at,updated_at,competition_id,team_id,rating_configuration_id,rating_version,raw_rating,final_rating,minutes_played,eligible,eligibility_reason,rating_mode,calculation_breakdown,stats_calculation_version,stats_calculated_at,status,publication_status,calculated_at,position_group) values(gen_random_uuid()::text,p_match_id,s.tournament_id,p_tournament_player_id,round(greatest(c.minimum_rating,least(c.maximum_rating,raw)),1),auth.uid(),now(),now(),s.competition_id,s.team_id,c.id,c.version,round(raw,3),round(greatest(c.minimum_rating,least(c.maximum_rating,raw)),2),s.minutes_played,eligible,reason,mode,jsonb_build_object('baseline',c.baseline_rating,'contributions',breakdown,'raw',round(raw,3),'final',round(greatest(c.minimum_rating,least(c.maximum_rating,raw)),2)),s.calculation_version,s.last_calculated_at,'CURRENT','PROVISIONAL',now(),pos)
 on conflict(match_id,tournament_player_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,team_id=excluded.team_id,rating=excluded.rating,rated_by=auth.uid(),updated_at=now(),rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,raw_rating=excluded.raw_rating,final_rating=excluded.final_rating,minutes_played=excluded.minutes_played,eligible=excluded.eligible,eligibility_reason=excluded.eligibility_reason,rating_mode=excluded.rating_mode,calculation_breakdown=excluded.calculation_breakdown,stats_calculation_version=excluded.stats_calculation_version,stats_calculated_at=excluded.stats_calculated_at,status='CURRENT',publication_status='PROVISIONAL',calculated_at=now(),position_group=excluded.position_group returning * into outrow;
 update public.player_match_records set rating=outrow.final_rating,rating_confidence=case when mode='ADVANCED' then 'advanced' when mode='BASIC' then 'basic' else 'no_rating' end where id=s.id; insert into public.rating_calculation_audit(match_id,tournament_player_id,action,rating_configuration_id,rating_version,before_value,after_value) values(p_match_id,p_tournament_player_id,'RATING_RECALCULATED',c.id,c.version,beforej,to_jsonb(outrow)); return outrow;
end $$;

create or replace function public.recalculate_match_ratings(p_match_id text,p_configuration_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg uuid; p record; countn int:=0; m public.matches%rowtype; candidates jsonb; topid text; toprating numeric; begin
 if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if;
 for p in select tournament_player_id from public.canonical_player_match_records where match_id=p_match_id and tournament_player_id is not null loop perform private.phase9_calculate_one(p_match_id,p.tournament_player_id,cfg); countn:=countn+1; end loop;
 update public.player_match_ratings r set status='STALE',publication_status='PROVISIONAL',updated_at=now() where r.match_id=p_match_id and not exists(select 1 from public.canonical_player_match_records p where p.match_id=p_match_id and p.tournament_player_id=r.tournament_player_id);
 select coalesce(jsonb_agg(to_jsonb(x) order by x.final_rating desc,x.minutes_played desc,x.tournament_player_id),'[]'::jsonb) into candidates from (select tournament_player_id,final_rating,minutes_played,position_group from public.player_match_ratings where match_id=p_match_id and eligible and status='CURRENT' order by final_rating desc,minutes_played desc,tournament_player_id limit 3) x; select tournament_player_id,final_rating into topid,toprating from public.player_match_ratings where match_id=p_match_id and eligible and status='CURRENT' order by final_rating desc,minutes_played desc,tournament_player_id limit 1;
 insert into public.match_rating_recommendations(match_id,tournament_id,competition_id,rating_configuration_id,rating_version,recommended_player_id,recommended_rating,candidates,status,updated_at) select m.id,m.tournament_id,m.competition_id,cfg,c.version,topid,toprating,candidates,case when topid is null then 'NO_AWARD' else 'RECOMMENDED' end,now() from public.rating_configurations c where c.id=cfg on conflict(match_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,recommended_player_id=excluded.recommended_player_id,recommended_rating=excluded.recommended_rating,candidates=excluded.candidates,status=case when public.match_rating_recommendations.status in ('CONFIRMED','OVERRIDDEN') then public.match_rating_recommendations.status else excluded.status end,updated_at=now(); return jsonb_build_object('match_id',p_match_id,'ratings_calculated',countn,'recommendation',topid,'recommended_rating',toprating,'configuration_id',cfg);
end $$;

create or replace view public.competition_player_rating_summary with (security_invoker=true) as
select r.tournament_id,max(r.competition_id) competition_id,r.tournament_player_id,max(tp.display_name) player_name,max(r.team_id) team_id,
 count(*) filter(where r.eligible and r.status='CURRENT' and v.verification_status in ('VERIFIED','PUBLISHED'))::int rated_appearances,
 coalesce(sum(r.minutes_played) filter(where r.eligible and r.status='CURRENT' and v.verification_status in ('VERIFIED','PUBLISHED')),0)::int rated_minutes,
 round(avg(r.final_rating) filter(where r.eligible and r.status='CURRENT' and v.verification_status in ('VERIFIED','PUBLISHED')),2) average_rating,
 max(r.final_rating) filter(where r.eligible and r.status='CURRENT' and v.verification_status in ('VERIFIED','PUBLISHED')) highest_rating,
 (select count(*)::int from public.match_player_awards a where a.tournament_player_id=r.tournament_player_id and a.award_type='motm' and a.is_verified) motm_awards,
 max(r.rating_version)::int rating_version
from public.player_match_ratings r join public.tournament_players tp on tp.id=r.tournament_player_id left join public.match_verifications v on v.match_id=r.match_id
group by r.tournament_id,r.tournament_player_id;

create or replace function private.phase9_mark_rating_stale() returns trigger language plpgsql security definer set search_path='' as $$
declare mid text:=coalesce(new.match_id,old.match_id); pid text:=coalesce(new.tournament_player_id,old.tournament_player_id); begin if pid is not null then update public.player_match_ratings set status='STALE',publication_status='PROVISIONAL',updated_at=now() where match_id=mid and tournament_player_id=pid and (tg_op='DELETE' or stats_calculation_version is distinct from new.calculation_version or stats_calculated_at is distinct from new.last_calculated_at or new.calculation_status<>'CURRENT'); end if; return coalesce(new,old); end $$;
drop trigger if exists trg_phase9_rating_stale on public.player_match_records;
create trigger trg_phase9_rating_stale after insert or update or delete on public.player_match_records for each row execute function private.phase9_mark_rating_stale();

create or replace function public.get_player_form(p_player_id text,p_limit integer default 5) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('player_id',p_player_id,'ratings',coalesce(jsonb_agg(final_rating order by calculated_at desc),'[]'::jsonb),'average',round(avg(final_rating),2)) from (select final_rating,calculated_at from public.player_match_ratings r join public.match_verifications v on v.match_id=r.match_id and v.verification_status in ('VERIFIED','PUBLISHED') where r.tournament_player_id=p_player_id and r.status='CURRENT' and r.eligible and r.final_rating is not null order by calculated_at desc limit greatest(1,least(coalesce(p_limit,5),10))) x;
$$;


create or replace function public.get_competition_advanced_leaderboard(p_tournament_id text,p_code text,p_limit integer default 25) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg public.rating_configurations%rowtype; outj jsonb; code text:=upper(trim(p_code)); begin
 select * into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1;
 if code='RATING' then return public.get_competition_player_rankings(p_tournament_id,p_limit); end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.rank),'[]'::jsonb) into outj from (
  select row_number() over(order by metric desc, minutes desc, tournament_player_id)::int rank,z.* from (
   select pm.tournament_player_id,max(pm.player_name) player_name,max(pm.team_id) team_id,sum(coalesce(pm.minutes_played,0))::int minutes,
    case code
      when 'GOALS' then sum(coalesce(pm.goals,0))::numeric
      when 'ASSISTS' then sum(coalesce(pm.assists,0))::numeric
      when 'KEY_PASSES' then sum(coalesce(pm.key_passes,0))::numeric
      when 'TACKLES_WON' then sum(coalesce(pm.tackles_won,0))::numeric
      when 'INTERCEPTIONS' then sum(coalesce(pm.interceptions,0))::numeric
      when 'RECOVERIES' then sum(coalesce(pm.recoveries,0))::numeric
      when 'DRIBBLES_SUCCESSFUL' then sum(coalesce(pm.dribbles_completed,0))::numeric
      when 'GROUND_DUELS_WON' then sum(coalesce(pm.ground_duels_won,0))::numeric
      when 'AERIAL_DUELS_WON' then sum(coalesce(pm.aerial_duels_won,0))::numeric
      when 'SAVES' then sum(coalesce(pm.goalkeeper_saves,0))::numeric
      when 'PASS_ACCURACY' then case when sum(coalesce(pm.passes_attempted,0))>=cfg.minimum_pass_attempts_percentage then round(100.0*sum(coalesce(pm.passes_completed,0))/nullif(sum(coalesce(pm.passes_attempted,0)),0),2) end
      when 'GROUND_DUEL_PCT' then case when sum(coalesce(pm.ground_duels,0))>=cfg.minimum_duel_attempts_percentage then round(100.0*sum(coalesce(pm.ground_duels_won,0))/nullif(sum(coalesce(pm.ground_duels,0)),0),2) end
      when 'AERIAL_DUEL_PCT' then case when sum(coalesce(pm.aerial_duels,0))>=cfg.minimum_duel_attempts_percentage then round(100.0*sum(coalesce(pm.aerial_duels_won,0))/nullif(sum(coalesce(pm.aerial_duels,0)),0),2) end
      when 'SAVE_PCT' then case when sum(coalesce(pm.shots_on_target_faced,0))>=cfg.minimum_shots_faced_save_percentage then round(100.0*sum(coalesce(pm.goalkeeper_saves,0))/nullif(sum(coalesce(pm.shots_on_target_faced,0)),0),2) end
      when 'GOALS_PER90' then case when sum(coalesce(pm.minutes_played,0))>=cfg.minimum_minutes_for_leaderboard then round(90.0*sum(coalesce(pm.goals,0))/nullif(sum(coalesce(pm.minutes_played,0)),0),2) end
      when 'ASSISTS_PER90' then case when sum(coalesce(pm.minutes_played,0))>=cfg.minimum_minutes_for_leaderboard then round(90.0*sum(coalesce(pm.assists,0))/nullif(sum(coalesce(pm.minutes_played,0)),0),2) end
      when 'KEY_PASSES_PER90' then case when sum(coalesce(pm.minutes_played,0))>=cfg.minimum_minutes_for_leaderboard then round(90.0*sum(coalesce(pm.key_passes,0))/nullif(sum(coalesce(pm.minutes_played,0)),0),2) end
      else null end metric
   from public.canonical_player_match_records pm join public.match_verifications mv on mv.match_id=pm.match_id and mv.verification_status in ('VERIFIED','PUBLISHED') where pm.tournament_id=p_tournament_id and pm.appearance group by pm.tournament_player_id
  ) z where metric is not null order by metric desc limit greatest(1,least(coalesce(p_limit,25),200))
 ) q; return outj;
end $$;



create or replace function public.get_match_ratings(p_match_id text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('player_id',r.tournament_player_id,'player_name',coalesce(tp.display_name,pm.player_name),'team_id',r.team_id,'rating',r.final_rating,'mode',r.rating_mode,'eligible',r.eligible,'minutes',r.minutes_played,'position_group',r.position_group,'publication_status',r.publication_status) order by r.final_rating desc nulls last,r.minutes_played desc),'[]'::jsonb)
 from public.player_match_ratings r left join public.tournament_players tp on tp.id=r.tournament_player_id left join public.canonical_player_match_records pm on pm.match_id=r.match_id and pm.tournament_player_id=r.tournament_player_id
 where r.match_id=p_match_id and r.status='CURRENT';
$$;

create or replace function private.phase9_refresh_tournament_rating(p_player_id text) returns void language plpgsql security definer set search_path='' as $$ begin
 update public.tournament_players tp set avg_rating=coalesce(x.avg_rating,0),rating_count=coalesce(x.cnt,0)
 from (select round(avg(r.final_rating),2) avg_rating,count(*)::int cnt from public.player_match_ratings r join public.match_verifications v on v.match_id=r.match_id and v.verification_status in ('VERIFIED','PUBLISHED') where r.tournament_player_id=p_player_id and r.status='CURRENT' and r.eligible and r.final_rating is not null) x where tp.id=p_player_id;
end $$;

-- H. Verification now detects source drift and exact Phase 8 -> Phase 9 dependency drift.
create or replace function public.reconcile_match_for_verification(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; cfg public.tournament_verification_settings%rowtype; v public.match_verifications%rowtype; sc jsonb; keys text[]:=array[]::text[]; st public.match_statistics_state%rowtype; rating_bad int:=0; latest_session record; report_ok boolean; sign_role text; required boolean; signed boolean; blockers int; warnings int; begin
 if auth.uid() is null or not (private.can_manage_match(p_match_id) or private.phase5_can_read_match(p_match_id)) then raise exception 'Not authorized'; end if;
 select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if;
 cfg:=private.phase10_settings(m.tournament_id);
 insert into public.match_verifications(match_id,tournament_id,competition_id,verification_status) values(m.id,m.tournament_id,m.competition_id,case when lower(coalesce(m.status,'')) in ('live') then 'LIVE' else 'PROVISIONAL' end) on conflict(match_id) do nothing;
 select * into v from public.match_verifications where match_id=p_match_id;

 if lower(coalesce(m.status,'')) not in ('completed','finished','full time','full-time','ft','ended','closed') and upper(coalesce(m.match_period,''))<>'FULL_TIME' then keys:=array_append(keys,'MATCH_NOT_FULL_TIME'); perform private.phase10_upsert_issue(p_match_id,'MATCH_NOT_FULL_TIME','MATCH_NOT_FULL_TIME','BLOCKING','MATCH','Match has not reached Full Time'); end if;
 if (select count(*) from public.match_lineup_submissions where match_id=p_match_id and upper(status) in ('LOCKED','MATCH_STARTED','FINALIZED'))<2 then keys:=array_append(keys,'LINEUPS_NOT_LOCKED'); perform private.phase10_upsert_issue(p_match_id,'LINEUPS_NOT_LOCKED','LINEUPS_NOT_LOCKED','BLOCKING','LINEUP','Both locked lineups are required'); end if;
 sc:=private.phase10_score_from_events(p_match_id);
 if coalesce((sc->>'home')::int,0)<>coalesce(m.home_score,0) or coalesce((sc->>'away')::int,0)<>coalesce(m.away_score,0) then keys:=array_append(keys,'SCORE_MISMATCH'); perform private.phase10_upsert_issue(p_match_id,'SCORE_MISMATCH','SCORE_MISMATCH','BLOCKING','OFFICIAL_EVENTS','Canonical goal events do not reconcile with the stored final score'); end if;
 if upper(coalesce(m.final_score_confirmation_status,''))<>'CONFIRMED' then keys:=array_append(keys,'FINAL_SCORE_UNCONFIRMED'); perform private.phase10_upsert_issue(p_match_id,'FINAL_SCORE_UNCONFIRMED','FINAL_SCORE_UNCONFIRMED','BLOCKING','MATCH','Final score has not been confirmed by an authorized official'); end if;

 select * into st from public.match_statistics_state where match_id=p_match_id;
 if st.match_id is null or st.calculation_status<>'CURRENT' then keys:=array_append(keys,'STATISTICS_STALE'); perform private.phase10_upsert_issue(p_match_id,'STATISTICS_STALE','STATISTICS_STALE','BLOCKING','STATISTICS','Phase 8 statistics are not current'); end if;
 if cfg.block_stat_anomalies and exists(select 1 from public.match_statistics_anomalies a where a.match_id=p_match_id and a.status='OPEN' and a.severity='BLOCKING') then keys:=array_append(keys,'STATISTICAL_ANOMALY'); perform private.phase10_upsert_issue(p_match_id,'STATISTICAL_ANOMALY','STATISTICAL_ANOMALY','BLOCKING','STATISTICS','Blocking statistical anomalies remain unresolved'); end if;
 if st.match_id is not null and (st.official_event_count_used is distinct from (select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status)) or st.analysis_event_count_used is distinct from (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null)) then keys:=array_append(keys,'STATISTICS_SOURCE_DRIFT'); perform private.phase10_upsert_issue(p_match_id,'STATISTICS_SOURCE_DRIFT','STATISTICS_SOURCE_DRIFT','BLOCKING','STATISTICS','Canonical source counts changed after the last statistics calculation'); end if;
 if not cfg.allow_basic_coverage and coalesce(st.coverage_level,'BASIC')='BASIC' then keys:=array_append(keys,'ADVANCED_COVERAGE_REQUIRED'); perform private.phase10_upsert_issue(p_match_id,'ADVANCED_COVERAGE_REQUIRED','ADVANCED_COVERAGE_REQUIRED','BLOCKING','ANALYSIS','Competition requires advanced analytical coverage'); end if;

 select count(*) into rating_bad from public.canonical_player_match_records p left join public.player_match_ratings r on r.match_id=p.match_id and r.tournament_player_id=p.tournament_player_id where p.match_id=p_match_id and p.appearance and p.tournament_player_id is not null and (r.id is null or r.status<>'CURRENT' or r.stats_calculation_version is distinct from p.calculation_version or r.stats_calculated_at is distinct from p.last_calculated_at);
 if rating_bad>0 or not exists(select 1 from public.canonical_player_match_records p where p.match_id=p_match_id and p.appearance and p.tournament_player_id is not null) then keys:=array_append(keys,'RATING_STALE'); perform private.phase10_upsert_issue(p_match_id,'RATING_STALE','RATING_STALE','BLOCKING','RATINGS','Phase 9 ratings are missing or stale against canonical Phase 8 statistics'); end if;

 select * into latest_session from public.match_analysis_sessions where match_id=p_match_id order by coalesce(last_sync_at,last_activity_at,opened_at) desc limit 1;
 if cfg.require_analysis_clean and latest_session.id is null then keys:=array_append(keys,'ANALYST_REVIEW_MISSING'); perform private.phase10_upsert_issue(p_match_id,'ANALYST_REVIEW_MISSING','ANALYST_REVIEW_MISSING','BLOCKING','ANALYSIS','No analysis session exists for a match requiring analysis');
 elsif latest_session.id is not null and (coalesce(latest_session.pending_count,0)>0 or upper(coalesce(latest_session.sync_state,'')) in ('SYNC_ISSUE','OFFLINE')) then keys:=array_append(keys,'ANALYSIS_SYNC_INCOMPLETE'); perform private.phase10_upsert_issue(p_match_id,'ANALYSIS_SYNC_INCOMPLETE','ANALYSIS_SYNC_INCOMPLETE',case when cfg.require_analysis_clean then 'BLOCKING' else 'WARNING' end,'ANALYSIS','Latest analyst session indicates unsynced or unresolved data'); end if;
 if exists(select 1 from public.match_analysis_events where match_id=p_match_id and event_type='SHOT' and outcome='GOAL' and deleted_at is null and official_match_event_id is null) then keys:=array_append(keys,'GOAL_LINK_MISSING'); perform private.phase10_upsert_issue(p_match_id,'GOAL_LINK_MISSING','GOAL_LINK_MISSING','WARNING','ANALYSIS','One or more analytical goal shots are not linked to canonical official goals'); end if;

 select exists(select 1 from public.referee_match_reports where match_id=p_match_id and upper(status) in ('SUBMITTED','ACCEPTED','LOCKED')) into report_ok;
 if cfg.require_referee_report and not report_ok then keys:=array_append(keys,'REFEREE_REPORT_MISSING'); perform private.phase10_upsert_issue(p_match_id,'REFEREE_REPORT_MISSING','REFEREE_REPORT_MISSING','BLOCKING','REPORT','Required referee report has not been submitted'); end if;
 if cfg.require_motm and not exists(select 1 from public.match_rating_recommendations where match_id=p_match_id and official_player_id is not null) then keys:=array_append(keys,'MOTM_MISSING'); perform private.phase10_upsert_issue(p_match_id,'MOTM_MISSING','MOTM_MISSING','BLOCKING','AWARD','Official Man of the Match selection is required'); end if;

 foreach sign_role in array array['ANALYST','REFEREE','COMMISSIONER','ORGANIZER'] loop
  required:=case sign_role when 'ANALYST' then cfg.require_analyst_signoff when 'REFEREE' then cfg.require_referee_signoff when 'COMMISSIONER' then cfg.require_commissioner_signoff else cfg.require_organizer_signoff end;
  if required then select exists(select 1 from public.match_verification_signoffs where match_id=p_match_id and verification_revision=v.current_revision and role=sign_role and status='SIGNED') into signed; if not signed then keys:=array_append(keys,'SIGNOFF_'||sign_role); perform private.phase10_upsert_issue(p_match_id,'SIGNOFF_'||sign_role,'SIGNOFF_MISSING','BLOCKING','SIGNOFF','Required '||lower(sign_role)||' sign-off is missing','ROLE',sign_role); end if; end if;
 end loop;
 perform private.phase10_close_missing_issues(p_match_id,keys);
 select count(*) filter(where severity='BLOCKING' and status='OPEN'),count(*) filter(where severity='WARNING' and status='OPEN') into blockers,warnings from public.match_verification_issues where match_id=p_match_id;
 update public.match_verifications set official_events_verified=not('SCORE_MISMATCH'=any(keys)),analysis_verified=not('ANALYSIS_SYNC_INCOMPLETE'=any(keys) or 'ANALYST_REVIEW_MISSING'=any(keys)),statistics_verified=not('STATISTICS_STALE'=any(keys) or 'STATISTICS_SOURCE_DRIFT'=any(keys) or 'STATISTICAL_ANOMALY'=any(keys)),ratings_verified=not('RATING_STALE'=any(keys)),updated_at=now() where match_id=p_match_id;
 return jsonb_build_object('match_id',p_match_id,'revision',v.current_revision,'blocking_count',blockers,'warning_count',warnings,'issues',(select coalesce(jsonb_agg(to_jsonb(i) order by severity,status,issue_code),'[]'::jsonb) from public.match_verification_issues i where i.match_id=p_match_id and i.status='OPEN'));
end $$;



-- I. A generated registry row is not a valid/current document until its PDF bytes are uploaded and finalized.
alter table public.official_documents add column if not exists storage_ready boolean not null default false;
alter table public.official_documents add column if not exists file_checksum_sha256 text;
alter table public.official_documents add column if not exists file_size_bytes bigint;
alter table public.official_documents add column if not exists storage_finalized_at timestamptz;
create index if not exists idx_official_documents_storage_ready on public.official_documents(match_id,verification_revision,document_type) where status='CURRENT' and storage_ready;

create or replace function public.register_official_document(p_document_type text,p_tournament_id text,p_match_id text,p_storage_path text,p_source_hash text,p_source_snapshot jsonb default '{}'::jsonb,p_metadata jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments%rowtype; v_match public.matches%rowtype; v_version integer; v_code text; v_doc public.official_documents%rowtype; vrev integer; begin
 if p_document_type not in ('OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD','SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING','MATCH_REPORT','STATISTICS_REPORT','REFEREE_MATCH_REPORT','MATCH_OFFICIALS_SHEET','INCIDENT_REPORT','VERIFICATION_CERTIFICATE') then raise exception 'Unsupported document type'; end if; select * into v_t from public.tournaments where id=p_tournament_id; if not found then raise exception 'Tournament not found'; end if; if not private.phase4_can_generate_document(p_tournament_id,p_match_id) then raise exception 'You cannot generate documents for this competition'; end if; if p_match_id is not null then select * into v_match from public.matches where id=p_match_id and tournament_id=p_tournament_id; if not found then raise exception 'Match does not belong to this tournament'; end if; select current_revision into vrev from public.match_verifications where match_id=p_match_id; end if; if p_document_type='OFFICIAL_MATCH_SHEET' and p_match_id is not null and (select count(*) from public.match_lineup_submissions s where s.match_id=p_match_id and upper(s.status) in ('LOCKED','MATCH_STARTED','FINALIZED'))<2 then raise exception 'Both Phase 3 lineups must be locked'; end if; if p_document_type in ('MATCH_REPORT','STATISTICS_REPORT','VERIFICATION_CERTIFICATE') and p_match_id is not null and not exists(select 1 from public.match_verifications where match_id=p_match_id and verification_status in ('VERIFIED','PUBLISHED')) then raise exception 'Verified match required for final document'; end if; perform pg_advisory_xact_lock(hashtext(p_document_type||':'||p_tournament_id||':'||coalesce(p_match_id,''))); select coalesce(max(version),0)+1 into v_version from public.official_documents where document_type=p_document_type and tournament_id=p_tournament_id and match_id is not distinct from p_match_id; loop v_code:=private.phase4_document_code(); exit when not exists(select 1 from public.official_documents where verification_code=v_code); end loop;
 insert into public.official_documents(document_type,competition_id,tournament_id,match_id,version,storage_path,generated_by,verification_code,status,source_hash,source_snapshot,metadata,verification_revision,publication_status,checksum_sha256,storage_ready) values(p_document_type,coalesce(v_match.competition_id,v_t.competition_id,v_t.id),p_tournament_id,p_match_id,v_version,p_storage_path,auth.uid(),v_code,'SUPERSEDED',p_source_hash,coalesce(p_source_snapshot,'{}'::jsonb),coalesce(p_metadata,'{}'::jsonb),vrev,'PRIVATE',p_source_hash,false) returning * into v_doc;
 return jsonb_build_object('id',v_doc.id,'version',v_doc.version,'verification_code',v_doc.verification_code,'status','PENDING_UPLOAD','generated_at',v_doc.generated_at,'storage_path',v_doc.storage_path,'verification_revision',v_doc.verification_revision,'checksum_sha256',v_doc.checksum_sha256,'storage_ready',false);
end $$;

create or replace function public.finalize_official_document_upload(p_document_id uuid,p_file_checksum_sha256 text,p_file_size bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.official_documents%rowtype; begin select * into d from public.official_documents where id=p_document_id for update; if not found then raise exception 'Document not found'; end if; if not private.phase4_can_generate_document(d.tournament_id,d.match_id) then raise exception 'You cannot finalize this document'; end if; if nullif(trim(coalesce(p_file_checksum_sha256,'')),'') is null then raise exception 'File checksum required'; end if; perform pg_advisory_xact_lock(hashtext(d.document_type||':'||d.tournament_id||':'||coalesce(d.match_id,''))); update public.official_documents set status='SUPERSEDED',superseded_at=now(),updated_at=now() where document_type=d.document_type and tournament_id=d.tournament_id and match_id is not distinct from d.match_id and status='CURRENT' and id<>d.id; update public.official_documents set status='CURRENT',superseded_at=null,storage_ready=true,file_checksum_sha256=lower(trim(p_file_checksum_sha256)),file_size_bytes=p_file_size,storage_finalized_at=now(),publication_status=case when d.match_id is not null and exists(select 1 from public.match_verifications v where v.match_id=d.match_id and v.verification_status='PUBLISHED') then 'PUBLIC' else 'PRIVATE' end,updated_at=now() where id=d.id returning * into d; return jsonb_build_object('id',d.id,'version',d.version,'verification_code',d.verification_code,'status',d.status,'storage_ready',d.storage_ready,'file_checksum_sha256',d.file_checksum_sha256,'file_size_bytes',d.file_size_bytes,'storage_path',d.storage_path,'verification_revision',d.verification_revision,'generated_at',d.generated_at); end $$;
revoke all on function public.finalize_official_document_upload(uuid,text,bigint) from public,anon; grant execute on function public.finalize_official_document_upload(uuid,text,bigint) to authenticated;

create or replace function private.phase10_refresh_document_state() returns trigger language plpgsql security definer set search_path='' as $$
declare mid text; v public.match_verifications%rowtype; cfg public.tournament_verification_settings%rowtype; missing int; begin mid:=coalesce(new.match_id,old.match_id); if mid is null then return coalesce(new,old); end if; select * into v from public.match_verifications where match_id=mid; if not found then return coalesce(new,old); end if; cfg:=private.phase10_settings(v.tournament_id); select count(*) into missing from unnest(cfg.required_documents) req where not exists(select 1 from public.official_documents d where d.match_id=mid and d.verification_revision=v.current_revision and d.document_type=req and d.status='CURRENT' and d.storage_ready); update public.match_verifications set documents_generated=(missing=0),updated_at=now() where match_id=mid; return coalesce(new,old); end $$;

create or replace function public.publish_verified_match(p_match_id text,p_expected_revision integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.match_verifications%rowtype; cfg public.tournament_verification_settings%rowtype; missing text[]; begin if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if; select * into v from public.match_verifications where match_id=p_match_id for update; if not found or v.verification_status<>'VERIFIED' then raise exception 'Match must be VERIFIED before publication'; end if; if p_expected_revision<>v.current_revision then raise exception 'REVISION_CONFLICT'; end if; cfg:=private.phase10_settings(v.tournament_id); select array_agg(req) into missing from unnest(cfg.required_documents) req where not exists(select 1 from public.official_documents d where d.match_id=p_match_id and d.verification_revision=v.current_revision and d.document_type=req and d.status='CURRENT' and d.storage_ready); if coalesce(array_length(missing,1),0)>0 then raise exception 'REQUIRED_DOCUMENTS_MISSING_OR_NOT_UPLOADED: %',array_to_string(missing,', '); end if; update public.match_verification_revisions set status='SUPERSEDED',superseded_at=now() where match_id=p_match_id and revision<>v.current_revision and status='PUBLISHED'; update public.match_verification_revisions set status='PUBLISHED',published_by=auth.uid(),published_at=now() where match_id=p_match_id and revision=v.current_revision; update public.match_verifications set verification_status='PUBLISHED',published_at=now(),published_by=auth.uid(),documents_generated=true,updated_at=now() where match_id=p_match_id; update public.matches set publication_status='PUBLISHED',publication_revision=v.current_revision,updated_at=now() where id=p_match_id; update public.player_match_ratings set publication_status='FINAL' where match_id=p_match_id and status='CURRENT'; update public.official_documents set publication_status='PUBLIC' where match_id=p_match_id and verification_revision=v.current_revision and status='CURRENT' and storage_ready; return jsonb_build_object('match_id',p_match_id,'status','PUBLISHED','revision',v.current_revision); end $$;

create or replace function public.verify_official_document(p_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.official_documents%rowtype; t public.tournaments%rowtype; m public.matches%rowtype; ok boolean; begin select * into d from public.official_documents where verification_code=upper(trim(p_code)); if not found then return jsonb_build_object('valid',false); end if; ok:=d.status='CURRENT' and d.storage_ready; select * into t from public.tournaments where id=d.tournament_id; if d.match_id is not null then select * into m from public.matches where id=d.match_id; end if; insert into public.document_verification_logs(document_id,verification_code) values(d.id,d.verification_code); return jsonb_build_object('valid',ok,'document_type',d.document_type,'competition',coalesce(t.name,''),'match',case when d.match_id is null then null else jsonb_build_object('id',m.id,'home_team',m.home_team_name,'away_team',m.away_team_name,'date',m.match_date) end,'version',d.version,'verification_revision',d.verification_revision,'generated_at',d.generated_at,'status',d.status,'publication_status',d.publication_status,'verification_code',d.verification_code,'source_checksum_sha256',d.checksum_sha256,'file_checksum_sha256',d.file_checksum_sha256,'storage_ready',d.storage_ready); end $$;

-- J. One compact diagnostic RPC for release certification without exposing raw private event payloads.
create or replace function public.get_match_release_integrity(p_match_id text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; st public.match_statistics_state%rowtype; v public.match_verifications%rowtype; begin if auth.uid() is null or not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase5_can_read_match(p_match_id)) then raise exception 'Not authorized'; end if; select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if; select * into st from public.match_statistics_state where match_id=p_match_id; select * into v from public.match_verifications where match_id=p_match_id; return jsonb_build_object('match_id',p_match_id,'match_status',m.status,'publication_status',m.publication_status,'statistics',jsonb_build_object('state',st.calculation_status,'version',st.calculation_version,'coverage',st.coverage_level,'source_counts_match',coalesce(st.official_event_count_used,0)=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status)) and coalesce(st.analysis_event_count_used,0)=(select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null),'blocking_anomalies',(select count(*) from public.match_statistics_anomalies a where a.match_id=p_match_id and a.status='OPEN' and a.severity='BLOCKING')),'ratings',jsonb_build_object('current',(select count(*) from public.player_match_ratings r where r.match_id=p_match_id and r.status='CURRENT'),'stale',(select count(*) from public.player_match_ratings r where r.match_id=p_match_id and r.status<>'CURRENT'),'missing_for_appearances',(select count(*) from public.canonical_player_match_records p left join public.player_match_ratings r on r.match_id=p.match_id and r.tournament_player_id=p.tournament_player_id where p.match_id=p_match_id and p.appearance and p.tournament_player_id is not null and (r.id is null or r.status<>'CURRENT'))),'verification',case when v.match_id is null then null else jsonb_build_object('status',v.verification_status,'revision',v.current_revision,'documents_generated',v.documents_generated,'open_blockers',(select count(*) from public.match_verification_issues i where i.match_id=p_match_id and i.status='OPEN' and i.severity='BLOCKING')) end,'documents',jsonb_build_object('current_ready',(select count(*) from public.official_documents d where d.match_id=p_match_id and d.status='CURRENT' and d.storage_ready),'pending_or_failed',(select count(*) from public.official_documents d where d.match_id=p_match_id and not d.storage_ready))); end $$;
revoke all on function public.get_match_release_integrity(text) from public,anon; grant execute on function public.get_match_release_integrity(text) to authenticated;
