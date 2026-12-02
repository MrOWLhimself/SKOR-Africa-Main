// SKOR Predict data access: save picks, leaderboards, private leagues, reach tracking, organiser analytics.
import { supabase } from '@/lib/supabase';
import { deviceId } from '@/lib/polls';

// Analytics is loaded lazily so prediction calls never wait on it.
const trackAction = (type, meta) => { import('@/components/analytics/AnalyticsTracker').then((m) => m.trackCustomEvent(type, meta)).catch(() => null); };
const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };

export const saveMatchPrediction = async ({ matchId, home, away, extras, confidence, referral }) => {
  const saved = await rpc('skor_save_match_prediction', { p_match: String(matchId), p_home: Number(home), p_away: Number(away), p_extras: extras || {}, p_confidence: confidence || 'normal', p_referral: referral || null });
  trackAction('prediction_submit', { match_id: String(matchId), confidence: confidence || 'normal', referred: Boolean(referral), source: 'predict' });
  return saved;
};
export const getLeaderboard = ({ tournamentId = null, period = 'all', leagueId = null, limit = 50 } = {}) =>
  rpc('skor_prediction_leaderboard', { p_tournament_id: tournamentId, p_period: period, p_league: leagueId, p_limit: limit });
export const myLeagues = () => rpc('skor_my_prediction_leagues', {});
export const createLeague = (name, tournamentId = null) => rpc('skor_create_prediction_league', { p_name: name, p_tournament_id: tournamentId });
export const joinLeague = (code) => rpc('skor_join_prediction_league', { p_code: code });
export const leaveLeague = (leagueId) => rpc('skor_leave_prediction_league', { p_league: leagueId });
export const getMatchSplit = (matchId) => rpc('skor_match_prediction_split', { p_match: String(matchId) });
export const getMyPredictionResults = (days = 14) => rpc('skor_my_prediction_results', { p_days: days });
export const getPredictionWinners = (matchId) => rpc('skor_prediction_winners', { p_match: String(matchId) });
export const getPredictionAnalytics = (tournamentId) => rpc('skor_prediction_analytics', { p_tournament_id: tournamentId });
export const setPredictionsEnabled = (tournamentId, enabled) => rpc('skor_set_predictions_enabled', { p_tournament_id: tournamentId, p_enabled: enabled });
export const trackPrediction = (matchId, event, channel = null) =>
  supabase.rpc('skor_track_prediction_event', { p_match: String(matchId), p_event: event, p_session: deviceId(), p_channel: channel }).then(() => {}, () => {});

export const leagueInviteUrl = (code) => `${globalThis.location?.origin || 'https://skor.africa'}/predict?league=${encodeURIComponent(code)}`;
export const leagueInviteText = (name, code) => `Join my SKOR Predict league "${name}". Code ${code}\n${leagueInviteUrl(code)}`;
