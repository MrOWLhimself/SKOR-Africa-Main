// Paper Match Analysis Sheet: metrics in the same order as the printed pages (tested in tests/unit/paperSheet.test.mjs).
export const SHEET_PAGES = [
  { title: 'Page 1 · Overview', metrics: ['SHOT_ATTEMPT', 'SHOT_ON_TARGET', 'GOAL', 'CORNER', 'OFFSIDE'] },
  { title: 'Page 2 · Attack', metrics: ['PROGRESSIVE_CARRY', 'SUCCESSFUL_DRIBBLE', 'KEY_PASS', 'CHANCE_CREATED', 'THROUGH_BALL', 'TOUCH_IN_BOX'] },
  { title: 'Page 3 · Defence', metrics: ['SUCCESSFUL_TACKLE', 'INTERCEPTION', 'CLEARANCE', 'RECOVERY', 'BLOCK', 'LAST_MAN_CLEARANCE'] },
  { title: 'Page 4 · Duels / other', metrics: ['GROUND_DUEL_WON', 'AERIAL_DUEL_WON', 'DEFENSIVE_DUEL', 'PRESSURE', 'ERROR', 'ERROR_LEADING_TO_SHOT', 'ERROR_LEADING_TO_GOAL', 'CROSS'] },
];
const LABELS = { SHOT_ATTEMPT: 'Shot / attempt', SUCCESSFUL_DRIBBLE: 'Successful dribble / take-on', LAST_MAN_CLEARANCE: 'Last-man clearance', TOUCH_IN_BOX: 'Touch in box' };
export const metricLabel = (m) => LABELS[m] || String(m || '').toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
export const ALL_METRICS = SHEET_PAGES.flatMap((p) => p.metrics);

export function validateEntry({ metric, team_id, shirt, minute }) {
  if (!ALL_METRICS.includes(metric)) return 'Choose a metric';
  if (!team_id) return 'Choose the team';
  if (metric !== 'CORNER' && (shirt === '' || shirt == null)) return 'Enter the shirt number';
  if (shirt !== '' && shirt != null && !(Number(shirt) >= 0 && Number(shirt) <= 999)) return 'Shirt number is not valid';
  if (minute === '' || minute == null) return 'Enter the minute';
  const n = Number(minute);
  if (!Number.isInteger(n) || n < 0 || n > 150) return 'Minute must be 0–150';
  return null;
}

/** "Home 12 · Away 9 entries" style summary. */
export function summariseEntries(rows = [], match) {
  if (!match) return `${rows.length} entries`;
  const h = rows.filter((r) => r.team_id === match.home_team_id).length;
  return `${match.home_team_name} ${h} · ${match.away_team_name} ${rows.length - h}`;
}
