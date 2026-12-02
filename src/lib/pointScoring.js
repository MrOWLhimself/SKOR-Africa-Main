import { supabase } from '@/lib/supabase';

// Point-by-point scoring (volleyball, beach volleyball, table tennis, badminton, squash, tennis).
// The database replays every rally with the sport's rules; these helpers only call it.

export const POINT_SPORTS = ['volleyball', 'beach volleyball', 'table tennis', 'badminton', 'squash', 'tennis'];
export const supportsPoints = (sport) => POINT_SPORTS.includes(String(sport || '').trim().toLowerCase());

export const ACTION_LABEL = {
  point: 'Point', kill: 'Kill', ace: 'Ace', block: 'Block', service_error: 'Service error', attack_error: 'Attack error',
  net_fault: 'Net / fault', ball_handling: 'Ball handling', winner: 'Winner', service_ace: 'Service ace', unforced_error: 'Unforced error',
  service_fault: 'Service fault', smash: 'Smash', stroke: 'Stroke', error: 'Error', let_conduct: 'Conduct / no let',
  double_fault: 'Double fault', forced_error: 'Forced error',
};
export const actionLabel = (t) => ACTION_LABEL[t] || String(t || '').replace(/_/g, ' ');

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

export const getPointState = (matchId) => call('skor_point_state', { p_match_id: matchId });
export const setupPoints = (matchId, bestOf, firstServer, matchTiebreak = false) =>
  call('skor_point_setup', { p_match_id: matchId, p_best_of: bestOf, p_first_server: firstServer, p_match_tiebreak: matchTiebreak });
export const addPoint = (matchId, side, type = 'point', playerId = null) =>
  call('skor_point_add', { p_match_id: matchId, p_by_side: side, p_type: type, p_player_id: playerId });
export const undoPoint = (matchId) => call('skor_point_undo', { p_match_id: matchId });
