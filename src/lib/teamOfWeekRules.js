// Team of the Week: pure helpers shared by the public page, the organiser panel and the share image.

export const FORMATIONS = ['4-3-3', '4-4-2', '3-5-2', '3-4-3', '4-2-3-1', '5-3-2', '4-5-1'];
/** Formations for a team size (players on the field incl. the keeper). The first is the default. */
const BY_SIDE = { 4: ['2-1', '1-2', '1-1-1'], 5: ['2-1-1', '1-2-1', '2-2', '1-1-2'], 6: ['2-2-1', '2-1-2', '1-3-1', '3-1-1'], 7: ['2-3-1', '3-2-1', '2-2-2', '3-1-2', '1-3-2'],
  8: ['3-3-1', '3-2-2', '2-3-2', '3-1-3'], 9: ['3-3-2', '3-4-1', '4-3-1', '3-2-3'], 10: ['3-4-2', '4-3-2', '4-4-1', '3-3-3'] };
/** Formations for a team size. When the competition's football format lists shapes, those win
 *  (only shapes whose outfield players add up to side - 1). */
export const formationsFor = (side, formatShapes = null, keeper = true) => {
  const n = Number(side) || 11;
  const outfield = keeper ? n - 1 : n;
  const fromFormat = (Array.isArray(formatShapes) ? formatShapes : []).filter((f) => /^[1-6](-[1-6]){1,3}$/.test(f) && f.split('-').reduce((a, x) => a + Number(x), 0) === outfield);
  // No goalkeeper: the same outfield shapes, written with a leading 0 ("0-1-1-1"), as the server stores them.
  if (!keeper) return (fromFormat.length ? fromFormat : (BY_SIDE[n + 1] || [])).map((f) => `0-${f}`);
  return fromFormat.length ? fromFormat : (BY_SIDE[n] || FORMATIONS);
};
/** "0-1-1-1" -> "1-1-1 · no keeper"; other shapes unchanged. */
export const formationLabel = (formation) => (/^0-/.test(String(formation || '')) ? `${String(formation).slice(2)} · no keeper` : String(formation || ''));
export const SLOT_NAMES = { GK: 'Goalkeeper', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' };

/** '4-2-3-1' -> { GK: 1, DEF: 4, MID: 5, FWD: 1 }; '0-1-1-1' -> no goalkeeper. null when invalid. Mirrors private.totw_slots. */
export function formationSlots(formation) {
  let f = String(formation || ''), gk = 1;
  if (f.startsWith('0-')) { gk = 0; f = f.slice(2); }
  if (!/^[1-6](-[1-6]){1,3}$/.test(f)) return null;
  const parts = f.split('-').map(Number);
  const sum = parts.reduce((a, b) => a + b, 0);
  if (sum < 3 || sum > 10) return null;
  return { GK: gk, DEF: parts[0], MID: parts.slice(1, -1).reduce((a, b) => a + b, 0), FWD: parts[parts.length - 1] };
}

/** Pitch rows from attack to goal, each a list of players in that slot. */
export function pitchRows(players, formation) {
  const slots = formationSlots(formation) || { GK: 1, DEF: 4, MID: 3, FWD: 3 };
  // Rows with no places (no midfield, or no goalkeeper) are left out.
  return ['FWD', 'MID', 'DEF', 'GK'].filter((slot) => slots[slot] > 0).map((slot) => ({ slot, places: slots[slot], players: players.filter((p) => p.slot === slot) }));
}

/** Problems with a fan's picks ({ GK: [], DEF: [], MID: [], FWD: [], POTW }); empty array when ready. */
export function voteProblems(picks, formation) {
  const slots = formationSlots(formation);
  if (!slots) return ['Unknown formation'];
  const out = [];
  for (const s of ['GK', 'DEF', 'MID', 'FWD']) {
    const have = (picks?.[s] || []).length;
    if (have !== slots[s]) out.push(`Pick ${slots[s]} ${slots[s] === 1 ? SLOT_NAMES[s].toLowerCase().replace(/s$/, '') : SLOT_NAMES[s].toLowerCase()}${have ? ` (${have} chosen)` : ''}`);
  }
  const all = ['GK', 'DEF', 'MID', 'FWD'].flatMap((s) => picks?.[s] || []);
  if (!picks?.POTW || !all.includes(picks.POTW)) out.push('Choose your Player of the Week');
  return out;
}

/** Toggle a nominee in a fan's picks, respecting the places per position. */
export function togglePick(picks, slot, id, formation) {
  const slots = formationSlots(formation) || { GK: 1, DEF: 4, MID: 3, FWD: 3 };
  const cur = picks[slot] || [];
  if (cur.includes(id)) {
    const next = { ...picks, [slot]: cur.filter((x) => x !== id) };
    if (next.POTW === id) delete next.POTW;
    return next;
  }
  if (slots[slot] === 1) {
    const next = { ...picks, [slot]: [id] };
    if (cur[0] && next.POTW === cur[0]) delete next.POTW;
    return next;
  }
  if (cur.length >= slots[slot]) return picks;
  return { ...picks, [slot]: [...cur, id] };
}

/** Short stat line for a nominee: "2 goals · 1 assist · clean sheet · MOTM · 7.8". */
export function statLine(d = {}) {
  const bits = [];
  if (Number(d.goals) > 0) bits.push(`${d.goals} goal${Number(d.goals) === 1 ? '' : 's'}`);
  if (Number(d.assists) > 0) bits.push(`${d.assists} assist${Number(d.assists) === 1 ? '' : 's'}`);
  if (Number(d.clean_sheets) > 0) bits.push('clean sheet');
  if (Number(d.saves) > 0) bits.push(`${d.saves} save${Number(d.saves) === 1 ? '' : 's'}`);
  if (d.motm) bits.push('MOTM');
  if (d.rating != null) bits.push(Number(d.rating).toFixed(1));
  return bits.join(' · ') || 'Played';
}

export function closesLabel(iso, now = Date.now()) {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return 'Voting closed';
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return `Voting closes in ${d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`}`;
}
