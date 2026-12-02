// SKOR Ballers (formerly Street Set): weekly football groups. All reads and writes go through server functions.
import { supabase } from '@/lib/supabase';

const rpc = async (name, args = {}) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };

export const listSets = (mine = false, search = null) => rpc('street_list_sets', { p_mine: mine, p_search: search || null });
export const getSet = (slug) => rpc('street_set_detail', { p_slug: slug });
export const createSet = (payload) => rpc('street_create_set', { p: payload });
export const updateSet = (setId, payload) => rpc('street_update_set', { p_set: setId, p: payload });
export const joinSet = (slug, code = null) => rpc('street_join_set', { p_slug: slug, p_code: code });
export const leaveSet = (setId) => rpc('street_leave_set', { p_set: setId });
export const addGuest = (setId, name) => rpc('street_add_member', { p_set: setId, p_name: name });
export const manageMember = (memberId, action, value = null) => rpc('street_manage_member', { p_member: memberId, p_action: action, p_value: value });
export const saveTeam = (setId, team) => rpc('street_save_team', { p_set: setId, p: team });
export const openSession = (setId, date = null) => rpc('street_open_session', { p_set: setId, p_date: date });
export const getSession = (sessionId) => rpc('street_session_detail', { p_session: sessionId });
export const setAttendance = (sessionId, status, memberId = null) => rpc('street_set_attendance', { p_session: sessionId, p_status: status, p_member: memberId });
export const createMatch = (sessionId, sides, minutes = null, start = true) => rpc('street_create_match', { p_session: sessionId, p_sides: sides, p_minutes: minutes, p_start: start });
export const startMatch = (matchId) => rpc('street_start_match', { p_match: matchId });
export const recordEvent = (matchId, event) => rpc('street_record_event', { p_match: matchId, p: { client_id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`, ...event } });
export const voidEvent = (eventId) => rpc('street_void_event', { p_event: eventId });
export const endMatch = (matchId) => rpc('street_end_match', { p_match: matchId });
export const correctMatch = (matchId, action, reason = null) => rpc('street_correct_match', { p_match: matchId, p_action: action, p_reason: reason });
export const closeSession = (sessionId) => rpc('street_close_session', { p_session: sessionId });
export const getStats = (setId, scope = 'all', sessionId = null, month = null) => rpc('street_stats', { p_set: setId, p_scope: scope, p_session: sessionId, p_month: month });

export const SIDE_COLORS = [
  ['Red', '#FF5060'], ['Blue', '#5BC0FF'], ['Yellow', '#FFD84D'], ['Green', '#3DDC84'], ['White', '#F2F2F2'], ['Black', '#2A2F2B'], ['Orange', '#FF9F43'], ['Purple', '#A78BFA'],
];
export const AWARDS = [
  ['king', '👑', 'King of the Pitch', (p) => `${p.rating} rating · ${p.mp} games`],
  ['golden_boot', '⚽', 'Golden Boot', (p) => `${p.g} goals`],
  ['playmaker', '🎯', 'Playmaker', (p) => `${p.a} assists`],
  ['golden_glove', '🧤', 'Golden Glove', (p) => `${p.clean_sheets} clean sheets`],
  ['mvp', '⭐', 'Most Valuable Player', (p) => `${p.mvp} Player of the Match`],
  ['winning_machine', '🔥', 'Winning Machine', (p) => `${p.win_pct}% wins · ${p.mp} games`],
];
export const TEAM_AWARDS = [
  ['team_of_day', '🏆', 'Best Team', (t) => `${t.w} wins from ${t.mp}`],
  ['highest_scoring_team', '💥', 'Highest Scoring', (t) => `${t.gf} goals`],
  ['best_defence', '🛡️', 'Best Defence', (t) => `${t.ga} conceded in ${t.mp}`],
  ['longest_streak', '📈', 'Longest Winning Streak', (t) => `${t.best_streak} in a row`],
];

// Split players into n fair-ish teams: keepers spread first, then snake draft by previous rating if known.
export function shuffleTeams(players, n = 2, ratings = new Map()) {
  const keepers = players.filter((p) => p.keeper);
  const rest = players.filter((p) => !p.keeper).sort((a, b) => (ratings.get(b.member_id) || 6) - (ratings.get(a.member_id) || 6) || Math.random() - 0.5);
  const teams = Array.from({ length: n }, () => []);
  keepers.forEach((k, i) => teams[i % n].push(k));
  rest.forEach((p, i) => { const round = Math.floor(i / n); const idx = round % 2 === 0 ? i % n : n - 1 - (i % n); teams[idx].push(p); });
  return teams;
}
