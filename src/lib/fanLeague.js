// Fan League: daily streak, points, badges, team (department) leaderboard and live reactions.
import { supabase } from '@/lib/supabase';

const rpc = async (name, args = {}) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };

export const getFanHome = () => rpc('skor_fan_home');
export const dailyCheckin = () => rpc('skor_fan_daily_checkin');
export const setFanTeam = (tournamentId, teamId) => rpc('skor_set_fan_team', { p_tournament: String(tournamentId), p_team: String(teamId) });
export const getFanTeamOptions = (tournamentId) => rpc('skor_fan_team_options', { p_tournament: String(tournamentId) });
export const getFanLeague = ({ tournamentId = null, scope = 'fans', period = 'all' } = {}) =>
  rpc('skor_fan_league', { p_tournament: tournamentId, p_scope: scope, p_period: period });
export const reactToMatch = (matchId, type) => rpc('skor_match_react', { p_match: String(matchId), p_type: type });
export const getMatchReactions = (matchId) => rpc('skor_match_reactions', { p_match: String(matchId) });

export const REACTIONS = [
  ['fire', '🔥'], ['goal', '⚽'], ['shock', '😱'], ['clap', '👏'], ['angry', '😤'], ['love', '💚'],
];
export const SOURCE_LABELS = {
  daily_checkin: 'Daily check-in', streak_bonus: 'Streak bonus', prediction_made: 'Prediction made', prediction_exact: 'Exact score',
  prediction_result: 'Correct result', motm_vote: 'Fan MOTM vote', poll_vote: 'Poll vote', match_checkin: 'Match check-in',
  reaction: 'Live reaction', team_pick: 'Picked your team',
};
