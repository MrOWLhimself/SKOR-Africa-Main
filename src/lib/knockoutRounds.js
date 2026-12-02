// Shared naming and ordering for knockout rounds on fixture lists and brackets.
// Knockout fixtures are labelled by what is being played (Round of 16, Quarter-finals, Semi-finals,
// Third-place match, Final), never "Round 2". The third-place match is shown before the final.

const text = (v) => String(v ?? '').trim();
const low = (v) => text(v).toLowerCase();

const NAMED = /knock|quarter|semi|final|round\s*of|last\s*\d|eighth|third|3rd|bronze|play-?off/;
const NOT_KNOCKOUT = /group|league|round\s*robin|matchday|regular/;

export const THIRD_PLACE = 'Third-place match';

/** Name for a round from its size (number of matches in it). */
export function roundNameForSize(matchCount) {
  const teams = Number(matchCount) * 2;
  if (teams === 2) return 'Final';
  if (teams === 4) return 'Semi-finals';
  if (teams === 8) return 'Quarter-finals';
  if (teams >= 16 && (teams & (teams - 1)) === 0) return `Round of ${teams}`;
  return null;
}

/** Canonical label from a stored round name, or null when the name says nothing about the round. */
export function canonicalKnockoutName(value) {
  const v = low(value).replace(/[_-]+/g, ' ');
  if (!v) return null;
  if (/third|3rd|bronze/.test(v)) return THIRD_PLACE;
  const po = v.match(/^play ?offs? round (\d+)$/);
  if (po) return `Playoffs round ${po[1]}`;
  if (/^play ?offs?$|^playoff round/.test(v)) return 'Playoffs';
  const of = v.match(/round\s*of\s*(\d+)|last\s*(\d+)/);
  if (of) { const n = Number(of[1] || of[2]); return n === 8 ? 'Quarter-finals' : n === 4 ? 'Semi-finals' : n === 2 ? 'Final' : `Round of ${n}`; }
  if (/eighth/.test(v)) return 'Round of 16';
  if (/quarter/.test(v)) return 'Quarter-finals';
  if (/semi/.test(v)) return 'Semi-finals';
  if (/final/.test(v)) return 'Final';
  return null;
}

/** True when a fixture belongs to a knockout round. */
export function isKnockoutMatch(m = {}) {
  const name = low(m.round_name), stage = low(m.stage), type = low(m.stage_type || m.competition_stage?.stage_type);
  if (m.is_third_place_playoff || m.is_final) return true;
  if (type.includes('knock')) return true;
  if (name && NOT_KNOCKOUT.test(name) && !/play-?off/.test(name)) return false;
  if (NAMED.test(name) && !/^round\s*\d+$/.test(name)) return true;
  return stage.includes('knock') || (NAMED.test(stage) && !NOT_KNOCKOUT.test(stage));
}

/** Sort weight: earlier rounds first, third-place match just before the final. */
export function knockoutRoundRank(label) {
  const v = low(label);
  if (v === 'playoffs') return 0;
  const po = v.match(/^playoffs round (\d+)$/);
  if (po) return Math.min(9, Number(po[1])); // playoff rounds 1, 2, 3 before any knockout round
  const of = v.match(/round of (\d+)/);
  if (of) return 10 + (64 - Math.min(64, Number(of[1]))); // R64 → 10, R32 → 42, R16 → 58
  if (v.startsWith('quarter')) return 80;
  if (v.startsWith('semi')) return 90;
  if (v.startsWith('third')) return 95;
  if (v === 'final') return 100;
  return 70; // unnamed knockout round: after numbered rounds, before quarter-finals
}

/**
 * Label every knockout fixture in a list. Fixtures whose stored name says nothing useful
 * (empty, "Round 2", "Round of") are named from the size of their round.
 * Returns a Map of match id → label.
 */
