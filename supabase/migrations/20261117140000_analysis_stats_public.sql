-- Match analysis (paper sheet or live analyst console) made visible and used in rankings when available.
-- Official stats (goals, cards, ratings, standings) are unchanged.

-- Per player per match totals from saved analysis events (deleted and suspected duplicates excluded).
create or replace view private.analysis_player_match_totals as
select s.*,
  round((s.tackles_won * 2 + s.interceptions * 2 + s.clearances * 1 + s.blocks * 1.5 + s.recoveries * 1 + s.duels_won * 1
    + s.chances_created * 3 + s.through_balls * 2 + s.dribbles * 1.5 + s.shots_on_target * 2 + s.progressive_carries * 1
    + s.passes_completed * 0.2 + s.pressures * 0.5 + s.touches_in_box * 0.5 + s.fouls_won * 0.5 - s.errors * 3)::numeric, 1) as score,
  jsonb_build_object('shots', s.shots, 'shots_on_target', s.shots_on_target, 'tackles_won', s.tackles_won, 'interceptions', s.interceptions,
    'clearances', s.clearances, 'blocks', s.blocks, 'recoveries', s.recoveries, 'duels_won', s.duels_won, 'aerial_duels_won', s.aerial_duels_won,
    'passes_completed', s.passes_completed, 'chances_created', s.chances_created, 'through_balls', s.through_balls, 'dribbles', s.dribbles,
    'progressive_carries', s.progressive_carries, 'touches_in_box', s.touches_in_box, 'crosses', s.crosses, 'pressures', s.pressures,
    'fouls_won', s.fouls_won, 'errors', s.errors, 'actions', s.actions) as stats
from (
select a.match_id, a.tournament_id, a.competition_id, a.team_id, a.tournament_player_id,
  count(*) filter (where a.event_type = 'SHOT') as shots,
  count(*) filter (where a.event_type = 'SHOT' and upper(coalesce(a.outcome, '')) in ('SAVED','GOAL','ON_TARGET','WOODWORK')) as shots_on_target,
  count(*) filter (where a.event_type = 'TACKLE' and upper(coalesce(a.outcome, 'WON')) in ('WON','SUCCESSFUL')) as tackles_won,
  count(*) filter (where a.event_type = 'INTERCEPTION') as interceptions,
  count(*) filter (where a.event_type in ('CLEARANCE','LAST_MAN_CLEARANCE')) as clearances,
  count(*) filter (where a.event_type = 'BLOCK') as blocks,
  count(*) filter (where a.event_type = 'RECOVERY') as recoveries,
  count(*) filter (where a.event_type in ('AERIAL_DUEL','GROUND_DUEL','DEFENSIVE_DUEL') and upper(coalesce(a.outcome, '')) in ('WON','SUCCESSFUL')) as duels_won,
  count(*) filter (where a.event_type = 'AERIAL_DUEL' and upper(coalesce(a.outcome, '')) in ('WON','SUCCESSFUL')) as aerial_duels_won,
  count(*) filter (where a.event_type = 'PASS' and upper(coalesce(a.outcome, '')) in ('COMPLETED','SUCCESSFUL')) as passes_completed,
  count(*) filter (where a.event_type in ('CHANCE_CREATED','KEY_PASS')) as chances_created,
  count(*) filter (where a.event_type = 'THROUGH_BALL') as through_balls,
  count(*) filter (where a.event_type = 'DRIBBLE' and upper(coalesce(a.outcome, 'SUCCESSFUL')) in ('SUCCESSFUL','WON','COMPLETED')) as dribbles,
  count(*) filter (where a.event_type = 'PROGRESSIVE_CARRY') as progressive_carries,
  count(*) filter (where a.event_type = 'TOUCH_IN_BOX') as touches_in_box,
  count(*) filter (where a.event_type = 'CROSS') as crosses,
  count(*) filter (where a.event_type = 'PRESSURE') as pressures,
  count(*) filter (where a.event_type = 'FOUL_WON') as fouls_won,
  count(*) filter (where a.event_type in ('ERROR','ERROR_LEADING_TO_SHOT','ERROR_LEADING_TO_GOAL')) as errors,
  count(*) as actions,
  bool_or(coalesce(a.metadata->>'paper_sheet', '') = 'true') as from_paper_sheet
from public.match_analysis_events a
where a.deleted_at is null and not coalesce(a.duplicate_suspected, false) and a.tournament_player_id is not null
group by a.match_id, a.tournament_id, a.competition_id, a.team_id, a.tournament_player_id
) s;

