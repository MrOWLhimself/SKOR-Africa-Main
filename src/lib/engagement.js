// Awards, accumulators, head-to-head, fan profile, feed, sponsors and highlights.
import { supabase } from '@/lib/supabase';
import { deviceId } from '@/lib/polls';

const rpc = async (name, args = {}) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };
export const origin = () => globalThis.location?.origin || 'https://skor.africa';

// Awards and Player of the Month
export const getAwards = (tournamentId) => rpc('skor_awards_public', { p_tournament_id: tournamentId, p_session: deviceId() });
export const votePotm = (roundId, playerId) => rpc('skor_potm_vote', { p_round_id: roundId, p_player: playerId, p_session: deviceId() });
export const managePotm = (tournamentId, action, { month = null, player = null } = {}) => rpc('skor_potm_manage', { p_tournament_id: tournamentId, p_action: action, p_month: month, p_player: player });

// Accumulators
export const saveAcca = (picks) => rpc('skor_save_acca', { p_picks: picks });
export const myAccas = () => rpc('skor_my_accas');
export const accaPoints = (legs) => Math.round(legs * 3 * (1 + 0.5 * (legs - 1)));

// Head-to-head
export const createH2h = (kind, tournamentId = null) => rpc('skor_h2h_create', { p_kind: kind, p_tournament_id: tournamentId });
export const acceptH2h = (code) => rpc('skor_h2h_accept', { p_code: code });
export const viewH2h = (code) => rpc('skor_h2h_view', { p_code: code });
export const myH2h = () => rpc('skor_h2h_mine');
export const h2hUrl = (code) => `${origin()}/predict?tab=h2h&h2h=${encodeURIComponent(code)}`;

// Fan profile and feed
export const getFanProfile = () => rpc('skor_fan_profile', { p_user: null });
export const getMyFeed = (limit = 40) => rpc('skor_my_feed', { p_limit: limit });

// Sponsored features
export const getFeatureSponsor = (tournamentId, feature) => rpc('skor_engagement_sponsor', { p_tournament_id: tournamentId, p_feature: feature });
export const sponsorClick = (id) => supabase.rpc('skor_engagement_sponsor_click', { p_id: id }).then(() => {}, () => {});
export const sponsorsAdmin = (tournamentId, action = 'list', row = null) => rpc('skor_engagement_sponsors_admin', { p_tournament_id: tournamentId, p_action: action, p_row: row });

// Highlights
export const getMatchHighlights = (matchId) => rpc('skor_match_highlights', { p_match: String(matchId) });
export const addHighlight = (matchId, url, title, eventId = null) => rpc('skor_add_highlight', { p_match: String(matchId), p_url: url, p_title: title, p_event_id: eventId });
export const removeHighlight = (id) => rpc('skor_remove_highlight', { p_id: id });
export const getCompetitionHighlights = (tournamentId, limit = 12) => rpc('skor_competition_highlights', { p_tournament_id: tournamentId, p_limit: limit });

/** YouTube embed URL for a watch/short/youtu.be link, or null. */
export function youtubeEmbed(url) {
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{11})/.exec(String(url || ''));
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}
