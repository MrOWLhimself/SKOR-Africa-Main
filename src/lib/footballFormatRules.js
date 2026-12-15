// Football formats (3-a-side to 11-a-side, futsal, custom).
// The database table public.football_formats is the source of truth; this copy lets the
// wizard render instantly on a weak connection. Formations count OUTFIELD players only.
// Pure (no network) so it can be unit tested.

export const FOOTBALL_FORMATS = [
  { code: "3s", registration_min: 3, registration_max: 8, name: "3-a-side", players_on_field: 3, goalkeeper_mode: "none", squad_min: 3, squad_max: 5, squad_max_cap: 6, default_subs: 2, sub_mode: "rolling", max_subs: null, periods: 2, period_minutes: 8, halftime_minutes: 2, offside: false, red_card_replacement: "none", formations: ["1-1-1", "2-1", "1-2"] },
  { code: "4s", registration_min: 4, registration_max: 10, name: "4-a-side", players_on_field: 4, goalkeeper_mode: "required", squad_min: 4, squad_max: 6, squad_max_cap: 8, default_subs: 2, sub_mode: "rolling", max_subs: null, periods: 2, period_minutes: 10, halftime_minutes: 5, offside: false, red_card_replacement: "none", formations: ["2-1", "1-2", "1-1-1"] },
  { code: "5s", registration_min: 5, registration_max: 12, name: "5-a-side", players_on_field: 5, goalkeeper_mode: "required", squad_min: 5, squad_max: 8, squad_max_cap: 10, default_subs: 3, sub_mode: "rolling", max_subs: null, periods: 2, period_minutes: 12, halftime_minutes: 5, offside: false, red_card_replacement: "none", formations: ["2-1-1", "2-2", "1-2-1", "3-1"] },
  { code: "6s", registration_min: 6, registration_max: 14, name: "6-a-side", players_on_field: 6, goalkeeper_mode: "required", squad_min: 6, squad_max: 9, squad_max_cap: 12, default_subs: 3, sub_mode: "rolling", max_subs: null, periods: 2, period_minutes: 15, halftime_minutes: 5, offside: false, red_card_replacement: "none", formations: ["2-2-1", "3-2", "2-1-2"] },
  { code: "7s", registration_min: 7, registration_max: 16, name: "7-a-side", players_on_field: 7, goalkeeper_mode: "required", squad_min: 7, squad_max: 12, squad_max_cap: 15, default_subs: 5, sub_mode: "rolling", max_subs: null, periods: 2, period_minutes: 20, halftime_minutes: 5, offside: false, red_card_replacement: "none", formations: ["2-3-1", "3-2-1", "3-1-2"] },
  { code: "8s", registration_min: 8, registration_max: 18, name: "8-a-side", players_on_field: 8, goalkeeper_mode: "required", squad_min: 8, squad_max: 13, squad_max_cap: 17, default_subs: 5, sub_mode: "rolling", max_subs: null, periods: 2, period_minutes: 25, halftime_minutes: 10, offside: false, red_card_replacement: "none", formations: ["3-3-1", "3-1-3", "2-3-2", "3-2-2"] },
  { code: "9s", registration_min: 9, registration_max: 20, name: "9-a-side", players_on_field: 9, goalkeeper_mode: "required", squad_min: 9, squad_max: 15, squad_max_cap: 18, default_subs: 6, sub_mode: "limited", max_subs: 5, periods: 2, period_minutes: 30, halftime_minutes: 10, offside: true, red_card_replacement: "none", formations: ["3-3-2", "3-2-3", "4-3-1"] },
  { code: "11s", registration_min: 11, registration_max: 30, name: "11-a-side", players_on_field: 11, goalkeeper_mode: "required", squad_min: 11, squad_max: 23, squad_max_cap: 23, default_subs: 12, sub_mode: "limited", max_subs: 5, periods: 2, period_minutes: 45, halftime_minutes: 15, offside: true, red_card_replacement: "none", formations: ["4-3-3", "4-4-2", "3-5-2", "4-2-3-1"] },
  { code: "futsal", registration_min: 5, registration_max: 14, name: "Futsal", players_on_field: 5, goalkeeper_mode: "required", squad_min: 5, squad_max: 14, squad_max_cap: 14, default_subs: 9, sub_mode: "rolling", max_subs: null, periods: 2, period_minutes: 20, halftime_minutes: 10, offside: false, red_card_replacement: "after_minutes:2", formations: ["2-2", "1-2-1", "3-1"] },
  { code: "custom", registration_min: null, registration_max: null, name: "Custom", players_on_field: null, goalkeeper_mode: "required", squad_min: null, squad_max: null, squad_max_cap: 40, default_subs: null, sub_mode: "limited", max_subs: null, periods: null, period_minutes: null, halftime_minutes: null, offside: false, red_card_replacement: "none", formations: [] },
];

export const formatByCode = (code) => FOOTBALL_FORMATS.find((f) => f.code === code) || null;

/** Defaults merged with overrides, the same way private.format_rules_for_tournament does. */
export function mergeFormat(code, overrides = {}) {
  const base = formatByCode(code) || formatByCode("11s");
  const r = { ...base, ...(overrides || {}) };
  const side = Number(r.players_on_field) || 11;
  const gk = r.goalkeeper_mode || "required";
  return {
    ...r,
    code: base.code,
    players_on_field: side,
    outfield_players: side - (gk === "none" ? 0 : 1),
    squad_min: Number(r.squad_min) || side,
    squad_max: Number(r.squad_max) || (side >= 11 ? 23 : side * 2 + 1),
    reentry_allowed: r.sub_mode === "rolling",
    keeper: gk === "required",
  };
}

export const isRolling = (rules) => rules?.sub_mode === "rolling";

/** True when the competition plays without goalkeepers (never for legacy competitions). */
export const playsWithoutKeeper = (rules) => !!rules && !rules.legacy && rules.goalkeeper_mode === "none";

/** "4-a-side · Rolling subs" */
export function formatLabel(rules) {
  if (!rules) return "";
  const name = rules.name || (rules.players_on_field ? `${rules.players_on_field}-a-side` : "Football");
  return isRolling(rules) ? `${name} · Rolling subs` : name;
}

/** One line for cards: "4 players · squad 4–6 · 2 × 10 min" */
export function formatSummary(rules) {
  if (!rules) return "";
  const parts = [];
  if (rules.players_on_field) parts.push(`${rules.players_on_field} players${rules.goalkeeper_mode === "none" ? ", no keeper" : ""}`);
  if (rules.squad_min && rules.squad_max) parts.push(`squad ${rules.squad_min}–${rules.squad_max}`);
  if (rules.periods && rules.period_minutes) parts.push(`${rules.periods} × ${rules.period_minutes} min`);
  return parts.join(" · ");
}

/** "Pick 4 starters including a goalkeeper" */
export function startersMessage(rules) {
  const n = Number(rules?.players_on_field || rules?.side) || 11;
  const keeper = rules?.goalkeeper_mode ? rules.goalkeeper_mode === "required" : rules?.keeper !== false;
  return `Pick ${n} starters${keeper ? " including a goalkeeper" : ""}`;
}
