// Banter threads and SKOR Fantasy data access.
import { supabase } from '@/lib/supabase';

const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };

// Banter
export const getBanter = ({ tournamentId, matchId = null, before = null, limit = 40 }) =>
  rpc('skor_banter_feed', { p_tournament_id: tournamentId, p_match: matchId, p_before: before, p_limit: limit });
export const postBanter = ({ tournamentId, matchId = null, body, side = null, replyTo = null }) =>
  rpc('skor_banter_post', { p_tournament_id: tournamentId, p_match: matchId, p_body: body, p_side: side, p_reply_to: replyTo });
export const reactBanter = (messageId, emoji) => rpc('skor_banter_react', { p_message: messageId, p_emoji: emoji });
export const reportBanter = (messageId, reason = 'abuse') => rpc('skor_banter_report', { p_message: messageId, p_reason: reason });
export const deleteBanter = (messageId) => rpc('skor_banter_delete', { p_message: messageId });
export const moderateBanter = (messageId, action, muteHours = null) => rpc('skor_banter_moderate', { p_message: messageId, p_action: action, p_mute_hours: muteHours });
export const getBanterAnalytics = (tournamentId) => rpc('skor_banter_analytics', { p_tournament_id: tournamentId });
export const setBanterEnabled = (tournamentId, enabled) => rpc('skor_set_banter_enabled', { p_tournament_id: tournamentId, p_enabled: enabled });

// Fantasy
export const getFantasy = (tournamentId) => rpc('skor_fantasy_state', { p_tournament_id: tournamentId });
export const saveFantasyTeam = (tournamentId, name, players) => rpc('skor_fantasy_save_team', { p_tournament_id: tournamentId, p_name: name, p_players: players });
export const getFantasyLeaderboard = ({ tournamentId, leagueId = null, round = null, limit = 50 }) =>
  rpc('skor_fantasy_leaderboard', { p_tournament_id: tournamentId, p_league: leagueId, p_round: round, p_limit: limit });
export const getFantasyAnalytics = (tournamentId) => rpc('skor_fantasy_analytics', { p_tournament_id: tournamentId });
export const setFantasyEnabled = (tournamentId, enabled) => rpc('skor_set_fantasy_enabled', { p_tournament_id: tournamentId, p_enabled: enabled });
