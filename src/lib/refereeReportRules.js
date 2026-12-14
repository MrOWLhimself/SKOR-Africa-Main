import { matchEventHalf } from './matchEventPeriods.js';

// Pure helpers for the referee's match report (tested in tests/unit/refereeReport.test.mjs).

/** "45+1'" style minute: added time is shown against the end of the half it belongs to. */
export function formatMinute(minute, period, half = 45) {
  if (minute === null || minute === undefined || minute === '') return '—';
  const n = Number(minute);
  if (!Number.isFinite(n)) return '—';
  const p = String(period || '').toUpperCase();
  if ((p === 'FIRST_HALF' || p === '1H') && n > half) return `${half}+${n - half}'`;
  if ((p === 'SECOND_HALF' || p === '2H') && n > half * 2) return `${half * 2}+${n - half * 2}'`;
  return `${n}'`;
}

/** Half-time score from goal events (own goals count for the other side). */
export function halfTimeScore(events = [], match = {}, half = 45) {
  const score = { home: 0, away: 0 };
  for (const e of events) {
    const type = String(e.event_type || '').toLowerCase();
    if (!['goal', 'penalty_goal', 'own_goal'].includes(type)) continue;
    // The minute decides the half: a late correction for 20' saved during the
    // second half still counts towards the half-time score.
    if (matchEventHalf({ ...e, period: e.period === '1H' ? 'FIRST_HALF' : e.period === '2H' ? 'SECOND_HALF' : e.period }, { period_duration_minutes: half }) !== 'first') continue;
    let side = e.team_id === match.home_team_id ? 'home' : e.team_id === match.away_team_id ? 'away' : null;
    if (!side) continue;
    if (type === 'own_goal') side = side === 'home' ? 'away' : 'home';
    score[side] += 1;
  }
  return score;
}

/** Short team code from the name: "University for Development Studies" -> "UDS". */
export function shortCode(name) {
  const words = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const skip = new Set(['of', 'for', 'and', 'the', 'de', 'la']);
  const sig = words.filter((w) => !skip.has(w.toLowerCase()));
  if (sig.length === 1) return sig[0].slice(0, 4).toUpperCase();
  return sig.map((w) => w[0]).join('').slice(0, 5).toUpperCase() || 'TEAM';
}
