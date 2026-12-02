-- Detailed match statistics: every official event (match_events) and every analysis event (match_analysis_events)
-- now fills the team statistics and per-player match records; possession goes into team stats; player ratings
-- (and through them, the competition rankings) are recalculated after each match update.
-- Where the same action is captured both officially and by an analyst, the larger count is used (no double counting).

alter table public.match_team_statistics_v2 add column if not exists possession numeric;
alter table public.match_team_statistics_v2 add column if not exists fouls_won integer;
alter table public.match_team_statistics_v2 add column if not exists crosses integer;

create or replace function private.skor_detailed_match_stats_v1(p_match_id text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches%rowtype; n_players int := 0; n_analysis int := 0; poss jsonb; adv boolean;
begin
  select * into m from public.matches where id = p_match_id;
  if not found then return jsonb_build_object('status', 'MATCH_NOT_FOUND'); end if;
  select count(*) into n_analysis from public.match_analysis_events a where a.match_id = p_match_id and a.deleted_at is null;
  adv := n_analysis > 0;

  create temp table if not exists skor_stat_stream (team_id text, player_id text, src text, code text, outcome text) on commit drop;
  delete from skor_stat_stream;
  insert into skor_stat_stream
  select e.team_id, e.player_id, 'O', lower(e.event_type), lower(coalesce(e.event_outcome, ''))
  from public.match_events e
  where e.match_id = p_match_id and e.team_id is not null
    and (e.status is null or lower(e.status) in ('approved', 'confirmed', 'verified', 'published'))
    and upper(coalesce(e.period, '')) not in ('PENALTIES', 'PENALTY_SHOOTOUT');
  insert into skor_stat_stream
  select a.team_id, coalesce(a.tournament_player_id, a.player_id), 'A', upper(a.event_type), upper(coalesce(a.outcome, ''))
  from public.match_analysis_events a where a.match_id = p_match_id and a.deleted_at is null;

  -- One row per team (player_id null) and per player with every counted stat; greatest(official, analysis).
  create temp table if not exists skor_stat_rows (team_id text, player_id text, is_team boolean, s jsonb) on commit drop;
  delete from skor_stat_rows;
  insert into skor_stat_rows
  select team_id, player_id, grouping(player_id) = 1, jsonb_build_object(
    'shots', greatest(count(*) filter (where src='O' and code in ('shot_on_target','shot_off_target','shot_blocked','shot_woodwork','goal','penalty_goal','penalty_miss','shot')),
                      count(*) filter (where src='A' and code='SHOT')),
    'shots_on_target', greatest(count(*) filter (where src='O' and code in ('shot_on_target','goal','penalty_goal')),
                                count(*) filter (where src='A' and code='SHOT' and outcome in ('GOAL','SAVED'))),
    'shots_off_target', greatest(count(*) filter (where src='O' and code in ('shot_off_target','penalty_miss')), count(*) filter (where src='A' and code='SHOT' and outcome='OFF_TARGET')),
    'shots_blocked', greatest(count(*) filter (where src='O' and code='shot_blocked'), count(*) filter (where src='A' and code='SHOT' and outcome='BLOCKED')),
    'shots_woodwork', greatest(count(*) filter (where src='O' and code='shot_woodwork'), count(*) filter (where src='A' and code='SHOT' and outcome='WOODWORK')),
    'passes_attempted', greatest(count(*) filter (where src='O' and code in ('pass_completed','pass_failed')), count(*) filter (where src='A' and code='PASS')),
    'passes_completed', greatest(count(*) filter (where src='O' and code='pass_completed'), count(*) filter (where src='A' and code='PASS' and outcome='COMPLETED')),
    'key_passes', greatest(count(*) filter (where src='O' and code in ('key_pass','big_chance_created','chance_created')), count(*) filter (where src='A' and code='CHANCE_CREATED')),
    'through_balls', count(*) filter (where src='O' and code='through_ball'),
    'crosses_attempted', greatest(count(*) filter (where src='O' and code in ('cross','cross_completed','cross_failed')), count(*) filter (where src='A' and code='CROSS')),
    'crosses_completed', greatest(count(*) filter (where src='O' and code='cross_completed'), count(*) filter (where src='A' and code='CROSS' and outcome='COMPLETED')),
    'dribbles_attempted', greatest(count(*) filter (where src='O' and code in ('dribble','dribble_success','dribble_failed')), count(*) filter (where src='A' and code='DRIBBLE')),
    'dribbles_completed', greatest(count(*) filter (where src='O' and code='dribble_success'), count(*) filter (where src='A' and code='DRIBBLE' and outcome='SUCCESSFUL')),
    'tackles_attempted', greatest(count(*) filter (where src='O' and code in ('tackle','tackle_won','tackle_lost')), count(*) filter (where src='A' and code='TACKLE')),
    'tackles_won', greatest(count(*) filter (where src='O' and code in ('tackle_won','tackle')), count(*) filter (where src='A' and code='TACKLE' and outcome='WON')),
    'interceptions', greatest(count(*) filter (where src='O' and code='interception'), count(*) filter (where src='A' and code='INTERCEPTION')),
    'clearances', greatest(count(*) filter (where src='O' and code='clearance'), count(*) filter (where src='A' and code in ('CLEARANCE','LAST_MAN_ACTION'))),
    'blocks', greatest(count(*) filter (where src='O' and code='block'), count(*) filter (where src='A' and code in ('BLOCK','BLOCKED_SHOT','BLOCKED_CROSS'))),
    'recoveries', greatest(count(*) filter (where src='O' and code in ('recovery','ball_recovery')), count(*) filter (where src='A' and code in ('RECOVERY','BALL_WON'))),
    'pressures', count(*) filter (where src='A' and code='PRESSURE'),
    'successful_pressures', count(*) filter (where src='A' and code='PRESSURE' and outcome='SUCCESSFUL'),
    'ground_duels', count(*) filter (where src='A' and code in ('GROUND_DUEL','DEFENSIVE_DUEL','OFFENSIVE_DUEL','FIFTY_FIFTY')),
    'ground_duels_won', count(*) filter (where src='A' and code in ('GROUND_DUEL','DEFENSIVE_DUEL','OFFENSIVE_DUEL','FIFTY_FIFTY') and outcome='WON'),
    'aerial_duels', count(*) filter (where src='A' and code='AERIAL_DUEL'),
    'aerial_duels_won', count(*) filter (where src='A' and code='AERIAL_DUEL' and outcome='WON'),
    'fouls_committed', greatest(count(*) filter (where src='O' and code='foul'), 0),
    'fouls_won', greatest(count(*) filter (where src='O' and code='foul_won'), count(*) filter (where src='A' and code='FOUL_WON')),
    'offsides', greatest(count(*) filter (where src='O' and code='offside'), count(*) filter (where src='A' and code='OFFSIDE')),
    'corners', count(*) filter (where src='O' and code='corner'),
    'goalkeeper_saves', greatest(count(*) filter (where src='O' and code in ('goalkeeper_save','save','penalty_save')), count(*) filter (where src='A' and code='SAVE')),
    'claims', count(*) filter (where src='A' and code in ('CATCH','HIGH_CLAIM','CROSS_CLAIM')),
    'punches', count(*) filter (where src='A' and code='PUNCH'),
    'distributions_attempted', count(*) filter (where src='A' and code='DISTRIBUTION'),
    'distributions_completed', count(*) filter (where src='A' and code='DISTRIBUTION' and outcome='SUCCESSFUL'),
    'errors', count(*) filter (where src='A' and code='ERROR'),
    'possession_losses', count(*) filter (where src='A' and code='POSSESSION_LOSS'),
    'penalties_scored', count(*) filter (where src='O' and code='penalty_goal'),
    'penalties_missed', count(*) filter (where src='O' and code='penalty_miss'),
    'penalties_saved', count(*) filter (where src='O' and code='penalty_save'),
    'analysis_events', count(*) filter (where src='A'),
    'official_events', count(*) filter (where src='O')
  )
  from skor_stat_stream
  group by grouping sets ((team_id), (team_id, player_id));

  -- Player match records (only rows that exist: lineups, substitutes, event participants).
  update public.player_match_records r set
    shots = (x.s->>'shots')::int, shots_on_target = (x.s->>'shots_on_target')::int, shots_off_target = (x.s->>'shots_off_target')::int,
    shots_blocked = (x.s->>'shots_blocked')::int, shots_woodwork = (x.s->>'shots_woodwork')::int,
    passes_attempted = (x.s->>'passes_attempted')::int, passes_completed = (x.s->>'passes_completed')::int,
    passes_failed = greatest(0, (x.s->>'passes_attempted')::int - (x.s->>'passes_completed')::int),
    pass_accuracy = case when (x.s->>'passes_attempted')::int > 0 then round(100.0 * (x.s->>'passes_completed')::int / (x.s->>'passes_attempted')::int, 1) end,
    key_passes = (x.s->>'key_passes')::int, through_balls = (x.s->>'through_balls')::int,
    crosses_attempted = (x.s->>'crosses_attempted')::int, crosses_completed = (x.s->>'crosses_completed')::int,
    cross_accuracy = case when (x.s->>'crosses_attempted')::int > 0 then round(100.0 * (x.s->>'crosses_completed')::int / (x.s->>'crosses_attempted')::int, 1) end,
    dribbles_attempted = (x.s->>'dribbles_attempted')::int, dribbles_completed = (x.s->>'dribbles_completed')::int,
    dribble_success_rate = case when (x.s->>'dribbles_attempted')::int > 0 then round(100.0 * (x.s->>'dribbles_completed')::int / (x.s->>'dribbles_attempted')::int, 1) end,
    tackles_attempted = (x.s->>'tackles_attempted')::int, tackles_won = (x.s->>'tackles_won')::int,
    tackle_success = case when (x.s->>'tackles_attempted')::int > 0 then round(100.0 * (x.s->>'tackles_won')::int / (x.s->>'tackles_attempted')::int, 1) end,
    interceptions = (x.s->>'interceptions')::int, clearances = (x.s->>'clearances')::int, blocks = (x.s->>'blocks')::int,
    recoveries = (x.s->>'recoveries')::int, pressures = (x.s->>'pressures')::int, successful_pressures = (x.s->>'successful_pressures')::int,
    ground_duels = (x.s->>'ground_duels')::int, ground_duels_won = (x.s->>'ground_duels_won')::int,
    aerial_duels = (x.s->>'aerial_duels')::int, aerial_duels_won = (x.s->>'aerial_duels_won')::int,
    fouls_committed = (x.s->>'fouls_committed')::int, fouls_won = (x.s->>'fouls_won')::int, offsides = (x.s->>'offsides')::int,
    goalkeeper_saves = greatest(coalesce(r.goalkeeper_saves, 0), (x.s->>'goalkeeper_saves')::int),
    claims = (x.s->>'claims')::int, punches = (x.s->>'punches')::int,
    distributions_attempted = (x.s->>'distributions_attempted')::int, distributions_completed = (x.s->>'distributions_completed')::int,
    errors = (x.s->>'errors')::int, possession_losses = (x.s->>'possession_losses')::int,
    penalties_scored = (x.s->>'penalties_scored')::int, penalties_missed = (x.s->>'penalties_missed')::int, penalties_saved = (x.s->>'penalties_saved')::int,
    analysis_event_count_used = (x.s->>'analysis_events')::int, official_event_count_used = (x.s->>'official_events')::int,
    coverage_level = case when adv then 'ADVANCED' else coalesce(r.coverage_level, 'BASIC') end,
    last_calculated_at = now()
  from skor_stat_rows x
  where r.match_id = p_match_id and not x.is_team and x.player_id is not null and r.tournament_player_id = x.player_id;
  get diagnostics n_players = row_count;
  -- Players in the match with no counted actions still move to the match coverage level.
  if adv then update public.player_match_records set coverage_level = 'ADVANCED' where match_id = p_match_id and coverage_level is distinct from 'ADVANCED'; end if;

  -- Possession from the Match Desk possession log.
  select case when sum(dur) > 0 then jsonb_build_object(
           'home_pct', round(100.0 * coalesce(sum(dur) filter (where team_id = m.home_team_id), 0) / sum(dur), 1),
           'away_pct', round(100.0 * coalesce(sum(dur) filter (where team_id = m.away_team_id), 0) / sum(dur), 1)) end
    into poss
  from (select s.team_id, greatest(0, coalesce(s.end_clock_seconds, s.start_clock_seconds) - s.start_clock_seconds) dur
        from public.match_possession_spells s where s.match_id = p_match_id and s.team_id is not null) z;

  -- Team statistics.
  update public.match_team_statistics_v2 t set
    shots = (x.s->>'shots')::int, shots_on_target = (x.s->>'shots_on_target')::int, shots_off_target = (x.s->>'shots_off_target')::int,
    shots_blocked = (x.s->>'shots_blocked')::int, shots_woodwork = (x.s->>'shots_woodwork')::int,
    passes_attempted = (x.s->>'passes_attempted')::int, passes_completed = (x.s->>'passes_completed')::int,
    pass_accuracy = case when (x.s->>'passes_attempted')::int > 0 then round(100.0 * (x.s->>'passes_completed')::int / (x.s->>'passes_attempted')::int, 1) end,
    key_passes = (x.s->>'key_passes')::int,
    crosses_attempted = (x.s->>'crosses_attempted')::int, crosses_completed = (x.s->>'crosses_completed')::int, crosses = (x.s->>'crosses_attempted')::int,
    cross_accuracy = case when (x.s->>'crosses_attempted')::int > 0 then round(100.0 * (x.s->>'crosses_completed')::int / (x.s->>'crosses_attempted')::int, 1) end,
    dribbles_attempted = (x.s->>'dribbles_attempted')::int, dribbles_successful = (x.s->>'dribbles_completed')::int,
    tackles = (x.s->>'tackles_attempted')::int, tackles_won = (x.s->>'tackles_won')::int,
    interceptions = (x.s->>'interceptions')::int, clearances = (x.s->>'clearances')::int, blocks = (x.s->>'blocks')::int,
    recoveries = (x.s->>'recoveries')::int, pressures = (x.s->>'pressures')::int, successful_pressures = (x.s->>'successful_pressures')::int,
    ground_duels = (x.s->>'ground_duels')::int, ground_duels_won = (x.s->>'ground_duels_won')::int,
    aerial_duels = (x.s->>'aerial_duels')::int, aerial_duels_won = (x.s->>'aerial_duels_won')::int,
    fouls = (x.s->>'fouls_committed')::int, fouls_won = (x.s->>'fouls_won')::int, offsides = (x.s->>'offsides')::int,
    corners = (x.s->>'corners')::int, saves = (x.s->>'goalkeeper_saves')::int, errors = (x.s->>'errors')::int,
    possession = case when poss is not null and t.team_id = m.home_team_id then nullif(poss->>'home_pct', '')::numeric
                      when poss is not null and t.team_id = m.away_team_id then nullif(poss->>'away_pct', '')::numeric else t.possession end,
    coverage_level = case when adv then 'ADVANCED' else t.coverage_level end,
    analysis_event_count_used = (x.s->>'analysis_events')::int,
    data_completeness = case when adv then 100 else 50 end,
    last_calculated_at = now(), updated_at = now()
  from skor_stat_rows x
  where t.match_id = p_match_id and x.is_team and t.team_id = x.team_id;

  return jsonb_build_object('status', 'CURRENT', 'player_rows', n_players, 'analysis_events', n_analysis, 'coverage', case when adv then 'ADVANCED' else 'BASIC' end);
end $function$;

-- Hook into the existing recalculation (runs every minute from the stats queue), then refresh ratings and
-- the average rating used by rankings for the players in this match.
do $$ declare d text; anchor text := $a$return jsonb_build_object('status','CURRENT','coverage_level','BASIC'$a$; begin
  d := pg_get_functiondef('private.phase8_recalculate_match_stats(text)'::regprocedure);
  if position('skor_detailed_match_stats_v1' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 then raise exception 'phase8 anchor not unique'; end if;
  d := replace(d, anchor, $b$begin perform private.skor_detailed_match_stats_v1(m.id); exception when others then raise warning 'detailed stats for % failed: %', m.id, sqlerrm; end;
 if m.actual_kickoff_at is not null or lower(coalesce(m.status,'')) in ('completed','finished','ended','full_time','closed','ft') then
   begin perform public.recalculate_match_ratings(m.id); exception when others then raise warning 'ratings for % failed: %', m.id, sqlerrm; end;
   update public.tournament_players tp set avg_rating = x.avg_rating, rating_count = x.n
   from (select r.tournament_player_id, round(avg(r.final_rating), 2) avg_rating, count(*)::int n from public.player_match_ratings r
         where r.eligible and r.status = 'CURRENT' and r.tournament_player_id in (select tournament_player_id from public.player_match_records where match_id = m.id)
         group by r.tournament_player_id) x
   where tp.id = x.tournament_player_id and (tp.avg_rating, tp.rating_count) is distinct from (x.avg_rating, x.n);
 end if;
 $b$ || anchor);
  execute d;
end $$;

-- Open possession spell at full time runs to the match clock (applied as a follow-up patch).
do $$ declare d text; old text := $a$greatest(0, coalesce(s.end_clock_seconds, s.start_clock_seconds) - s.start_clock_seconds) dur$a$; begin
  d := pg_get_functiondef('private.skor_detailed_match_stats_v1(text)'::regprocedure);
  if position(old in d) = 0 then return; end if;
  d := replace(d, old, $b$greatest(0, coalesce(s.end_clock_seconds, coalesce(m.match_minute, 0) * 60 + coalesce(m.match_clock_second, 0)) - s.start_clock_seconds) dur$b$);
  execute d;
end $$;
