// Coach accounts: profile, team links (approved by the team manager / organiser), dashboard, opponent scout report, public CV.
import { supabase } from '@/lib/supabase';

const call = async (name, params) => {
  const { data, error } = await supabase.rpc(name, params);
  // A function missing on the server means its database update has not been run yet.
  if (error?.code === 'PGRST202') throw new Error('This part of the coach area is still being switched on. Try again later.');
  if (error) throw error;
  return data;
};

export const COACH_ROLES = [['head_coach', 'Head coach'], ['assistant_coach', 'Assistant coach'], ['goalkeeper_coach', 'Goalkeeper coach'], ['fitness_coach', 'Fitness coach']];
export const roleLabel = (r) => (COACH_ROLES.find(([k]) => k === r) || [r, String(r || '').replace(/_/g, ' ')])[1];

export const coachDashboard = () => call('skor_coach_dashboard', {});
export const saveCoachProfile = (p) => call('skor_save_coach_profile', { p });
export const searchTeams = (q) => call('skor_coach_team_search', { p_q: q });
export const requestTeam = (teamId, role) => call('skor_request_coach_team', { p_team_id: teamId, p_role: role });
export const endTeamLink = (linkId) => call('skor_end_coach_link', { p_link_id: linkId });
export const opponentReport = (matchId, teamId) => call('skor_opponent_report', { p_match_id: matchId, p_team_id: teamId });
export const coachCv = (ref) => call('skor_coach_cv', { p_ref: ref });
export const coachRequests = (tournamentId) => call('skor_coach_link_requests', { p_tournament_id: tournamentId || null });
export const decideCoachRequest = (id, approve, reason) => call('skor_decide_coach_link', { p_link_id: id, p_approve: approve, p_reason: reason || null });

/** Plain-language lines a coach can act on, from the scout report numbers. */
export function scoutInsights(r) {
  const out = [], t = r?.goal_timing || {}, rec = r?.record || {};
  const s1 = +t.scored_first_half || 0, s2 = +t.scored_second_half || 0, c1 = +t.conceded_first_half || 0, c2 = +t.conceded_second_half || 0;
  if (s1 + s2 >= 3 && s2 >= 2 * Math.max(s1, 1)) out.push(`They score late: ${s2} of their ${s1 + s2} goals came in the second half. Keep your legs fresh and use your substitutes.`);
  if (s1 + s2 >= 3 && s1 >= 2 * Math.max(s2, 1)) out.push(`They start fast: ${s1} of their ${s1 + s2} goals came in the first half. Be ready from kick-off.`);
  if (c1 + c2 >= 3 && c1 >= 2 * Math.max(c2, 1)) out.push(`They are weak early: they conceded ${c1} of ${c1 + c2} goals in the first half. Press them from the start.`);
  if (c1 + c2 >= 3 && c2 >= 2 * Math.max(c1, 1)) out.push(`They tire late: ${c2} of the ${c1 + c2} goals they conceded came in the second half.`);
  if (+t.scored_late >= 2) out.push(`${t.scored_late} of their goals came in the last 10 minutes. Do not switch off near the end.`);
  if (+rec.failed_to_score >= 2) out.push(`They failed to score in ${rec.failed_to_score} of ${rec.p} matches. A compact defence can frustrate them.`);
  const top = (r?.scorers || [])[0];
  if (top && +top.goals >= 2) out.push(`Main threat: ${top.name}${top.number ? ` (#${top.number})` : ''}, ${top.goals} goals${+top.assists ? ` and ${top.assists} assist${+top.assists === 1 ? '' : 's'}` : ''}.`);
  if ((r?.discipline?.suspended || []).length) out.push(`Missing through suspension: ${r.discipline.suspended.join(', ')}.`);
  if (+r?.discipline?.yellow >= 2 * Math.max(+rec.p || 0, 1)) out.push(`They pick up a lot of cards (${r.discipline.yellow} yellows in ${rec.p} matches). Players who run at them can draw fouls.`);
  return out;
}

// v344 coach area: squad availability and private post-match reports (team staff only).
export const coachSquad = (teamId) => call('skor_coach_squad', { p_team_id: teamId });
export const setPlayerAvailability = (teamId, playerId, status, note) => call('skor_set_player_availability', { p_team_id: teamId, p_player_id: playerId, p_status: status, p_note: note || null });
export const coachMatchReport = (matchId, teamId) => call('skor_coach_match_report', { p_match_id: matchId, p_team_id: teamId });
export const saveCoachMatchReport = (matchId, teamId, notes, ratings) => call('skor_save_coach_match_report', { p_match_id: matchId, p_team_id: teamId, p_notes: notes || '', p_ratings: ratings || {} });

export const AVAILABILITY = [['available', 'Fit'], ['doubtful', 'Doubt'], ['injured', 'Injured'], ['unavailable', 'Away']];

/** Counts for the coach home: fit, doubtful, injured or away, suspended. Suspension wins over availability. */
export function availabilityCounts(players = []) {
  const c = { available: 0, doubtful: 0, out: 0, suspended: 0 };
  players.forEach((p) => {
    if (p.suspended) c.suspended += 1;
    else if (p.status === 'doubtful') c.doubtful += 1;
    else if (p.status === 'injured' || p.status === 'unavailable') c.out += 1;
    else c.available += 1;
  });
  return c;
}

/** Kick-off as a Date in the viewer's clock (match date + HH:MM), or null when the time is unknown. */
export function kickoffAt(date, time) {
  if (!date) return null;
  const t = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
  const d = new Date(`${String(date).slice(0, 10)}T${t ? `${t[1].padStart(2, '0')}:${t[2]}` : '12:00'}:00`);
  return Number.isNaN(d.getTime()) ? null : { at: d, timed: !!t };
}

/** "in 3 days", "in 5 h 20 min", "started" — short and plain. */
export function countdown(target, now = Date.now()) {
  if (!target) return '';
  const ms = target.getTime() - now;
  if (ms <= 0) return 'started';
  const mins = Math.round(ms / 60000), h = Math.floor(mins / 60), d = Math.floor(h / 24);
  if (d >= 2) return `in ${d} days`;
  if (h >= 1) return `in ${h} h${mins % 60 ? ` ${mins % 60} min` : ''}`;
  return `in ${mins} min`;
}
