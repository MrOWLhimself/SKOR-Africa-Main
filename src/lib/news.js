// SKOR News (/news): addresses, sections, display names and list queries shared by every news page.
import { supabase } from "@/lib/supabase";
import { LIST_COLUMNS, SITE, HOUSE_AUTHOR, slugify, sectionOf, isMatchReport, publishedAt } from "@/lib/newsroom";

export const NEWS = "/news";
export const NEWS_URL = `${SITE}${NEWS}`;
export const PAGE_SIZE = 12;

// The sticky pill row. `match` decides which stories a section page lists.
export const NEWS_SECTIONS = [
  { slug: "football", label: "Football", match: (p) => ["Football", "Match Reports"].includes(sectionOf(p)) },
  { slug: "match-reports", label: "Match reports", match: (p) => isMatchReport(p) },
  { slug: "campus-sport", label: "Campus sport", match: (p) => sectionOf(p) === "Campus Sports" || /campus|university|varsity|nuga|freshers/i.test(`${p.category || ""} ${(p.tags || []).join(" ")}`) },
  { slug: "grassroots", label: "Grassroots", match: (p) => sectionOf(p) === "Grassroots" },
  { slug: "athletics", label: "Athletics", match: (p) => sectionOf(p) === "Athletics" },
  { slug: "features", label: "Features", match: (p) => ["Features", "Interviews"].includes(sectionOf(p)) || /feature|interview|profile/i.test(p.category || "") },
  { slug: "analysis", label: "Analysis", match: (p) => /analysis|intelligence|data|records|team of the week/i.test(`${p.category || ""} ${p.newsroom_section || ""}`) },
  { slug: "basketball", label: "Basketball", match: (p) => sectionOf(p) === "Basketball", hidden: true },
  { slug: "transfers", label: "Transfers", match: (p) => sectionOf(p) === "Transfers", hidden: true },
  { slug: "womens-sport", label: "Women's sport", match: (p) => sectionOf(p) === "Women's Sport", hidden: true },
  { slug: "international", label: "International", match: (p) => sectionOf(p) === "International", hidden: true },
  { slug: "clubs", label: "Clubs", match: (p) => sectionOf(p) === "Clubs", hidden: true },
  { slug: "gatig", label: "GATIG", match: (p) => sectionOf(p) === "GATIG", hidden: true },
  { slug: "waug", label: "WAUG", match: (p) => sectionOf(p) === "WAUG", hidden: true },
];
// Old section slugs from /newsroom/<section> and the database names.
export const SECTION_ALIASES = { "campus-sports": "campus-sport", "women-s-sport": "womens-sport", "data-and-records": "analysis", interviews: "features", news: null };
export const sectionBySlug = (slug) => NEWS_SECTIONS.find((s) => s.slug === (SECTION_ALIASES[slug] ?? slug)) || null;
export const sectionSlugFor = (p) => {
  const s = sectionOf(p);
  const map = { "Match Reports": "match-reports", Football: "football", "Campus Sports": "campus-sport", Grassroots: "grassroots", Athletics: "athletics", Features: "features", Interviews: "features", "Data & Records": "analysis", Basketball: "basketball", Transfers: "transfers", "Women's Sport": "womens-sport", International: "international", Clubs: "clubs", GATIG: "gatig", WAUG: "waug" };
  return map[s] || null;
};
export const sectionLabelFor = (p) => sectionBySlug(sectionSlugFor(p))?.label || sectionOf(p);
export const isMagazine = (p) => /feature|interview|magazine|profile|exclusive/i.test(`${p.category || ""} ${p.newsroom_section || ""} ${(p.tags || []).join(" ")}`);

// Page words that can never be article slugs (kept in step with private.news_reserved_slugs()).
export const RESERVED = new Set(["competition", "tag", "author", "magazine", "archive", "reports", "search", "preview", "rss", "rss.xml", "sitemap", "sitemap.xml", "how-skor-ratings-work", "latest", "news", "team-of-the-week", "exclusives", "women-who-play", ...NEWS_SECTIONS.map((s) => s.slug), ...Object.keys(SECTION_ALIASES)]);

// ── Addresses ───────────────────────────────────────────────────────────────────
export const newsHref = (p) => `${NEWS}/${p?.slug || p?.id}`;
export const sectionHref = (slug) => (slug ? `${NEWS}/${slug}` : NEWS);
export const competitionHref = (c) => `${NEWS}/competition/${encodeURIComponent(c?.slug || c?.id || c)}`;
export const tagSlug = (t) => slugify(t);
export const tagHref = (t) => `${NEWS}/tag/${tagSlug(t)}`;
export const authorHref = (slug) => `${NEWS}/author/${encodeURIComponent(slug || HOUSE_AUTHOR.slug)}`;
export const matchHref = (m) => `/matches/${encodeURIComponent(m?.slug || m?.public_slug || m?.id || m)}`;
export const reportHref = (r) => `${NEWS}/reports/${encodeURIComponent(r?.slug || r)}`;

// ── Display text ────────────────────────────────────────────────────────────────
const COMMON = new Set("cup the of and for in on league games open super inter youth women men boys girls city state campus season final finals fc sc fa".split(" "));
// "COSIT FRESHERS CUP" -> "COSIT Freshers Cup" (same rule as private.news_title_case()).
export function displayName(name, displayOverride) {
  if (displayOverride) return displayOverride;
  const s = String(name || "").trim();
  if (!s || s !== s.toUpperCase() || !/[A-Z]/.test(s)) return s;
  return s.split(/\s+/).map((w) => {
    const letters = w.replace(/[^A-Za-z]/g, "");
    if (/\d/.test(w) || (letters.length <= 5 && !COMMON.has(letters.toLowerCase()))) return w;
    if (/^(fc|sc|fa)$/i.test(w)) return w.toUpperCase();
    return w.charAt(0) + w.slice(1).toLowerCase();
  }).join(" ");
}