-- Public: analysis for one match (team totals + players). Only for matches that have started.
create or replace function public.skor_match_analysis_public(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with m as (select * from public.matches where id = p_match_id and waug_event_id is null
               and (actual_kickoff_at is not null or lower(coalesce(status, '')) in ('live','completed','finished','ft','ended'))),
  rows as (select t.*, tp.display_name, tp.jersey_number, tp.profile_id, tp.position
           from private.analysis_player_match_totals t join m on m.id = t.match_id
           left join public.tournament_players tp on tp.id = t.tournament_player_id)
  select jsonb_build_object(
    'has_analysis', exists (select 1 from rows),
    'from_paper_sheet', coalesce((select bool_or(from_paper_sheet) from rows), false),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('team_id', team_id, 'totals', totals)) from (
        select r.team_id, jsonb_build_object('shots', sum(r.shots), 'shots_on_target', sum(r.shots_on_target), 'tackles_won', sum(r.tackles_won),
          'interceptions', sum(r.interceptions), 'clearances', sum(r.clearances), 'blocks', sum(r.blocks), 'duels_won', sum(r.duels_won),
          'passes_completed', sum(r.passes_completed), 'chances_created', sum(r.chances_created), 'dribbles', sum(r.dribbles),
          'crosses', sum(r.crosses), 'pressures', sum(r.pressures), 'fouls_won', sum(r.fouls_won), 'recoveries', sum(r.recoveries), 'errors', sum(r.errors), 'actions', sum(r.actions)) totals
        from rows r group by r.team_id) z), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object('tournament_player_id', r.tournament_player_id, 'profile_id', r.profile_id, 'team_id', r.team_id,
        'name', r.display_name, 'shirt', r.jersey_number, 'position', r.position, 'score', r.score,
        'stats', r.stats) order by r.score desc) from rows r), '[]'::jsonb))
$$;
grant execute on function public.skor_match_analysis_public(text) to anon, authenticated;

-- Public: career analysis totals for one permanent player profile.
create or replace function public.skor_player_analysis_profile(p_profile_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with rows as (select t.* from private.analysis_player_match_totals t join public.tournament_players tp on tp.id = t.tournament_player_id
                join public.matches m on m.id = t.match_id where tp.profile_id = p_profile_id and m.waug_event_id is null)
  select jsonb_build_object('matches', count(distinct match_id), 'score', coalesce(sum(score), 0),
    'stats', jsonb_build_object('shots', coalesce(sum(shots),0), 'shots_on_target', coalesce(sum(shots_on_target),0), 'tackles_won', coalesce(sum(tackles_won),0),
      'interceptions', coalesce(sum(interceptions),0), 'clearances', coalesce(sum(clearances),0), 'blocks', coalesce(sum(blocks),0), 'recoveries', coalesce(sum(recoveries),0),
      'duels_won', coalesce(sum(duels_won),0), 'passes_completed', coalesce(sum(passes_completed),0), 'chances_created', coalesce(sum(chances_created),0),
      'dribbles', coalesce(sum(dribbles),0), 'progressive_carries', coalesce(sum(progressive_carries),0), 'pressures', coalesce(sum(pressures),0),
      'errors', coalesce(sum(errors),0), 'actions', coalesce(sum(actions),0)))
  from rows
$$;
grant execute on function public.skor_player_analysis_profile(text) to anon, authenticated;

-- Public: per-profile analysis totals and score for rankings (all-time, or one competition / edition).
create or replace function public.skor_player_analysis_scores(p_competition_id text default null, p_tournament_id text default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  with rows as (select coalesce(tp.profile_id, t.tournament_player_id) as pid, tp.display_name, tm.name as team_name, t.*
                from private.analysis_player_match_totals t
                join public.tournament_players tp on tp.id = t.tournament_player_id
                join public.matches m on m.id = t.match_id
                left join public.teams tm on tm.id = t.team_id
                where m.waug_event_id is null
                  and (p_competition_id is null or t.competition_id = p_competition_id)
                  and (p_tournament_id is null or t.tournament_id = p_tournament_id))
  select coalesce(jsonb_agg(jsonb_build_object('profile_id', pid, 'name', name, 'team_name', team_name, 'matches', matches, 'score', score,
      'tackles_won', tackles_won, 'interceptions', interceptions, 'clearances', clearances, 'blocks', blocks, 'recoveries', recoveries,
      'defensive_actions', tackles_won + interceptions + clearances + blocks + recoveries, 'duels_won', duels_won, 'chances_created', chances_created,
      'dribbles', dribbles, 'shots_on_target', shots_on_target, 'passes_completed', passes_completed, 'errors', errors)), '[]'::jsonb)
  from (select pid, max(display_name) name, max(team_name) team_name, count(distinct match_id) matches,
          sum(score) score,
          sum(tackles_won) tackles_won, sum(interceptions) interceptions, sum(clearances) clearances, sum(blocks) blocks, sum(recoveries) recoveries,
          sum(duels_won) duels_won, sum(chances_created) chances_created, sum(dribbles) dribbles, sum(shots_on_target) shots_on_target,
          sum(passes_completed) passes_completed, sum(errors) errors
        from rows group by pid) z
$$;
grant execute on function public.skor_player_analysis_scores(text, text) to anon, authenticated;
