import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";
// Live sitemap. Lists only pages with real content (public.seo_sitemap_lists applies the same rules as the crawler
// pages in seo-render.php), so Google sees fewer, richer pages instead of thousands of empty profiles.
const SITE = "https://skor.africa";
const REGISTRY_CANONICAL: Record<string, string> = { "gatig-2026": "/gatig", "nuga-unical-2026": "/nuga28", "eko-2026": "/eko2026" };
const canonicalPath = (slug: string, stored?: string | null) => REGISTRY_CANONICAL[String(slug || "").toLowerCase()] || stored || `/competition/${encodeURIComponent(slug)}`;
const NEWS_SECTION: Record<string, string> = { "Match Reports": "match-reports", "Campus Sports": "campus-sport", "Women's Sport": "womens-sport", "Data & Records": "analysis", Interviews: "features", News: "football" };
const STATIC = ["/", "/competitions", "/news", "/players", "/clubs", "/coaches", "/venues", "/match-centre", "/rankings", "/predict", "/partnerships", "/how-it-works", "/about", "/contact", "/editorial-policy", "/write-for-skor", "/campus-reps", "/help", "/privacy", "/terms"];
const db = createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", { auth: { persistSession: false, autoRefreshToken: false } });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const day = (v?: string | null) => { if (!v) return ""; const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10); };
const slugify = (v: string) => String(v || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
// Google News sitemap: articles published in the last two days (Google ignores older entries).
// Scheduled stories are left out until their publication time has passed.
async function newsSitemap() {
  const now = Date.now();
  const since = new Date(now - 2 * 86400000).toISOString();
  const { data, error } = await db.from("blog_posts").select("slug,title,published_at").ilike("status", "published").gte("published_at", since).lte("published_at", new Date(now).toISOString()).not("slug", "is", null).neq("slug", "").order("published_at", { ascending: false }).limit(1000);
  if (error) throw error;
  const rows = (data || []).map((r: any) => `  <url><loc>${esc(`${SITE}/news/${encodeURIComponent(r.slug)}`)}</loc><news:news><news:publication><news:name>SKOR Africa</news:name><news:language>en</news:language></news:publication><news:publication_date>${new Date(r.published_at).toISOString()}</news:publication_date><news:title>${esc(String(r.title || ""))}</news:title></news:news></url>`).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${rows}\n</urlset>\n`, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300, s-maxage=300", "x-skor-sitemap-source": "live-news", "x-skor-sitemap-count": String((data || []).length) } });
}
Deno.serve(async (req: Request) => {
  try {
    const type = new URL(req.url).searchParams.get("type");
    if (type === "news") return await newsSitemap();
    const u = new Map<string, any>();
    const add = (path: string, lastmod: string | null | undefined, priority: string, changefreq: string) => { const loc = SITE + (path === "/" ? "" : path); u.set(loc, { loc, lastmod, priority, changefreq }); };
    for (const p of STATIC) add(p, null, p === "/" ? "1.0" : "0.6", p === "/" ? "daily" : "weekly");
    const [registry, lists, institutions] = await Promise.all([
      db.from("competition_registry").select("slug,canonical_path,updated_at").eq("visibility", "public").eq("discovery_enabled", true).eq("sitemap_enabled", true).in("status", ["active", "prototype"]).limit(5000),
      db.rpc("seo_sitemap_lists"),
      db.from("institution_profiles").select("public_slug,updated_at").eq("status", "active").not("public_slug", "is", null).limit(1000),
    ]);
    if (lists.error) throw lists.error;
    const L = lists.data || {};
    const registrySlugs = new Set((registry.data || []).map((r: any) => String(r.slug || "").toLowerCase()));
    // Demonstration environments (sample data) are noindex and stay out of the sitemap.
    const DEMO_PATHS = new Set(["/eko2026", "/nuga28"]);
    for (const r of registry.data || []) { const p = canonicalPath(r.slug, r.canonical_path); if (!DEMO_PATHS.has(p)) add(p, r.updated_at, "0.9", "daily"); }
    for (const r of L.competitions || []) if (!registrySlugs.has(String(r.key || "").toLowerCase())) add(`/competition/${encodeURIComponent(r.key)}`, r.updated_at, "0.9", "daily");
    // Matches are listed at their readable address (/matches/<edition-round-home-vs-away-date>).
    const slugRows: any[] = [];
    for (let from = 0; from < 20000; from += 1000) { const { data: page } = await db.from("match_public_slugs").select("match_id,slug").eq("is_current", true).range(from, from + 999); slugRows.push(...(page || [])); if (!page || page.length < 1000) break; }
    const matchSlug = new Map(slugRows.map((r: any) => [r.match_id, r.slug]));
    for (const r of L.matches || []) add(`/matches/${encodeURIComponent(matchSlug.get(r.key) || r.key)}`, r.updated_at, "0.6", "monthly");
    for (const r of L.clubs || []) add(`/club/${encodeURIComponent(r.key)}`, r.updated_at, "0.7", "weekly");
    for (const r of L.players || []) add(`/athlete/${encodeURIComponent(r.key)}`, r.updated_at, "0.6", "weekly");
    for (const r of L.venues || []) add(`/venue/${encodeURIComponent(r.key)}`, r.updated_at, "0.6", "weekly");
    for (const r of L.coaches || []) add(`/coach/${encodeURIComponent(r.key)}`, r.updated_at, "0.5", "weekly");
    for (const r of L.posts || []) add(`/news/${encodeURIComponent(r.key)}`, r.updated_at, "0.8", "monthly");
    // Newsroom section pages, competition news hubs and author pages (3+ stories, like the crawler pages).
    const { data: stories } = await db.from("blog_posts").select("newsroom_section,competition_id,author_slug,published_at,updated_at").ilike("status", "published").limit(5000);
    const tally = (key: (r: any) => string | null) => { const m = new Map<string, { n: number; last: string }>(); for (const r of stories || []) { const k = key(r); if (!k) continue; const last = r.updated_at || r.published_at || ""; const e = m.get(k) || { n: 0, last: "" }; e.n++; if (last > e.last) e.last = last; m.set(k, e); } return m; };
    let newest = ""; for (const r of stories || []) if ((r.published_at || "") > newest) newest = r.published_at;
    add("/news", newest || null, "0.9", "hourly");
    add("/news/magazine", newest || null, "0.6", "daily");
    add("/news/archive", newest || null, "0.5", "daily");
    add("/news/how-skor-ratings-work", null, "0.5", "monthly");
    for (const [s, e] of tally((r) => r.newsroom_section)) if (e.n >= 3) add(`/news/${NEWS_SECTION[s] || slugify(s)}`, e.last, "0.7", "daily");
    for (const [a, e] of tally((r) => r.author_slug)) if (e.n >= 1) add(`/news/author/${encodeURIComponent(a)}`, e.last, "0.5", "weekly");
    const hubs = [...tally((r) => r.competition_id)].filter(([, e]) => e.n >= 3);
    if (hubs.length) { const { data: comps } = await db.from("competitions").select("id,slug").in("id", hubs.map(([id]) => id)); const slugOf = new Map((comps || []).map((c: any) => [c.id, c.slug || c.id])); for (const [id, e] of hubs) add(`/news/competition/${encodeURIComponent(String(slugOf.get(id) || id))}`, e.last, "0.7", "daily"); }
    // Reports library: the hub and every published PDF report.
    const { data: reports } = await db.from("report_documents").select("slug,published_at,updated_at").eq("status", "published").limit(2000);
    let newestReport = ""; for (const r of reports || []) { const t = r.updated_at || r.published_at || ""; if (t > newestReport) newestReport = t; add(`/news/reports/${encodeURIComponent(r.slug)}`, t || null, "0.7", "monthly"); }
    add("/news/reports", newestReport || null, "0.7", "weekly");
    for (const r of institutions.data || []) add(`/${encodeURIComponent(r.public_slug)}`, r.updated_at, "0.9", "daily");
    // /news/sitemap.xml lists only SKOR News addresses.
    const list = type === "news-all" ? [...u.values()].filter((r) => r.loc === `${SITE}/news` || r.loc.startsWith(`${SITE}/news/`)) : [...u.values()];
    const rows = list.map((r) => { const lastmod = day(r.lastmod); return `  <url><loc>${esc(r.loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}<changefreq>${r.changefreq}</changefreq><priority>${r.priority}</priority></url>`; }).join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</urlset>\n`;
    return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300, s-maxage=300, stale-while-revalidate=3600", "x-skor-sitemap-source": "live-database", "x-skor-sitemap-count": String(list.length) } });
  } catch (error) {
    console.error("sitemap generation failed", error);
    return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', { status: 500, headers: { "content-type": "application/xml; charset=utf-8" } });
  }
});
