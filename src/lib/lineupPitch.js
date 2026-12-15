// Small-pitch lineup builder helpers. Positions are 0-100 (x across, y down the pitch,
// own goal at the bottom), saved on match_lineup_players.position_x / position_y.

export const isShape = (s) => typeof s === 'string' && /^\d(-\d){0,3}$/.test(s);
export const shapeCount = (s) => (isShape(s) ? s.split('-').reduce((a, b) => a + Number(b), 0) : 0);

/** Shapes from the format that fit this many outfield players. */
export function usableShapes(formations, outfield) {
  return (Array.isArray(formations) ? formations : []).filter((s) => isShape(s) && shapeCount(s) === outfield);
}

/** Slots for a shape: optional goalkeeper slot first, then outfield rows from the back. */
export function shapeSlots(shape, keeper = true) {
  const slots = [];
  if (keeper) slots.push({ key: 'gk', gk: true, x: 50, y: 88 });
  const rows = isShape(shape) ? shape.split('-').map(Number) : [];
  const top = 18, bottom = keeper ? 66 : 80;
  rows.forEach((count, r) => {
    const y = rows.length === 1 ? (top + bottom) / 2 : bottom - (r * (bottom - top)) / (rows.length - 1);
    for (let i = 0; i < count; i += 1) slots.push({ key: `r${r}-${i}`, gk: false, x: Math.round(((i + 1) * 100) / (count + 1)), y: Math.round(y) });
  });
  return slots;
}

const near = (p, s) => p.position_x != null && p.position_y != null && Math.abs(Number(p.position_x) - s.x) <= 1 && Math.abs(Number(p.position_y) - s.y) <= 1;

/**
 * Put starters into slots. The goalkeeper takes the goalkeeper slot; outfield players keep a slot
 * whose saved position matches, the rest fill free slots in order. Returns
 * { slots: [{...slot, player}], extra: [players with no slot] }.
 */
export function placeStarters(starters, shape, keeper = true) {
  const slots = shapeSlots(shape, keeper).map((s) => ({ ...s, player: null }));
  const left = [...starters];
  const take = (pred) => { const i = left.findIndex(pred); return i < 0 ? null : left.splice(i, 1)[0]; };
  const gkSlot = slots.find((s) => s.gk);
  if (gkSlot) gkSlot.player = take((p) => p.is_goalkeeper);
  for (const s of slots) if (!s.gk && !s.player) s.player = take((p) => near(p, s));
  // With no goalkeeper slot, a player flagged as goalkeeper plays outfield like everyone else.
  for (const s of slots) if (!s.gk && !s.player) s.player = take((p) => !keeper || !p.is_goalkeeper) || null;
  // Starters with no slot (e.g. nobody marked goalkeeper yet) wait beside the pitch and can be
  // dragged onto a slot.
  const waiting = left.map((player) => ({ key: `x-${player.tournament_player_id}`, gk: false, waiting: true, x: null, y: null, player }));
  return { slots, extra: left, waiting };
}

/** Saved coordinates for each placed starter: Map(tournament_player_id -> { position_x, position_y }). */
export function slotPositions(placed) {
  return new Map(placed.slots.filter((s) => s.player).map((s) => [s.player.tournament_player_id, { position_x: s.x, position_y: s.y }]));
}

/**
 * Move the player in slot `from` to slot `to` (swapping with whoever is there).
 * Returns the changes to apply: [{ id, changes }]. Moving into or out of the goalkeeper slot
 * also moves the goalkeeper role.
 */
export function moveBetweenSlots(placed, fromKey, toKey) {
  const all = [...placed.slots, ...(placed.waiting || [])];
  const a = all.find((s) => s.key === fromKey);
  const b = all.find((s) => s.key === toKey);
  if (!a || !b || a === b || !a.player) return [];
  const out = [{ id: a.player.tournament_player_id, changes: { position_x: b.x, position_y: b.y, ...(a.gk !== b.gk ? { is_goalkeeper: b.gk } : {}) } }];
  if (b.player) out.push({ id: b.player.tournament_player_id, changes: { position_x: a.x, position_y: a.y, ...(a.gk !== b.gk ? { is_goalkeeper: a.gk } : {}) } });
  return out;
}
