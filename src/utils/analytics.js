// ─────────────────────────────────────────────────────────────────────────────
// SKOR Africa Analytics Utilities
// Single source of truth for all client-side analytics helpers.
// ─────────────────────────────────────────────────────────────────────────────

export function safeStorageGet(key, fallback = "") {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}

export function safeStorageSet(key, value) {
  try { localStorage.setItem(key, String(value)); } catch (error) { console.warn('[SKOR recovery] src/utils/analytics.js', error); }
}

export function makeId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getVisitorId() {
  let visitorId = safeStorageGet("skor_visitor_id");
  if (!visitorId) {
    visitorId = makeId("visitor");
    safeStorageSet("skor_visitor_id", visitorId);
    safeStorageSet("skor_first_seen_at", Date.now());
    safeStorageSet("skor_total_sessions", 0);
  }
  return visitorId;
}

export function hasAnalyticsConsent() {
  return safeStorageGet("skor_analytics_consent") === "accepted";
}

export function getOrCreateSession(currentPage = "/") {
  const now = Date.now();
  const lastSeen = Number(safeStorageGet("skor_last_seen_at", "0"));
  let sessionId = safeStorageGet("skor_session_id");
  let isNewSession = false;

  if (!sessionId || now - lastSeen > 30 * 60 * 1000) {
    sessionId = makeId("session");
    isNewSession = true;
    safeStorageSet("skor_session_id", sessionId);
    safeStorageSet("skor_session_started_at", now);
    safeStorageSet("skor_session_first_page", currentPage);
    safeStorageSet("skor_session_page_views", 0);
    safeStorageSet("skor_session_record_id", "");
    safeStorageSet("skor_total_sessions", Number(safeStorageGet("skor_total_sessions", "0")) + 1);
  }

  safeStorageSet("skor_last_seen_at", now);

  return {
    sessionId,
    isNewSession,
    startedAt: Number(safeStorageGet("skor_session_started_at", String(now))),
    firstPage: safeStorageGet("skor_session_first_page", currentPage),
    sessionRecordId: safeStorageGet("skor_session_record_id"),
  };
}

export function setSessionRecordId(id) {
  if (id) safeStorageSet("skor_session_record_id", id);
}

export function incrementSessionPageViews() {
  const current = Number(safeStorageGet("skor_session_page_views", "0")) + 1;
  safeStorageSet("skor_session_page_views", current);
  return current;
}

export function isReturningVisitor() {
  const totalSessions = Number(safeStorageGet("skor_total_sessions", "0"));
  return totalSessions > 1;
}

export function getDeviceType() {
  const ua = navigator.userAgent || "";
  const width = window.innerWidth || 0;
  if (/ipad|tablet/i.test(ua) || (width >= 768 && width <= 1024)) return "tablet";
  if (/mobile|android|iphone|ipod/i.test(ua) || width <= 767) return "mobile";
  return "desktop";
}

export function getBrowserName() {
  const ua = navigator.userAgent || "";
  if (ua.includes("Edg")) return "Edge";
  if (ua.includes("OPR") || ua.includes("Opera")) return "Opera";
  if (ua.includes("Chrome")) return "Chrome";
  if (ua.includes("Safari") && !ua.includes("Chrome")) return "Safari";
  if (ua.includes("Firefox")) return "Firefox";
  return "Other";
}

export function getOSName() {
  const ua = navigator.userAgent || "";
  if (ua.includes("Windows")) return "Windows";
  if (ua.includes("Android")) return "Android";
  if (ua.includes("iPhone") || ua.includes("iPad")) return "iOS";
  if (ua.includes("Mac")) return "macOS";
  if (ua.includes("Linux")) return "Linux";
  return "Other";
}

export function detectTrafficSource() {
  const params = new URLSearchParams(window.location.search);
  const utmSource = (params.get("utm_source") || "").toLowerCase();
  const ref = (document.referrer || "").toLowerCase();

  const source = utmSource || ref;
  if (!source) return "direct";
  if (source.includes("google")) return "google";
  if (source.includes("whatsapp")) return "whatsapp";
  if (source.includes("facebook") || source.includes("fb.")) return "facebook";
  if (source.includes("instagram")) return "instagram";
  if (source.includes("tiktok")) return "tiktok";
  if (source.includes("telegram")) return "telegram";
  if (source.includes("twitter") || source.includes("t.co") || source.includes("x.com")) return "twitter";
  if (source.includes("linkedin")) return "linkedin";
  return utmSource ? "other" : "referral";
}

export function getPageType(pathname) {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/blog") || pathname.startsWith("/newsroom") || pathname.startsWith("/news")) return "blog";
  if (pathname.startsWith("/site/competition") || pathname.startsWith("/competition/")) return "competition_site";
  if (pathname.startsWith("/site/club")) return "club_site";
  if (pathname.startsWith("/tournament")) return "tournament";
  if (pathname.startsWith("/match-day") || pathname.startsWith("/matchday") || pathname.startsWith("/match-event") || pathname.startsWith("/match-centre") || pathname.startsWith("/matches/")) return "match";
  if (pathname.startsWith("/player")) return "player";
  if (pathname.startsWith("/clubs")) return "club";
  if (pathname.startsWith("/players")) return "players_list";
  if (pathname.startsWith("/athletics")) return "athletics";
  if (pathname.startsWith("/rankings")) return "rankings";
  if (pathname.startsWith("/discover") || pathname.startsWith("/scout")) return "search";
  if (pathname.startsWith("/fan-zone") || pathname.startsWith("/fans")) return "fan_zone";
  if (pathname.startsWith("/admin")) return "admin";
  return "other";
}

