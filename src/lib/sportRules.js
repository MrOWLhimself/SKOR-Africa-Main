// Score rules for non-football sports (mirror of private.sport_rules / private.sport_unit_error in the database,
// which always re-checks). Used for instant feedback while the organiser types.

const RULES = {
  basketball: { kind: 'points', unit: 'quarter', regulation: 4 },
  volleyball: { kind: 'sets', unit: 'set', target: 25, deciding: 15, bestOf: 5 },
  'beach volleyball': { kind: 'sets', unit: 'set', target: 21, deciding: 15, bestOf: 3 },
  'table tennis': { kind: 'sets', unit: 'game', target: 11, deciding: 11, bestOf: 5 },
  badminton: { kind: 'sets', unit: 'game', target: 21, deciding: 21, bestOf: 3, cap: 30 },
  squash: { kind: 'sets', unit: 'game', target: 11, deciding: 11, bestOf: 5 },
  tennis: { kind: 'tennis', unit: 'set', bestOf: 3 },
};

export const sportRules = (sport) => RULES[String(sport || '').trim().toLowerCase()] || null;
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Error text for one completed set/game, or null when valid. */
export function unitError(rules, n, deciding, h, a, matchTiebreak = false) {
  const w = Math.max(h, a), l = Math.min(h, a), U = cap1(rules.unit);
  if (h < 0 || a < 0) return `${U} ${n}: scores cannot be negative`;
  if (h === a) return `${U} ${n} cannot end level (${h}-${a})`;
  if (rules.kind === 'tennis') {
    if (deciding && matchTiebreak) return w < 10 || w - l < 2 || (w > 10 && w - l !== 2) ? `Match tiebreak must be won 10+ by 2 (${h}-${a})` : null;
    return (w === 6 && l <= 4) || (w === 7 && (l === 5 || l === 6)) ? null : `Set ${n}: ${h}-${a} is not a valid tennis set (6-0 to 6-4, 7-5 or 7-6)`;
  }
  const t = deciding ? rules.deciding : rules.target;
  if (w < t) return `${U} ${n}: the winner needs at least ${t} points`;
  if (rules.cap && w === rules.cap) return null;
  if (rules.cap && w > rules.cap) return `${U} ${n}: scores stop at ${rules.cap}`;
  if (w - l < 2) return `${U} ${n}: must be won by 2 points`;
  if (w > t && w - l !== 2) return `${U} ${n}: past ${t} it ends at a 2-point lead`;
  return null;
}

/**
 * Evaluates the rows typed so far. rows: [{home:'', away:''}].
 * Returns { home, away, decided, errors: {index: text}, complete (all filled), canFinish }.
 */
export function evaluate(rules, rows, bestOf, matchTiebreak = false) {
  const errors = {}; let home = 0, away = 0, decided = false, complete = true;
  if (!rules) return { home, away, decided, errors, complete: false, canFinish: false };
  const need = Math.floor(bestOf / 2) + 1;
  rows.forEach((r, i) => {
    const filled = r.home !== '' && r.away !== '' && r.home != null && r.away != null;
    if (!filled) { complete = false; return; }
    const h = Number(r.home), a = Number(r.away);
    if (rules.kind === 'points') { home += h; away += a; if (h > 200 || a > 200 || h < 0 || a < 0) errors[i] = 'Use 0 to 200'; return; }
    if (decided) { errors[i] = 'Match already won: clear this row'; return; }
    const e = unitError(rules, i + 1, i + 1 === bestOf, h, a, matchTiebreak);
    if (e) { errors[i] = e; return; }
    if (h > a) home += 1; else away += 1;
    decided = home === need || away === need;
  });
  const anyErr = Object.keys(errors).length > 0;
  // An empty row is only a problem when a filled row comes after it (trailing empty rows are ignored for set sports).
  const lastFilled = rows.reduce((k, r, i) => (r.home !== '' && r.away !== '' && r.home != null && r.away != null ? i : k), -1);
  const gap = rows.slice(0, lastFilled + 1).some((r) => r.home === '' || r.away === '' || r.home == null || r.away == null);
  const canFinish = !anyErr && !gap && (rules.kind === 'points' ? complete && rows.length >= rules.regulation && home !== away : decided);
  return { home, away, decided, errors, complete, canFinish, need, gap };
}
