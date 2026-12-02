create or replace view public.player_season_statistics_unified with(security_invoker=true) as
with ledger as (
 select tournament_id,season_id,competition_id,profile_id, max(tournament_player_id) tournament_player_id,
 max(player_name) display_name,max(team_id) team_id,
 sum(goals) goals,sum(assists) assists,sum(yellow_cards) yellow_cards,sum(red_cards) red_cards,
 count(distinct match_id) filter(where appearance_confirmed) appearances,
 sum(minutes_played) filter(where appearance_confirmed) minutes_played,
 count(*) filter(where appearance_confirmed and clean_sheet) clean_sheets,
 count(*) filter(where appearance_confirmed and player_of_match) motm_awards,
 sum(penalties_scored) penalties_scored,sum(penalties_missed) penalties_missed
 from player_match_records where verification_status<>'disputed' and profile_id is not null group by 1,2,3,4
)
select coalesce(s.tournament_id,l.tournament_id) tournament_id,coalesce(s.season_id,l.season_id) season_id,
 coalesce(s.competition_id,l.competition_id) competition_id,coalesce(s.profile_id,l.profile_id) profile_id,
 coalesce(s.tournament_player_id,l.tournament_player_id) tournament_player_id,coalesce(s.team_id,l.team_id) team_id,
 coalesce(s.player_name,l.display_name) display_name,
 coalesce((s.source_payload#>>'{stats,goals}')::bigint,l.goals,0) goals,
 coalesce((s.source_payload#>>'{stats,assists}')::bigint,l.assists,0) assists,
 coalesce((s.source_payload#>>'{stats,yellowCards}')::bigint,l.yellow_cards,0) yellow_cards,
 coalesce((s.source_payload#>>'{stats,redCards}')::bigint,l.red_cards,0) red_cards,
 coalesce((s.source_payload#>>'{stats,matchesPlayed}')::bigint,l.appearances,0) appearances,
 coalesce((s.source_payload#>>'{stats,mvp}')::bigint,l.motm_awards,0) motm_awards,
 l.minutes_played,coalesce((s.source_payload#>>'{stats,cleanSheets}')::bigint,l.clean_sheets,0) clean_sheets,coalesce(l.penalties_scored,0) penalties_scored,coalesce(l.penalties_missed,0) penalties_missed,
 case when s.profile_id is null then 'match_center' else 'official_season_snapshot' end statistics_source,s.source_url,s.checked_at
from ledger l full join competition_source_player_snapshots s on s.tournament_id=l.tournament_id and s.profile_id=l.profile_id;
grant select on public.player_season_statistics_unified to anon,authenticated,service_role;
