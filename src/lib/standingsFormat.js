// League table columns per sport. Volleyball (FIVB): W/L, sets won-lost, set ratio, point ratio; no draws or goals.
export const isVolleyballTable = (rows = [], sport = "") =>
  (rows || []).some((r) => r?.ranking_detail?.points_system === "fivb") || ["volleyball", "beach volleyball"].includes(String(sport || "").trim().toLowerCase());

const ratio = (a, b) => { const x = Number(a) || 0, y = Number(b) || 0; if (!y) return x ? "MAX" : "0.000"; return (x / y).toFixed(3); };

/** [label, value(row), title] columns between Team and Pts. */
export function standingsColumns(rows = [], sport = "") {
  if (isVolleyballTable(rows, sport)) {
    return [
      ["P", (s) => s.played ?? 0, "Matches played"],
      ["W", (s) => s.won ?? 0, "Matches won"],
      ["L", (s) => s.lost ?? 0, "Matches lost"],
      ["Sets", (s) => `${s.goals_for ?? 0}-${s.goals_against ?? 0}`, "Sets won - sets lost"],
      ["SR", (s) => ratio(s.goals_for, s.goals_against), "Set ratio (sets won / sets lost)"],
      ["PR", (s) => (s.ranking_detail?.points_won != null ? ratio(s.ranking_detail.points_won, s.ranking_detail.points_lost) : "–"), "Point ratio (rally points won / lost)"],
    ];
  }
  return [
    ["P", (s) => s.played ?? 0, "Played"], ["W", (s) => s.won ?? 0, "Won"], ["D", (s) => s.drawn ?? 0, "Drawn"], ["L", (s) => s.lost ?? 0, "Lost"],
    ["GF", (s) => s.goals_for ?? 0, "Goals for"], ["GA", (s) => s.goals_against ?? 0, "Goals against"], ["GD", (s) => s.goal_difference ?? 0, "Goal difference"],
  ];
}
export const volleyballTableNote = "Volleyball points: 3-0 or 3-1 win = 3 points, 3-2 win = 2, 2-3 loss = 1, other loss = 0. Ties: matches won, set ratio, point ratio.";
