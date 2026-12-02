import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

const db = createClient(
  Deno.env.get("SUPABASE_URL") || "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const ORIGIN = "https://skor.africa";
const staticRoutes = ['/', '/discover', '/search', '/newsroom', '/media', '/players', '/clubs', '/match-centre', '/rankings', '/referees', '/coaches', '/records', '/records/motm', '/sport-history', '/season-review', '/hall-of-fame', '/scout', '/about', '/contact', '/help', '/privacy', '/terms', '/cookies', '/copyright', '/community-guidelines', '/gatig', '/nuga28', '/eko2026', '/npfl', '/slplu'];
const esc = (v:string) => v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const enc = (v:any) => encodeURIComponent(String(v ?? '').trim());
const date = (v:any) => String(v || new Date().toISOString()).slice(0,10);

Deno.serve(async req => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  const urls = new Map<string,string>();
  const today = date(new Date().toISOString());
  for (const route of staticRoutes) urls.set(`${ORIGIN}${route === '/' ? '/' : route}`, today);

  const [competitions,tournaments,clubs,players,matches,posts] = await Promise.all([
    db.from('competitions').select('slug,updated_at').eq('is_public',true).limit(5000),
    db.from('tournaments').select('slug,id,updated_at').eq('is_public',true).limit(5000),
    db.from('clubs').select('slug,id,updated_at').limit(5000),
    db.from('player_profiles').select('public_slug,id,updated_at').eq('is_public',true).limit(5000),
    db.from('matches').select('id,updated_at,match_date,status').in('status',['Completed','completed','Live','live','Scheduled','scheduled']).limit(10000),
    db.from('blog_posts').select('slug,updated_at,published_at,status').in('status',['Published','published']).limit(5000),
  ]);

  for (const r of competitions.data || []) if (r.slug) urls.set(`${ORIGIN}/competition/${enc(r.slug)}`, date(r.updated_at));
  for (const r of tournaments.data || []) urls.set(`${ORIGIN}/tournament/${enc(r.slug || r.id)}`, date(r.updated_at));
  for (const r of clubs.data || []) urls.set(`${ORIGIN}/clubs/${enc(r.slug || r.id)}`, date(r.updated_at));
  for (const r of players.data || []) urls.set(`${ORIGIN}/athlete/${enc(r.public_slug || r.id)}`, date(r.updated_at));
  for (const r of matches.data || []) if (r.id) urls.set(`${ORIGIN}/matches/${enc(r.id)}`, date(r.updated_at || r.match_date));
  for (const r of posts.data || []) if (r.slug) urls.set(`${ORIGIN}/blog/${enc(r.slug)}`, date(r.updated_at || r.published_at));

  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...urls.entries()].map(([loc,lastmod]) => `  <url><loc>${esc(loc)}</loc><lastmod>${lastmod}</lastmod><changefreq>${loc.includes('/matches/')?'hourly':loc===`${ORIGIN}/`?'daily':'weekly'}</changefreq><priority>${loc===`${ORIGIN}/`?'1.0':loc.includes('/matches/')?'0.8':'0.7'}</priority></url>`).join('\n')}\n</urlset>`;
  return new Response(req.method === 'HEAD' ? null : body, {
    status: 200,
    headers: {
      'content-type':'application/xml; charset=utf-8',
      'cache-control':'public, max-age=300, stale-while-revalidate=3600',
      'access-control-allow-origin':'*',
      'x-skor-sitemap-urls':String(urls.size),
    },
  });
});
