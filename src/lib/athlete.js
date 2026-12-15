// Helpers for the athlete page (/athlete/<slug>), its share cards and OG text. Pure functions: easy to test.

export const RATING = { top: "#C8F031", good: "#7BD88F", low: "#F5B82E", none: "#2A3135" };

/** ≥9.0 lime, 7.0–8.9 green, <7.0 amber. */
export function ratingColor(r) {
  if (r == null || r === "" || !Number.isFinite(Number(r))) return RATING.none;
  const v = Number(r);
  return v >= 9 ? RATING.top : v >= 7 ? RATING.good : RATING.low;
}

/** One decimal, "–" when there is no rating. */
export function fmtRating(r) {
  return r == null || r === "" || !Number.isFinite(Number(r)) ? "–" : Number(r).toFixed(1);
}

/** "sulaimon KAREEM olashile" -> "Sulaimon Kareem Olashile". Mixed-case words (McDonald, DeBruyne) are kept. */
export function displayName(name) {
  return String(name || "").trim().replace(/\s+/g, " ").split(" ").map((w) => {
    if (!w) return w;
    const letters = w.replace(/[^A-Za-z]/g, "");
    if (letters && (letters === letters.toLowerCase() || letters === letters.toUpperCase()))
      return w.toLowerCase().replace(/(^|[-'’])([a-z])/g, (_, p, c) => p + c.toUpperCase());
    return w;
  }).join(" ");
}

export function initials(name) {
  const w = String(name || "?").split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || "?").slice(0, 2)).toUpperCase();
}

const STOP = new Set(["of", "the", "and", "&", "for", "de", "fc"]);
/** "Inter Hostel Football League — Season 6" -> "IHFL S6"; short names stay as they are. */
export function shortCompetition(name) {
  const raw = String(name || "").trim();
  if (!raw) return "";
  const [head, ...rest] = raw.split(/\s+[—–-]\s+/);
  const tail = rest.join(" ");
  let season = "";
  const sm = tail.match(/season\s*(\d{1,2})\b/i) || head.match(/season\s*(\d{1,2})\b/i);
  const ym = (tail + " " + head).match(/\b(20\d\d)\b/);
  if (sm) season = `S${sm[1]}`; else if (ym) season = ym[1];
  let base = head.replace(/\bseason\s*\d+\b/i, "").replace(/\b20\d\d\b/, "").replace(/\s+/g, " ").trim();
  if (base.length > 16) {
    const words = base.split(" ").filter((w) => w && !STOP.has(w.toLowerCase()));
    const acr = words.filter((w) => /^[A-Z0-9]{2,}$/.test(w));
    base = acr.length ? acr.join(" ") : words.map((w) => w[0].toUpperCase()).join("");
  }
  return [base, season].filter(Boolean).join(" ");
}

export const n = (v) => Number(v || 0);
export const isKeeper = (pos) => /\b(gk|goal ?keeper|keeper)\b/i.test(String(pos || ""));
export const isDefender = (pos) => /\b(def|defender|cb|lb|rb|lwb|rwb|centre[- ]back|center[- ]back|full[- ]back|wing[- ]back|sweeper)\b/i.test(String(pos || ""));

/** "Hat-trick · 1 assist · MOTM" — words only, no emoji. */
export function contribution(m) {
  const parts = [];
  const g = n(m.g);
  if (g >= 3) parts.push(g === 3 ? "Hat-trick" : `${g} goals`);
  else if (g === 2) parts.push("Brace");
  else if (g === 1) parts.push("1 goal");
  if (n(m.a)) parts.push(`${n(m.a)} assist${n(m.a) > 1 ? "s" : ""}`);
  if (m.cs === true || (m.cs && m.cs !== false && n(m.cs) > 0)) parts.push("Clean sheet");
  if (n(m.saves)) parts.push(`${n(m.saves)} save${n(m.saves) > 1 ? "s" : ""}`);
  if (n(m.pens_saved)) parts.push(`${n(m.pens_saved)} pen saved`);
  if (n(m.og)) parts.push("Own goal");
  if (n(m.y)) parts.push("Yellow card");
  if (n(m.r)) parts.push("Red card");
  if (m.motm) parts.push("MOTM");
  return parts.join(" · ");
}

/** Totals from per-match rows (used for season filtering). */
export function totalsOf(rows = []) {
  const t = { apps: 0, starts: 0, g: 0, a: 0, mins: 0, y: 0, r: 0, motm: 0, w: 0, d: 0, l: 0, cs: 0, saves: 0, conceded: 0, pens_saved: 0, tackles: 0, rated: 0, rsum: 0, gkApps: 0 };
  const formats = new Set();
  for (const m of rows) {
    formats.add(m.format || null);
    t.apps += 1; if (m.start) t.starts += 1;
    t.g += n(m.g); t.a += n(m.a); t.mins += m.secs != null ? n(m.secs) / 60 : n(m.mins); t.y += n(m.y); t.r += n(m.r); if (m.motm) t.motm += 1;
    if (m.res === "W") t.w += 1; else if (m.res === "D") t.d += 1; else if (m.res === "L") t.l += 1;
    if (m.cs === true || n(m.cs) > 0) t.cs += 1;
    t.saves += n(m.saves); t.conceded += n(m.conceded); t.pens_saved += n(m.pens_saved); t.tackles += n(m.tackles);
    if (m.rating != null && m.rating !== "") { t.rated += 1; t.rsum += Number(m.rating); }
  }
  t.rating = t.rated ? t.rsum / t.rated : null;
  t.mins = Math.round(t.mins);
  // Rates are never mixed across football formats (Phase 4): a 4-a-side goal per game is not an 11-a-side one.
  t.formats = formats.size;
  t.mixedFormats = formats.size > 1;
  t.minsPerGoal = !t.mixedFormats && t.g && t.mins ? Math.round(t.mins / t.g) : null;
  t.goalsPerGame = !t.mixedFormats && t.apps ? t.g / t.apps : null;
  return t;
}

export const seasonOf = (m) => (m?.date ? String(m.date).slice(0, 4) : "");

/** Stat strip tiles for the position. Tiles without data are dropped (except the core ones). */
export function statTiles(t, position) {
  const dash = (v) => (v == null ? "–" : v);
  if (isKeeper(position)) {
    return [
      ["Apps", t.apps], ["Clean sheets", t.cs, true], ["Saves", t.saves || null], ["Conceded", t.apps ? t.conceded : null],
      ["Avg rating", fmtRating(t.rating)], ["Minutes", t.mins ? t.mins.toLocaleString() : null], ["Pens saved", t.pens_saved || null], ["MOTM", t.motm],
    ].filter(([, v], i) => i < 2 || v != null).map(([l, v, hi]) => ({ label: l, value: dash(v), hi }));
  }
  const def = isDefender(position);
  const base = [["Apps", t.apps], ["Goals", t.g, !def], ["Assists", t.a], ["Avg rating", fmtRating(t.rating)], ["Minutes", t.mins ? t.mins.toLocaleString() : null]];
  const extra = def
    ? [["Clean sheets", t.cs, true], ["Tackles", t.tackles || null]]
    : [["Mins/goal", t.minsPerGoal], ["Goals/game", t.goalsPerGame != null && t.apps ? t.goalsPerGame.toFixed(2) : null]];
  return [...base, ...extra, ["MOTM", t.motm]].filter(([l, v]) => ["Apps", "Goals", "Assists", "Avg rating", "MOTM"].includes(l) || (v != null && v !== 0))
    .map(([l, v, hi]) => ({ label: l, value: dash(v), hi }));
}

/** Supabase storage URLs get resized WebP through the image transform; others pass through. */
export function imgUrl(url, width, quality = 75) {
  if (!url) return url;
  const s = String(url);
  if (!/\.supabase\.co\/storage\/v1\/object\/public\//.test(s)) return s;
  return `${s.replace("/storage/v1/object/public/", "/storage/v1/render/image/public/")}${s.includes("?") ? "&" : "?"}width=${width}&quality=${quality}&resize=contain`;
}
export function imgSrcSet(url, widths = [320, 480, 680, 960]) {
  if (!url || !/\.supabase\.co\/storage\/v1\/object\/public\//.test(String(url))) return undefined;
  return widths.map((w) => `${imgUrl(url, w)} ${w}w`).join(", ");
}

export const fmtDate = (d, withYear = false) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) }) : "");

/** Title used by the page and by link previews: "Name · Position · Team | SKOR Africa". */
export function athleteTitle({ name, position, team }) {
  return `${[displayName(name), position, team].filter(Boolean).join(" · ")} | SKOR Africa`;
}

/** Highest-ranked honour for the hero badge, e.g. "GOLDEN BOOT · IHFL S6". */
export function topHonour(awards = []) {
  const rank = (a) => (a.kind !== "official" ? 9 : /golden boot|top scorer/i.test(a.label) ? 0 : /player of the (tournament|season)|mvp/i.test(a.label) ? 1 : /golden glove|best (goal)?keeper/i.test(a.label) ? 2 : 3);
  const best = [...awards].sort((x, y) => rank(x) - rank(y) || String(y.date || "").localeCompare(String(x.date || "")))[0];
  if (!best || best.kind !== "official") return null;
  return `${best.label} · ${shortCompetition(best.tournament)}`.toUpperCase();
}
