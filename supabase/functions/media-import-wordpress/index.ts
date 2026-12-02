// One-off: copies the media.skor.africa (WordPress) Media Room photos into main-site media (public.skor_media).
// Runs only with a single-use token stored in public.skor_media_import_jobs (no API access for anon/authenticated).
// Each photo is resized to 1600 px (JPEG q80) plus a 480 px thumbnail before storage.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";
import { Image } from "https://deno.land/x/imagescript@1.3.0/mod.ts";

const WP = "https://media.skor.africa/wp-json/skor-media/v1/media";
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

async function shrink(bytes: Uint8Array, edge: number, q: number) {
  const img = await Image.decode(bytes);
  const scale = Math.min(1, edge / Math.max(img.width, img.height));
  if (scale < 1) img.resize(Math.round(img.width * scale), Math.round(img.height * scale));
  let out = await img.encodeJPEG(q);
  if (out.length > 950 * 1024) out = await img.encodeJPEG(Math.max(55, q - 20));
  return { out, width: img.width, height: img.height };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { token } = await req.json().catch(() => ({}));
  const { data: job } = await db.from("skor_media_import_jobs").select("*").eq("token", String(token || "")).eq("status", "pending").maybeSingle();
  if (!job) return json({ error: "Invalid or used token" }, 403);
  await db.from("skor_media_import_jobs").update({ status: "running" }).eq("id", job.id);
  const fallback = job.fallback_scope || {};
  const base = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/skor-media/`;
  const res = await fetch(`${WP}?per_page=100&page=1`, { headers: { Accept: "application/json" } });
  const items = (await res.json())?.items || [];
  const report: Record<string, unknown>[] = [];
  for (const it of items) {
    try {
      if (it.media_type !== "image") { report.push({ uuid: it.uuid, skipped: "not an image" }); continue; }
      const { data: exists } = await db.from("skor_media").select("id").eq("source", "wordpress").eq("source_ref", it.uuid).maybeSingle();
      if (exists) { report.push({ uuid: it.uuid, skipped: "already imported" }); continue; }
      const r = await fetch(it.preview_url);
      if (!r.ok) throw new Error(`download ${r.status}`);
      const ctype = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const raw = new Uint8Array(await r.arrayBuffer());
      if (!ctype.startsWith("image/")) throw new Error(`not an image: ${ctype} ${new TextDecoder().decode(raw.slice(0, 60))}`);
      // WordPress previews are already resized; keep them as they are when small enough, otherwise re-encode (JPEG/PNG only).
      let fullBytes = raw, fullType = ctype, width = 0, height = 0;
      if (raw.length > 950 * 1024 || !["image/jpeg", "image/webp"].includes(ctype)) {
        const f = await shrink(raw, 1600, 80); fullBytes = f.out; fullType = "image/jpeg"; width = f.width; height = f.height;
      }
      const ext = fullType === "image/webp" ? "webp" : "jpg";
      const path = `import/wordpress/${it.uuid}.${ext}`;
      const u1 = await db.storage.from("skor-media").upload(path, fullBytes, { contentType: fullType, cacheControl: "31536000", upsert: true });
      if (u1.error) throw u1.error;
      let tpath: string | null = null;
      const tr = it.thumbnail_url ? await fetch(it.thumbnail_url) : null;
      const ttype = (tr?.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (tr?.ok && ["image/jpeg", "image/webp"].includes(ttype)) {
        const tb = new Uint8Array(await tr.arrayBuffer());
        tpath = `import/wordpress/${it.uuid}-t.${ttype === "image/webp" ? "webp" : "jpg"}`;
        const u2 = await db.storage.from("skor-media").upload(tpath, tb, { contentType: ttype, cacheControl: "31536000", upsert: true });
        if (u2.error) tpath = null;
      }
      const full = { out: fullBytes, width: width || null, height: height || null };
      const tagged = it.tournament_id || it.competition_id || it.match_id || it.club_id;
      const scope = tagged ? { tournament_id: it.tournament_id || null, competition_id: it.competition_id || null, match_id: it.match_id || null, club_id: it.club_id || null } : fallback;
      const { error } = await db.from("skor_media").insert({
        kind: "photo", storage_path: path, url: base + path, thumb_url: tpath ? base + tpath : null, width: full.width, height: full.height,
        bytes: full.out.length, original_bytes: raw.length, caption: it.caption || null, credit: "SKOR Media Room",
        ...scope, source: "wordpress", source_ref: it.uuid, created_at: (it.created_at || "").replace(" ", "T") + "Z",
      });
      if (error) throw error;
      report.push({ uuid: it.uuid, ok: true, type: fullType, kb_before: Math.round(raw.length / 1024), kb_after: Math.round(full.out.length / 1024), scope: scope.tournament_id || scope.competition_id });
    } catch (e) {
      report.push({ uuid: it.uuid, error: String((e as Error)?.message || e) });
    }
  }
  await db.from("skor_media_import_jobs").update({ status: "done", report, token: null, finished_at: new Date().toISOString() }).eq("id", job.id);
  return json({ total: items.length, imported: report.filter((r) => r.ok).length, report });
});
