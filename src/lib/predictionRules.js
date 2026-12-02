// SKOR Predict scoring. Mirrors private.football_pick_points in the database so the slip can
// show what a pick is worth before it is submitted. Points only: there is no money in SKOR Predict.

export const CONFIDENCE = {
  normal: { label: '1× Normal', mult: 1, miss: 0, hint: 'No risk' },
  high: { label: '2× High', mult: 2, miss: -2, hint: 'Double the result points, lose 2 if the result is wrong' },
  max: { label: '3× Max', mult: 3, miss: -5, hint: 'Triple the result points, lose 5 if the result is wrong' },
};
export const SIDE_POINTS = { btts: 1, over_under: 1, first_scorer: 3, motm: 2 };
export const RESULT_POINTS = 3;
export const EXACT_BONUS = 4;

export const outcomeOf = (h, a) => (h > a ? 'home' : a > h ? 'away' : 'draw');
const norm = (v) => String(v ?? '').trim().toLowerCase();
const isScore = (v) => v !== '' && v !== null && v !== undefined && Number.isInteger(Number(v)) && Number(v) >= 0;

/** Points for a pick against a result. Returns { points, outcome, items: [{ key, label, points }] }. */
export function scorePick(pick, result) {
  const ph = Number(pick.home), pa = Number(pick.away), ah = Number(result.home), aa = Number(result.away);
  const extras = pick.extras || {};
  const items = [];
  const po = outcomeOf(ph, pa), ao = outcomeOf(ah, aa);
  let main = 0;
  if (po === ao) { main = RESULT_POINTS; items.push({ key: 'outcome', label: 'Correct result', points: RESULT_POINTS }); }
  if (ph === ah && pa === aa) { main += EXACT_BONUS; items.push({ key: 'exact', label: 'Exact score', points: EXACT_BONUS }); }
  const conf = CONFIDENCE[pick.confidence] || CONFIDENCE.normal;
  if (conf.mult > 1) {
    if (po === ao) { items.push({ key: 'boost', label: `${conf.mult}× confidence`, points: main * (conf.mult - 1) }); main *= conf.mult; }
    else { main = conf.miss; items.push({ key: 'boost', label: `${conf.mult}× confidence missed`, points: main }); }
  }
  let total = main;
  const btts = norm(extras.btts);
  if ((btts === 'yes' || btts === 'no') && (btts === 'yes') === (ah > 0 && aa > 0)) { total += 1; items.push({ key: 'btts', label: 'Both teams to score', points: 1 }); }
  const ou = norm(extras.over_under);
  if ((ou === 'over' || ou === 'under') && (ou === 'over') === (ah + aa > 2)) { total += 1; items.push({ key: 'over_under', label: 'Over/under 2.5', points: 1 }); }
  if (norm(extras.first_scorer) && result.firstScorer && norm(extras.first_scorer) === norm(result.firstScorer)) { total += 3; items.push({ key: 'first_scorer', label: 'First goalscorer', points: 3 }); }
  if (norm(extras.motm) && result.motm && norm(extras.motm) === norm(result.motm)) { total += 2; items.push({ key: 'motm', label: 'Player of the match', points: 2 }); }
  return { points: total, outcome: ao, items };
}

/** Best and worst case for a slip, shown before the fan submits. Null until both scores are entered. */
export function slipRange(pick) {
  if (!isScore(pick.home) || !isScore(pick.away)) return null;
  const conf = CONFIDENCE[pick.confidence] || CONFIDENCE.normal;
  const extras = pick.extras || {};
  const side = Object.entries(SIDE_POINTS).reduce((sum, [k, v]) => sum + (norm(extras[k]) ? v : 0), 0);
  return { best: (RESULT_POINTS + EXACT_BONUS) * conf.mult + side, worst: conf.miss, side };
}

/** Kickoff in Lagos time (WAT, UTC+1). Null when the date is missing. */
export function kickoffAt(match) {
  if (!match?.match_date) return null;
  const hit = /^(\d{1,2}):(\d{2})/.exec(String(match.match_time || ''));
  const t = hit ? `${hit[1].padStart(2, '0')}:${hit[2]}` : '23:59';
  const d = new Date(`${match.match_date}T${t}:00+01:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function closesIn(match, now = Date.now()) {
  const k = kickoffAt(match);
  if (!k) return null;
  const ms = k.getTime() - now;
  if (ms <= 0) return 'Closed';
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d >= 1) return `Closes in ${d}d ${h % 24}h`;
  if (h >= 1) return `Closes in ${h}h ${m % 60}m`;
  return `Closes in ${m}m`;
}

export function predictionStatus(p) {
  if (!p?.is_settled) return { tone: 'pending', label: 'Awaiting result' };
  if (p.actual_outcome === 'void') return { tone: 'void', label: 'Void · match not played' };
  const pts = Number(p.points_awarded || 0);
  if (p.actual_payload?.items?.some((i) => i.key === 'exact')) return { tone: 'win', label: `Exact score · ${pts > 0 ? '+' : ''}${pts} pts` };
  if (p.actual_outcome === p.predicted_outcome) return { tone: 'win', label: `Correct · ${pts > 0 ? '+' : ''}${pts} pts` };
  return { tone: 'loss', label: `${pts > 0 ? '+' : ''}${pts} pts` };
}
