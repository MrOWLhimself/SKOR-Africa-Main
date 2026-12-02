import { skor } from '@/api/skorClient';

const db = skor.supabase;

export async function getMatchStatistics(matchId) {
  const [matchRes, teamRes, playerRes, coverageRes] = await Promise.all([
    db.from('matches').select('id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,result_type,status,match_period,match_minute,match_clock_second,competition_id,tournament_id,round_name,round_number,venue').eq('id', matchId).single(),
    db.rpc('get_match_team_stats', { p_match_id: matchId }),
    db.rpc('get_public_match_player_stats', { p_match_id: matchId }),
    db.rpc('get_match_stats_coverage', { p_match_id: matchId }),
  ]);
  if (matchRes.error) throw matchRes.error;
  if (teamRes.error) throw teamRes.error;
  if (playerRes.error) throw playerRes.error;
  return {
    match: matchRes.data,
    teams: teamRes.data || [],
    players: playerRes.data || [],
    coverage: coverageRes.data || { coverage_level: 'BASIC', coverage: { official: true } },
  };
}

export async function recalculateMatchStatistics(matchId) {
  const { data, error } = await db.rpc('recalculate_match_stats', { p_match_id: matchId });
  if (error) throw error;
  return data;
}

export function subscribeMatchStatistics(matchId, onChange) {
  const channel = db.channel(`match-stats:${matchId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'match_team_statistics_v2', filter: `match_id=eq.${matchId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_match_records', filter: `match_id=eq.${matchId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'match_statistics_state', filter: `match_id=eq.${matchId}` }, onChange)
    .subscribe();
  return () => db.removeChannel(channel);
}
