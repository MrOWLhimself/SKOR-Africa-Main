// Pure helpers for the Skor Cast overlay (kept here so they can be unit tested).

export const GOAL_TYPES = new Set(["goal", "penalty_goal", "own_goal"]);
export const RED_TYPES = new Set(["red_card", "second_yellow", "second_yellow_red"]);
export const BANNER_MS = { goal: 9000, yellow: 6000, red: 6000, sub: 6000 };
export const LAYOUTS = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"];
const LAYOUT_ALIAS = { top: "top-center", bottom: "bottom-center", tl: "top-left", tr: "top-right", bl: "bottom-left", br: "bottom-right" };

/** Which banner an event gets, or null for events that do not get one. */
export function bannerKind(type) {
  const t = String(type || "").toLowerCase();
  if (GOAL_TYPES.has(t)) return "goal";
  if (t === "yellow_card") return "yellow";
  if (RED_TYPES.has(t)) return "red";
  if (t === "substitution" || t === "sub_on") return "sub";
  return null;
}

/**
 * Banners for events that arrived since the last snapshot. The first call only
 * remembers what is already there, so opening the overlay mid-match shows nothing old.
 * Returns { seen, fresh } with fresh in match order.
 */
export function freshBanners(events, seen) {
  const list = (events || []).filter((e) => e && e.id != null && bannerKind(e.type));
  if (!seen) return { seen: new Set(list.map((e) => e.id)), fresh: [] };
  const next = new Set(seen);
  const fresh = [];
  for (const e of list) if (!next.has(e.id)) { next.add(e.id); fresh.push({ ...e, kind: bannerKind(e.type) }); }
  // A burst (e.g. the desk coming back online) shows at most the last three.
  return { seen: next, fresh: fresh.slice(-3) };
}

/** URL options: ?template=football|basketball&layout=top-left|top|bottom...&theme=dark|light&accent=hex */
export function castOptions(params, snap) {
  const get = (k) => (params && typeof params.get === "function" ? params.get(k) : null) || "";
  const rawLayout = get("layout").toLowerCase();
  const layout = LAYOUTS.includes(rawLayout) ? rawLayout : LAYOUT_ALIAS[rawLayout]
    || (LAYOUTS.includes(snap?.settings?.scorebug_position) ? snap.settings.scorebug_position : "top-left");
  const rawTemplate = get("template").toLowerCase();
  const sportBasketball = /basketball/.test(String(snap?.sport || "")) && !!snap?.basketball;
  const template = rawTemplate === "basketball" || rawTemplate === "football" ? rawTemplate : sportBasketball ? "basketball" : "football";
  const theme = get("theme").toLowerCase() === "light" ? "light" : "dark";
  const accentParam = get("accent").replace(/^#/, "");
  const accent = /^[0-9a-f]{6}$/i.test(accentParam) ? `#${accentParam}` : snap?.settings?.accent_color || "#BFFE00";
  return { layout, template, theme, accent };
}

/** Basketball game clock (seconds left) at serverNow, counting down from the snapshot. */
export function basketballClock(bbx, snapServerNow, serverNow) {
  if (!bbx || bbx.clock_seconds == null) return null;
  const base = Number(bbx.clock_seconds) || 0;
  if (!bbx.clock_running) return Math.max(0, base);
  const elapsed = Math.max(0, (serverNow - new Date(snapServerNow).getTime()) / 1000);
  return Math.max(0, Math.ceil(base - elapsed));
}

export function basketballPeriod(q, quarters = 4) {
  const n = Number(q) || 1;
  if (quarters === 1) return n === 1 ? "GAME" : n === 2 ? "OT" : `OT${n - 1}`;
  if (n <= quarters) return `Q${n}`;
  return n === quarters + 1 ? "OT" : `OT${n - quarters}`;
}

/** 0:45.3 under a minute is overkill for OBS; show m:ss always. */
export const fmtGameClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