// Kick-off text for chips and cards. "00:00", "TBC" and empty times never show as a time.
export function kickoffText(m) {
  const raw = String(m?.match_time || m?.time || "").trim();
  const t = /^(\d{1,2}):(\d{2})/.exec(raw);
  if (!t || /tb[ac]/i.test(raw) || (t[1] === "00" && t[2] === "00")) return "Time TBA";
  return `${t[1].padStart(2, "0")}:${t[2]}`;
}
const LIVE = /^(live|in[_ ]?progress|first[_ ]half|second[_ ]half|half[_ ]?time|extra[_ ]time|penalties|ht|1h|2h)$/i;
const DONE = /^(completed|finished|ft|full[_ ]?time|final|awarded|forfeit)$/i;
export const isLiveMatch = (m) => LIVE.test(String(m?.status || ""));
export const isDoneMatch = (m) => DONE.test(String(m?.status || ""));
export function matchStatusText(m) {
  if (isLiveMatch(m)) return /half/i.test(m.status) && !/first|second/i.test(m.status) ? "HT" : m.match_minute ? `${m.match_minute}′` : "Live";
  if (isDoneMatch(m)) return "FT";
  return kickoffText(m);
}
export const scoreText = (m) => (isLiveMatch(m) || isDoneMatch(m)) && m.home_score != null && m.away_score != null ? `${m.home_score}–${m.away_score}` : "";

export const clampText = (s, n) => { const v = String(s || "").replace(/\s+/g, " ").trim(); return v.length <= n ? v : `${v.slice(0, n - 1).replace(/\s+\S*$/, "")}…`; };
export const plain = (html) => String(html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// ── Data ────────────────────────────────────────────────────────────────────────
const NEWS_COLUMNS = `${LIST_COLUMNS},is_pinned,pinned_until,priority`;
const published = () => supabase.from("blog_posts").select(NEWS_COLUMNS).ilike("status", "published").not("slug", "is", null)
  .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`);

// The newest published stories (one light query, shared by the hub, sections and the article rails).
export async function fetchNewsPool(limit = 400) {
  const { data, error } = await published().order("published_at", { ascending: false, nullsFirst: false }).limit(limit);
  if (error) throw error;
  return data || [];
}

export async function fetchNewsPage({ competitionId, authorSlug, search, page = 1, size = PAGE_SIZE } = {}) {
  let q = supabase.from("blog_posts").select(NEWS_COLUMNS, { count: "exact" }).ilike("status", "published").not("slug", "is", null)
    .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`);
  if (competitionId) q = q.eq("competition_id", competitionId);
  if (authorSlug) q = authorSlug === HOUSE_AUTHOR.slug ? q.or(`author_slug.eq.${authorSlug},author_slug.is.null`) : q.eq("author_slug", authorSlug);
  if (search) { const s = search.replace(/[%,()]/g, " ").trim(); q = q.or(`title.ilike.%${s}%,excerpt.ilike.%${s}%,subtitle.ilike.%${s}%`); }
  const from = (Math.max(1, page) - 1) * size;
  const { data, error, count } = await q.order("published_at", { ascending: false, nullsFirst: false }).range(from, from + size - 1);
  if (error) throw error;
  return { stories: data || [], total: count || 0 };
}

export async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
}

// Readable match addresses: id -> slug for a list of matches.
export async function fetchMatchSlugs(ids = []) {
  const list = [...new Set(ids.filter(Boolean))].slice(0, 200);
  if (!list.length) return {};
  const { data } = await supabase.from("match_public_slugs").select("match_id,slug").eq("is_current", true).in("match_id", list);
  return Object.fromEntries((data || []).map((r) => [r.match_id, r.slug]));
}

// Hero: a pinned story, else the newest high-priority story from the last 72 hours, else the newest story.
export function pickHero(pool, now = Date.now()) {
  const pinned = pool.find((p) => p.is_pinned && (!p.pinned_until || new Date(p.pinned_until).getTime() > now));
  if (pinned) return pinned;
  const fresh = (p) => now - new Date(publishedAt(p) || 0).getTime() < 72 * 3600000;
  return pool.find((p) => p.priority === "high" && fresh(p)) || pool.find((p) => p.is_featured && fresh(p)) || pool[0] || null;
}

export function readNext(post, pool) {
  const others = pool.filter((p) => p.id !== post.id);
  const ranked = [
    ...others.filter((p) => post.match_id && p.match_id === post.match_id),
    ...others.filter((p) => post.competition_id && p.competition_id === post.competition_id),
    ...others.filter((p) => post.club_id && p.club_id === post.club_id),
    ...others.filter((p) => sectionSlugFor(p) === sectionSlugFor(post)),
    ...others,
  ];
  return ranked[0] || null;
}

// Supabase storage pictures are resized on the fly (WebP for browsers that accept it) at 480, 768 and 1024 px.
const STORAGE = "/storage/v1/object/public/";
export function responsiveImage(url, sizes = "(max-width: 600px) 100vw, 480px") {
  const u = String(url || "");
  if (!u.includes(".supabase.co" + STORAGE) || /\.(svg|gif)(\?|$)/i.test(u)) return { src: u };
  const at = (w) => `${u.replace(STORAGE, "/storage/v1/render/image/public/")}${u.includes("?") ? "&" : "?"}width=${w}&quality=72`;
  return { src: at(768), srcSet: `${at(480)} 480w, ${at(768)} 768w, ${at(1024)} 1024w`, sizes };
}