export function getEntityFromPath(pathname, search) {
  const params = new URLSearchParams(search);
  const id = params.get("id") || params.get("tournament") || params.get("match") || params.get("player") || params.get("competition") || params.get("club") || "";

  if (pathname.startsWith("/site/competition/")) {
    const slug = pathname.split("/site/competition/")[1]?.split("/")[0];
    return { entity_type: "competition", entity_id: slug || id };
  }
  if (pathname.startsWith("/competition/")) {
    const slug = pathname.split("/competition/")[1]?.split("/")[0];
    return { entity_type: "competition", entity_id: slug || id };
  }
  if (pathname.startsWith("/site/club/")) {
    const slug = pathname.split("/site/club/")[1]?.split("/")[0];
    return { entity_type: "club", entity_id: slug || id };
  }
  if (pathname.startsWith("/clubs/")) {
    const slug = pathname.split("/clubs/")[1]?.split("/")[0];
    return { entity_type: "club", entity_id: slug || id };
  }
  if (pathname.startsWith("/tournament")) {
    const routeSlug = pathname.match(/^\/tournament\/([^/]+)\/?$/)?.[1];
    return { entity_type: "tournament", entity_id: routeSlug && routeSlug !== "register" ? routeSlug : params.get("tournament") || params.get("id") || "" };
  }
  if (pathname.startsWith("/matches/")) return { entity_type: "match", entity_id: pathname.split("/")[2] || "" };
  if (pathname.startsWith("/match-day") || pathname.startsWith("/matchday") || pathname.startsWith("/match-event") || pathname.startsWith("/match-centre")) return { entity_type: "match", entity_id: params.get("match") || params.get("id") || "" };
  if (pathname.startsWith("/player")) return { entity_type: "player", entity_id: id };
  if (pathname.startsWith("/blog/") || pathname.startsWith("/newsroom/")) return { entity_type: "blog", entity_id: pathname.split("/").pop() || id };
  if (pathname.startsWith("/clubs")) return { entity_type: "club", entity_id: id };
  return { entity_type: "", entity_id: "" };
}

export function getUTMData() {
  const params = new URLSearchParams(window.location.search);
  return {
    utm_source: params.get("utm_source") || "",
    utm_medium: params.get("utm_medium") || "",
    utm_campaign: params.get("utm_campaign") || "",
  };
}

export function getMaxScrollDepth() {
  const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
  const windowHeight = window.innerHeight || 0;
  const docHeight = Math.max(
    document.body.scrollHeight,
    document.documentElement.scrollHeight,
    document.body.offsetHeight,
    document.documentElement.offsetHeight
  );
  if (!docHeight || docHeight <= windowHeight) return 100;
  return Math.min(100, Math.round(((scrollTop + windowHeight) / docHeight) * 100));
}

// ─────────────────────────────────────────────────────────────────────────────
// Admin-side analytics computation utilities
// All functions use created_date as the single source of truth timestamp.
// PageView.created_date is ALWAYS set on record creation.
// PageView.entered_at may be null until page exit — DO NOT use it for dating.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get the reliable timestamp for a PageView record.
 * We use created_date as the canonical timestamp — it is ALWAYS set.
 * entered_at is only populated on page exit update and may be null.
 */
export function pvTimestamp(pv) {
  return pv.created_date || pv.entered_at || "";
}

/**
 * Get local date string "YYYY-MM-DD" from a record using pvTimestamp.
 * Uses local timezone (Africa/Lagos) for accurate daily grouping.
 */
export function pvDayKey(pv) {
  const ts = pvTimestamp(pv);
  if (!ts) return null;
  const d = new Date(ts);
  if (isNaN(d.getTime())) return null;
  // Use local date components for timezone-correct grouping
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Local date string for today "YYYY-MM-DD"
 */
export function todayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Start-of-day timestamp for N days ago (local time).
 */
export function cutoffDate(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Filter PageView records using created_date (the canonical field).
 * cutoffMs = milliseconds timestamp — records on or after this date pass.
 */
export function filterByDate(records, cutoffMs) {
  return records.filter(pv => {
    const ts = pvTimestamp(pv);
    if (!ts) return false;
    return new Date(ts).getTime() >= cutoffMs;
  });
}

/**
 * Build last-N-days skeleton array for chart data.
 */
export function lastNDays(n = 30) {
  const days = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    d.setHours(0, 0, 0, 0);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const key = `${y}-${m}-${day}`;
    days.push({ key, label: d.toLocaleDateString("en-NG", { month: "short", day: "numeric" }) });
  }
  return days;
}

/**
 * Group records by a key function, return { key: count } map.
 */
export function groupCount(items, keyFn, fallback = "unknown") {
  return items.reduce((acc, item) => {
    const k = keyFn(item) || fallback;
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
}

/**
 * Convert a { key: count } map to sorted chart data array.
 */
export function toChartData(map, nameKey = "name", valueKey = "value") {
  return Object.entries(map)
    .map(([name, value]) => ({ [nameKey]: name, [valueKey]: value }))
    .sort((a, b) => b[valueKey] - a[valueKey]);
}

export function secondsToReadable(seconds) {
  const total = Math.round(seconds || 0);
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}m ${secs}s`;
}
