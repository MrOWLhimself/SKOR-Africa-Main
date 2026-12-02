import fs from "node:fs";
import path from "node:path";
import { PUBLIC_SITEMAP_ROUTES, SITE_URL } from "../src/lib/routeMeta.js";

const today = new Date().toISOString().slice(0, 10);
const urls = new Map(
  PUBLIC_SITEMAP_ROUTES.map((route) => [
    `${SITE_URL}${route === "/" ? "" : route}`,
    today,
  ]),
);
const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const anon =
  process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
const esc = (value) => encodeURIComponent(String(value || "").trim());
async function addDynamic(endpoint, makeUrl) {
  if (!supabaseUrl || !anon) return;
  try {
    const r = await fetch(`${supabaseUrl}/rest/v1/${endpoint}`, {
      headers: { apikey: anon, Authorization: `Bearer ${anon}` },
    });
    if (!r.ok) {
      console.warn(`Sitemap source failed ${r.status}: ${endpoint}`);
      return;
    }
    for (const row of await r.json()) {
      const u = makeUrl(row);
      if (u)
        urls.set(
          u,
          String(
            row.updated_at || row.published_at || row.match_date || today,
          ).slice(0, 10),
        );
    }
  } catch (error) {
    console.warn(`Sitemap source error: ${endpoint}`, error?.message || error);
  }
}

await addDynamic(
  "blog_posts?select=slug,updated_at,published_at&status=in.(Published,published)&limit=5000",
  (r) => (r.slug ? `${SITE_URL}/blog/${esc(r.slug)}` : null),
);
await addDynamic(
  "competitions?select=slug,updated_at&is_public=eq.true&limit=5000",
  (r) => (r.slug ? `${SITE_URL}/competition/${esc(r.slug)}` : null),
);
await addDynamic(
  "tournaments?select=slug,id,updated_at&is_public=eq.true&limit=5000",
  (r) => `${SITE_URL}/tournament/${esc(r.slug || r.id)}`,
);
await addDynamic(
  "clubs?select=slug,id,updated_at&limit=5000",
  (r) => `${SITE_URL}/clubs/${esc(r.slug || r.id)}`,
);
await addDynamic(
  "player_profiles?select=public_slug,id,updated_at&is_public=eq.true&limit=5000",
  (r) => `${SITE_URL}/athlete/${esc(r.public_slug || r.id)}`,
);
await addDynamic(
  "matches?select=id,updated_at,match_date,status&status=in.(Completed,completed,Live,live,Scheduled,scheduled)&limit=10000",
  (r) => (r.id ? `${SITE_URL}/matches/${esc(r.id)}` : null),
);
await addDynamic(
  "institution_profiles?select=public_slug,updated_at&status=eq.active&public_slug=not.is.null&limit=1000",
  (r) => (r.public_slug ? `${SITE_URL}/${esc(r.public_slug)}` : null),
);

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...urls.entries()].map(([loc, lastmod]) => `  <url><loc>${loc.replace(/&/g, "&amp;")}</loc><lastmod>${lastmod}</lastmod><changefreq>${loc === SITE_URL ? "daily" : loc.includes("/matches/") ? "hourly" : "weekly"}</changefreq><priority>${loc === SITE_URL ? "1.0" : loc.includes("/matches/") ? "0.8" : "0.7"}</priority></url>`).join("\n")}\n</urlset>\n`;
fs.writeFileSync(path.resolve("public/sitemap-fallback.xml"), xml);
console.log(`Generated sitemap-fallback.xml with ${urls.size} URLs`);
