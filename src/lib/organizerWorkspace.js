/* global URLSearchParams */
import { completedMatch } from './competitionWorkspace.js';
import { compareFixtures } from './fixtureOrder.js';

const norm = value => String(value || '').trim().toLowerCase();
export const isLiveMatch = match => ['live', 'in_progress', 'in progress', '1h', '2h', 'halftime', 'half_time'].includes(norm(match.status));
export const isCancelledMatch = match => ['cancelled', 'canceled', 'postponed', 'void'].includes(norm(match.status));
export const isPendingRegistration = row => ['', 'pending', 'submitted', 'review', 'registered'].includes(norm(row.registration_status || row.status));
export function dayKey(date, timeZone = 'Africa/Lagos') {
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}
export function matchDayKey(match, timeZone = 'Africa/Lagos') {
  const value = match.match_date || match.kickoff_at || match.start_time || match.scheduled_at;
  if (!value) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dayKey(value, timeZone);
}
export function sortMatches(a, b) {
  if (a.match_date || b.match_date) return compareFixtures(a, b);
  return String(a.kickoff_at || a.start_time || a.scheduled_at || '').localeCompare(String(b.kickoff_at || b.start_time || b.scheduled_at || ''));
}
export function scopeSeasonRows(rows, season, { includeUnassigned = false } = {}) {
  if (!season) return [];
  return rows.filter(row => row.tournament_id ? row.tournament_id === season.tournament_id
    : row.season_id ? row.season_id === season.id : includeUnassigned);
}
export function organizerQueue(matches = [], registrations = [], now = new Date(), timeZone = 'Africa/Lagos') {
  const today = dayKey(now, timeZone);
  const open = matches.filter(m => !completedMatch(m) && !isCancelledMatch(m));
  const live = open.filter(isLiveMatch).sort(sortMatches);
  const todayMatches = matches.filter(m => !isCancelledMatch(m) && matchDayKey(m, timeZone) === today).sort(sortMatches);
  const upcoming = open.filter(m => !isLiveMatch(m) && matchDayKey(m, timeZone) > today).sort(sortMatches);
  // A date alone cannot tell us when a same-day match has finished.
  const needsResult = open.filter(m => !isLiveMatch(m) && matchDayKey(m, timeZone) && matchDayKey(m, timeZone) < today).sort(sortMatches);
  return { live, today: todayMatches, upcoming, needsResult, pending: registrations.filter(isPendingRegistration) };
}
export function competitionPhase(season, matches = []) {
  if (['ended', 'completed', 'finished', 'archived'].includes(norm(season?.status))) return 'after';
  const valid = matches.filter(m => !isCancelledMatch(m));
  if (valid.some(m => ['final', 'finals', 'grand final'].includes(norm(m.round_name || m.stage)) && completedMatch(m))) return 'after';
  return valid.some(m => completedMatch(m) || isLiveMatch(m)) ? 'during' : 'before';
}
export function teamSquad(players, team, registration) {
  return players.filter(p => p.team_id === team.id || (registration?.id && p.team_registration_id === registration.id));
}
export function competitionWorkspaceLink(competitionId, section = 'overview', seasonId, teamId) {
  const params = new URLSearchParams({ id: competitionId, section });
  if (seasonId) params.set('season', seasonId);
  if (teamId) params.set('team', teamId);
  return `/organizer/competition?${params}`;
}
