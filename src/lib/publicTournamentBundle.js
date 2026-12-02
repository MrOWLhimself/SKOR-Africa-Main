import { supabase } from '@/lib/supabase';
import { compareFixtures } from '@/lib/fixtureOrder';
import { projectPublicTournament, mergePlayerSeasonStatistics } from '@/lib/publicTournamentProjection';

const PAGE_SIZE = 1000;

async function readTournamentRows(table, tournamentId, columns = '*', orderColumn = 'id') {
  const rows = [];
  for (let offset = 0; offset < 10000; offset += PAGE_SIZE) {
    let query = supabase.from(table).select(columns).eq('tournament_id', tournamentId).order(orderColumn);
    if (orderColumn === 'player_id') query = query.order('team_id');
    const { data, error } = await query.range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if ((data || []).length < PAGE_SIZE) return rows;
  }
  throw new Error(`${table} exceeds the public tournament page limit`);
}

export async function getPublicTournamentBundle(tournamentId) {
  // Start independent reads together rather than waiting for the edge response.
  const [response, matches, statistics, ratings, registered, standings, unified, gamesProjection] = await Promise.all([
    supabase.functions.invoke('tournament-public-api', { body: { tournament_id: tournamentId } }),
    readTournamentRows('matches', tournamentId),
    readTournamentRows('season_match_player_statistics', tournamentId, '*', 'player_id'),
    readTournamentRows('player_match_ratings', tournamentId, 'id,tournament_player_id,rating,final_rating,eligible,status'),
    readTournamentRows('tournament_players', tournamentId),
    readTournamentRows('standings', tournamentId),
    readTournamentRows('player_season_statistics_unified', tournamentId, '*', 'profile_id'),
    supabase.rpc('waug_tournament_projection_v1', {p_tournament:tournamentId}),
  ]);
  const {data,error}=response;
  if(error)throw error;
  if(data?.success===false)throw new Error(data.error||'Tournament public request failed');
  if(gamesProjection.error)throw gamesProjection.error;
  const projected=gamesProjection.data;
  const sharedStatistics = mergePlayerSeasonStatistics(statistics, unified, registered);
  // One fixture order for the tournament page and the competition page (dated first, then undated by round).
  matches.sort(compareFixtures);
  return projectPublicTournament({ ...data, players: registered, standings: projected?.standings ?? standings, groups: projected?.groups ?? data.groups }, matches, sharedStatistics,
    ratings.filter(row => row.status === 'CURRENT' && row.eligible));
}