export function knockoutLabels(matches = []) {
  const labels = new Map();
  const unnamed = new Map();
  for (const m of matches) {
    if (!isKnockoutMatch(m)) continue;
    const label = m.is_third_place_playoff ? THIRD_PLACE : canonicalKnockoutName(m.round_name) || canonicalKnockoutName(m.stage);
    if (label) { labels.set(m.id, label); continue; }
    const key = `${m.stage_id || ''}|${m.round_number ?? ''}`;
    if (!unnamed.has(key)) unnamed.set(key, []);
    unnamed.get(key).push(m);
  }
  for (const [key, rows] of unnamed) {
    if (key.endsWith('|')) { for (const [id, label] of inferFromProgression(rows)) labels.set(id, label); continue; }
    const fromSize = roundNameForSize(rows.length);
    for (const m of rows) labels.set(m.id, fromSize || 'Knockout round');
  }
  return labels;
}

const when = (m) => `${m.match_date || ''} ${m.match_time || ''}`;
const sides = (m) => [m.home_team_id || m.home_team_name, m.away_team_id || m.away_team_name].filter(Boolean).map(String);
function loserOf(m) {
  const done = ['completed', 'finished', 'ended', 'full_time', 'full time', 'ft'].includes(low(m.status));
  if (!done) return null;
  const hp = m.home_penalty_score ?? m.home_score_pens, ap = m.away_penalty_score ?? m.away_score_pens;
  let h = Number(m.home_score), a = Number(m.away_score);
  if (h === a && hp != null && ap != null) { h = Number(hp); a = Number(ap); }
  if (!Number.isFinite(h) || !Number.isFinite(a) || h === a) return null;
  const [home, away] = sides(m);
  return h > a ? away : home;
}

/**
 * Fixtures with neither a usable round name nor a round number: split them into rounds in date order
 * (a new round starts when a team plays again), name each round from its size, and pick out the
 * third-place match (between the two semi-final losers) when it shares a round with the final.
 */
function inferFromProgression(rows) {
  const out = new Map();
  const rounds = [];
  let cur = [], seen = new Set();
  for (const m of [...rows].sort((a, b) => when(a).localeCompare(when(b)) || String(a.id).localeCompare(String(b.id)))) {
    const t = sides(m);
    if (t.some((x) => seen.has(x))) { rounds.push(cur); cur = []; seen = new Set(); }
    cur.push(m); t.forEach((x) => seen.add(x));
  }
  if (cur.length) rounds.push(cur);
  rounds.forEach((round, i) => {
    const prev = rounds[i - 1];
    if (round.length === 2 && prev?.length === 2) {
      const losers = new Set(prev.map(loserOf).filter(Boolean));
      const third = losers.size === 2 ? round.find((m) => sides(m).every((x) => losers.has(x))) : null;
      if (third) { for (const m of round) out.set(m.id, m === third ? THIRD_PLACE : 'Final'); return; }
    }
    const name = roundNameForSize(round.length) || 'Knockout round';
    for (const m of round) out.set(m.id, name);
  });
  return out;
}

/** Group label for any fixture: knockout rounds by name, other fixtures by matchday/round number. */
export function fixtureRoundLabel(m, labels) {
  if (labels?.has(m.id)) return labels.get(m.id);
  const n = Number(m.round_number || m.matchweek || 0);
  if (n > 0) return `Round ${n}`;
  return text(m.round_name) || null;
}

/** Sort [label, rows] groups: league/group rounds by number, then knockout rounds in playing order. */
export function sortRoundGroups(groups, labels) {
  const knockout = new Set(labels ? labels.values() : []);
  const weight = ([name]) => {
    if (knockout.has(name)) return [1, knockoutRoundRank(name)];
    const n = Number(String(name).match(/\d+/)?.[0] || 9999);
    return [0, n];
  };
  return [...groups].sort((a, b) => {
    const [ka, wa] = weight(a), [kb, wb] = weight(b);
    return ka - kb || wa - wb || String(a[0]).localeCompare(String(b[0]));
  });
}
