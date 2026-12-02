// Matchday lineup rules per sport (mirrors private.lineup_rules_for_sport in the database).
export function lineupRulesForSport(sport, playersOnField = null) {
  const s = String(sport || "").trim().toLowerCase();
  const n = Number(playersOnField) || 11;
  const R = (side, min, max, squad, keeper) => ({ side, min, max, squad, keeper });
  if (s === "volleyball") return R(6, 6, 6, 14, false);
  if (s === "beach volleyball") return R(2, 2, 2, 2, false);
  if (s === "basketball") return R(5, 5, 5, 12, false);
  if (s === "basketball 3x3") return R(3, 3, 3, 4, false);
  if (s === "handball") return R(7, 7, 7, 16, true);
  if (s === "futsal") return R(5, 5, 5, 14, true);
  if (s === "hockey") return R(11, 11, 11, 18, true);
  if (s === "netball") return R(7, 7, 7, 12, false);
  if (s === "rugby") return R(15, 15, 15, 23, false);
  if (["tennis", "table tennis", "badminton", "squash"].includes(s)) return R(1, 1, 2, 2, false);
  if (["football", "soccer", ""].includes(s)) return R(n, n, n, n >= 11 ? 23 : n >= 8 ? n * 2 : n === 7 ? 15 : n === 5 ? 12 : n * 2 + 1, true);
  const pof = Number(playersOnField) || null;
  return R(pof || 1, 1, pof || 30, Math.max((pof || 1) * 2 + 1, 2), false);
}
export const startLabelFor = (r) => (r.min === 11 && r.max === 11 ? "Starting XI" : r.min === r.max ? `Starting ${r.min}` : "Players");
