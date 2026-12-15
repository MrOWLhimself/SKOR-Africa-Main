// Scout snapshot rules: one place to tune the bars and trait chips on the athlete page.
// Each bar: label, value text, and a 0–100 fill. Each trait: a label and a test on the totals (from official match records only).

const keeperBars = [
  { label: "Clean sheet rate", show: (t) => t.apps > 0, value: (t) => `${Math.round((100 * t.cs) / t.apps)}%`, pct: (t) => (100 * t.cs) / t.apps },
  { label: "Saves / game", show: (t) => t.saves > 0, value: (t) => (t.saves / t.apps).toFixed(1), pct: (t) => Math.min(100, (t.saves / t.apps / 6) * 100) },
  { label: "Conceded / game", show: (t) => t.apps > 0, value: (t) => (t.conceded / t.apps).toFixed(1), pct: (t) => Math.max(4, 100 - (t.conceded / t.apps) * 33) },
];
const defenderBars = [
  { label: "Clean sheet rate", show: (t) => t.apps > 0, value: (t) => `${Math.round((100 * t.cs) / t.apps)}%`, pct: (t) => (100 * t.cs) / t.apps },
  { label: "Tackles / game", show: (t) => t.tackles > 0, value: (t) => (t.tackles / t.apps).toFixed(1), pct: (t) => Math.min(100, (t.tackles / t.apps / 4) * 100) },
];
const attackBars = [
  { label: "Goals / game", show: (t) => t.apps > 0, value: (t) => (t.g / t.apps).toFixed(2), pct: (t) => Math.min(100, (t.g / t.apps) * 100) },
  { label: "G+A / game", show: (t) => t.apps > 0, value: (t) => ((t.g + t.a) / t.apps).toFixed(2), pct: (t) => Math.min(100, ((t.g + t.a) / t.apps / 1.5) * 100) },
  { label: "Mins / goal", show: (t) => t.g > 0 && t.mins > 0, value: (t) => String(Math.round(t.mins / t.g)), pct: (t) => Math.max(5, Math.min(100, ((400 - t.mins / t.g) / 360) * 100)) },
];
const commonBars = [
  { label: "Win rate", show: (t) => t.apps > 0, value: (t) => `${Math.round((100 * t.w) / t.apps)}%`, pct: (t) => (100 * t.w) / t.apps },
  { label: "Discipline", show: (t) => t.apps > 0, value: (t) => (t.y + t.r ? `${t.y}Y${t.r ? ` ${t.r}R` : ""}` : "Clean"), pct: (t) => Math.max(5, 100 - ((t.y + 2 * t.r) / t.apps) * 120) },
];

export const TRAITS = [
  { label: "Clinical finisher", test: (t) => t.apps >= 3 && t.g / t.apps >= 0.6 },
  { label: "Goal machine", test: (t) => t.apps >= 3 && (t.g + t.a) / t.apps >= 1 },
  { label: "Creator", test: (t) => t.apps >= 3 && t.a / t.apps >= 0.35 },
  { label: "Safe hands", test: (t, k) => k === "gk" && t.apps >= 3 && t.cs / t.apps >= 0.4 },
  { label: "Brick wall", test: (t, k) => k === "def" && t.apps >= 3 && t.cs / t.apps >= 0.4 },
  { label: "Winner", test: (t) => t.apps >= 4 && t.w / t.apps >= 0.6 },
  { label: "Big-game player", test: (t) => t.motm >= 2 },
  { label: "Reliable starter", test: (t) => t.apps >= 5 && t.starts / t.apps >= 0.8 },
  { label: "Disciplined", test: (t) => t.apps >= 5 && (t.y + 2 * t.r) / t.apps <= 0.1 },
  { label: "Consistent performer", test: (t) => t.rated >= 4 && t.rating >= 7 },
];

/** kind: "gk" | "def" | "att" */
export function scoutSnapshot(t, kind) {
  if (!t?.apps) return { bars: [], traits: [] };
  const rules = [...(kind === "gk" ? keeperBars : kind === "def" ? defenderBars : attackBars), ...commonBars];
  const bars = rules.filter((r) => r.show(t)).map((r) => ({ label: r.label, value: r.value(t), pct: Math.max(3, Math.min(100, r.pct(t))) }));
  return { bars, traits: TRAITS.filter((x) => x.test(t, kind)).map((x) => x.label) };
}
