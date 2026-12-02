// Athletics results: marks, ranking (ties and field-event countback), qualification across heats (Q by place,
// q fastest losers), lane draw, wind legality and record checks. Pure functions.

/** "10.52" -> 10.52 s; "1:52.34" -> 112.34 s; "2:05:30" -> 7530 s; "7.45" / "7.45m" -> 7.45 m; "6543" points. */
export function parseMark(raw, resultType = "time") {
  const s = String(raw ?? "").trim().toLowerCase().replace(/[^\d.:]/g, "");
  if (!s) return null;
  if (resultType === "time" && s.includes(":")) {
    const parts = s.split(":").map(Number);
    if (parts.some((p) => !Number.isFinite(p))) return null;
    return Math.round(parts.reduce((acc, p) => acc * 60 + p, 0) * 1000) / 1000;
  }
  const v = Number(s.replace(/:/g, ""));
  return Number.isFinite(v) ? v : null;
}

/** 112.34 -> "1:52.34", 10.5 -> "10.50", 7.45 -> "7.45" (m), points as integers. */
export function formatMark(value, resultType = "time") {
  if (value == null || !Number.isFinite(Number(value))) return "";
  const v = Number(value);
  if (resultType === "time") {
    if (v < 60) return v.toFixed(2);
    const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), sec = v - h * 3600 - m * 60;
    const ss = sec.toFixed(2).padStart(5, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${ss.split(".")[0].padStart(2, "0")}` : `${m}:${ss}`;
  }
  if (resultType === "points") return String(Math.round(v));
  return v.toFixed(2);
}

const better = (resultType) => (a, b) => (resultType === "time" ? a - b : b - a); // negative = a ranks higher

/** Valid attempt marks of a field event, best first. */
export const attemptMarks = (attempts = [], resultType = "distance") =>
  attempts.map((a) => (typeof a === "object" ? a?.value : a)).map((v) => String(v ?? "").trim())
    .filter((v) => v && !["x", "-", "r", "p"].includes(v.toLowerCase())).map((v) => parseMark(v, resultType)).filter((v) => v != null)
    .sort(better(resultType));

/**
 * Ranks rows [{key, mark, special_code, attempts}] -> Map(key -> position). Equal marks share the position
 * (track). Horizontal jumps / throws break ties on the next best attempt (countback).
 */
export function rankEntries(rows, resultType = "time", { countback = resultType !== "time" } = {}) {
  const cmp = better(resultType);
  const valid = rows.filter((r) => !r.special_code && r.mark != null);
  const keyOf = (r) => (countback ? attemptMarks(r.attempts, resultType) : []);
  valid.sort((a, b) => {
    const d = cmp(a.mark, b.mark);
    if (d !== 0) return d;
    const ka = keyOf(a), kb = keyOf(b);
    for (let i = 1; i < Math.max(ka.length, kb.length); i += 1) {
      if (ka[i] == null && kb[i] == null) break;
      if (ka[i] == null) return 1;
      if (kb[i] == null) return -1;
      const e = cmp(ka[i], kb[i]); if (e !== 0) return e;
    }
    return 0;
  });
  const pos = new Map();
  valid.forEach((r, i) => {
    const prev = valid[i - 1];
    const tie = prev && cmp(prev.mark, r.mark) === 0 && (!countback || JSON.stringify(keyOf(prev).slice(1)) === JSON.stringify(keyOf(r).slice(1)));
    pos.set(r.key, tie ? pos.get(prev.key) : i + 1);
  });
  return pos;
}

/**
 * Qualification across the heats of one round: the first `perHeat` of each heat (Q) plus the `fastest` next best
 * marks overall (q). heats: [[{key, mark, position, special_code}]]. Returns Map(key -> "Q" | "q").
 */
export function qualifyAcrossHeats(heats, { perHeat = 0, fastest = 0, resultType = "time" } = {}) {
  const out = new Map();
  const rest = [];
  for (const heat of heats) {
    for (const e of heat) {
      if (e.special_code || e.mark == null || e.position == null) continue;
      if (perHeat && e.position <= perHeat) out.set(e.key, "Q"); else rest.push(e);
    }
  }
  rest.sort((a, b) => better(resultType)(a.mark, b.mark));
  for (let i = 0; i < rest.length && i < fastest; i += 1) out.set(rest[i].key, "q");
  // Ties for the last q place go through too (they share the mark).
  if (fastest && rest.length > fastest) { const last = rest[fastest - 1].mark; for (const e of rest.slice(fastest)) if (e.mark === last) out.set(e.key, "q"); }
  return out;
}

/** Lane draw for the next round: best seeds in the centre lanes (4, 5, 3, 6, then 7, 2, 8, 1). */
export function laneDraw(seededKeys, lanes = 8) {
  const order = [4, 5, 3, 6, 7, 2, 8, 1, 9].filter((l) => l <= lanes);
  const map = new Map();
  seededKeys.forEach((k, i) => map.set(k, order[i] ?? i + 1));
  return map;
}

/** Wind legality for records (sprints and horizontal jumps): +2.0 m/s or less. */
export const windLegal = (wind) => wind == null || wind === "" || Number(wind) <= 2.0;

/** True when `mark` beats `record` (no record = beaten). */
export const beats = (mark, record, resultType = "time") => mark != null && (record == null || (resultType === "time" ? mark < record : mark > record));

export const SPECIAL_LABELS = { DNS: "Did not start", DNF: "Did not finish", DQ: "Disqualified", NM: "No mark", NH: "No height" };
