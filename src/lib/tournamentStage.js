import { registrationIsOpen } from '@/lib/playerRegistration';
import { COMPETITION_LIFECYCLE, nextCompetitionStatus, normalizeCompetitionStatus } from '@/lib/competitionLifecycle';

// Plain-language meaning of each stage, shown wherever an organiser moves a tournament along.
export const STAGE_INFO = {
  Draft: { short: 'Being set up', detail: 'Only you and your staff can see it. Set the format, dates and rules.' },
  Open: { short: 'Registration open', detail: 'The competition is public and teams can register.' },
  Live: { short: 'Matches being played', detail: 'Team registration closes and fixtures, results and tables are live.' },
  Completed: { short: 'Season finished', detail: 'Results are locked and the season is kept as a permanent record.' },
};

export const MOVE_NOTE = {
  Open: 'The competition becomes public and team registration opens.',
  Live: 'Team registration closes. Fixtures, results and the table go live for fans.',
  Completed: 'Results and the table are locked and the season is saved to history. Award winners should be chosen first.',
};

export function stageState(status) {
  const current = normalizeCompetitionStatus(status);
  return { current, index: COMPETITION_LIFECYCLE.indexOf(current), next: nextCompetitionStatus(current), stages: COMPETITION_LIFECYCLE };
}

// Same writes the Settings page always made: the tournament, then its linked season.
export async function moveTournamentStage(skor, tournament, next) {
  if (!tournament?.id || !next) throw new Error('Nothing to move.');
  await skor.entities.Tournament.update(tournament.id, { status: next, registration_open: next === 'Open' });
  if (tournament.season_id) await skor.entities.Season.update(tournament.season_id, { status: next });
}

// Opens or locks player registration for every team in one go.
export async function setPlayerRegistrationForAll(skor, teams, open) {
  const lock = open ? 'open' : 'locked';
  const targets = (teams || []).filter(team => team?.id);
  for (let i = 0; i < targets.length; i += 6) {
    await Promise.all(targets.slice(i, i + 6).map(team => skor.entities.Team.update(team.id, { player_registration_lock: lock, player_registration_open: open })));
  }
  return targets.length;
}

export function playerRegistrationSummary(teams = [], tournament = null) {
  const open = teams.filter(team => registrationIsOpen(team, tournament)).length;
  return { open, total: teams.length };
}
