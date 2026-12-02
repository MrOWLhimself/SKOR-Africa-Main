import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, ImageDown, Loader2, Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { addHighlight, getFeatureSponsor, getMatchHighlights, removeHighlight, sponsorClick, youtubeEmbed } from "@/lib/engagement";
import { shareImage } from "@/lib/shareCards";

/** "Presented by" strip for a sponsored feature. Renders nothing when the feature has no sponsor. */
export function SponsorStrip({ tournamentId, feature, className = "" }) {
  const { data } = useQuery({ queryKey: ["feature-sponsor", tournamentId, feature], queryFn: () => getFeatureSponsor(tournamentId, feature), enabled: !!tournamentId, staleTime: 5 * 60000, retry: false });
  if (!data) return null;
  const body = (
    <span className="flex items-center gap-2">
      <span className="text-[10px] font-black uppercase tracking-widest text-white/45">Presented by</span>
      {data.logo_url ? <img src={data.logo_url} alt={data.name} className="h-6 max-w-[110px] object-contain" /> : <b className="text-sm text-white">{data.name}</b>}
      {data.tagline && <span className="hidden truncate text-xs text-white/55 sm:inline">{data.tagline}</span>}
    </span>
  );
  return data.link_url
    ? <a href={data.link_url} target="_blank" rel="noopener noreferrer sponsored" onClick={() => sponsorClick(data.id)} className={`inline-flex min-h-9 items-center rounded-xl border border-white/10 bg-white/[.03] px-3 ${className}`}>{body}</a>
    : <div className={`inline-flex min-h-9 items-center rounded-xl border border-white/10 bg-white/[.03] px-3 ${className}`}>{body}</div>;
}

/** Button that renders an image (async () => Blob) and opens the share sheet / downloads it. */
export function ShareImageButton({ render, title, url, filename, label = "Share image", className = "", onDone }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { const b = await render(); const how = await shareImage(b, { title, url, filename }); if (how === "downloaded") toast.success("Image saved. Post it on your Status!"); if (how && how !== "cancelled") onDone?.(how); }
    catch (e) { toast.error(e.message || "Could not create the image"); } finally { setBusy(false); }
  };
  return <button type="button" onClick={go} disabled={busy} className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-bold text-white disabled:opacity-50 ${className}`}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />}{label}</button>;
}

function Embed({ h }) {
  const yt = youtubeEmbed(h.url);
  if (yt) return <div className="aspect-video overflow-hidden rounded-2xl bg-black"><iframe src={yt} title={h.title} className="h-full w-full" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" /></div>;
  if (h.provider === "video") return <video src={h.url} controls preload="metadata" className="aspect-video w-full rounded-2xl bg-black" />;
  return <a href={h.url} target="_blank" rel="noopener noreferrer" className="flex aspect-video items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[.04] text-sm font-bold text-white"><Play className="h-5 w-5 text-[#BFFE00]" />Watch on {h.provider === "link" ? "the web" : h.provider}<ExternalLink className="h-4 w-4" /></a>;
}

/** Highlights for one match; organisers and the two clubs can add YouTube/TikTok/Instagram/Facebook/video links. */
export function MatchHighlights({ matchId, events = [] }) {
  const qc = useQueryClient();
  const key = ["match-highlights", matchId];
  const { data } = useQuery({ queryKey: key, queryFn: () => getMatchHighlights(matchId), enabled: !!matchId });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ url: "", title: "", event: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { setForm({ url: "", title: "", event: "" }); }, [matchId]);
  if (!data || (!data.items.length && !data.can_add)) return null;
  const goals = events.filter((e) => /goal/i.test(e.event_type || ""));
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const next = await addHighlight(matchId, form.url.trim(), form.title.trim(), form.event || null); qc.setQueryData(key, next); setForm({ url: "", title: "", event: "" }); setOpen(false); toast.success("Highlight added"); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 text-white sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-lg font-black"><Play className="h-5 w-5 text-[#BFFE00]" />Highlights</h3>
        {data.can_add && <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-bold"><Plus className="h-4 w-4" />Add video</button>}
      </div>
      {open && (
        <form onSubmit={save} className="mb-4 grid gap-2 rounded-2xl border border-white/10 bg-black/20 p-3">
          <input value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://youtu.be/… or TikTok / Instagram / Facebook link" aria-label="Video link" className="min-h-11 rounded-xl border border-white/10 bg-black/30 px-3 text-sm outline-none focus:border-[#BFFE00]" required />
          <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Title (optional), e.g. Usman's free kick" aria-label="Title" maxLength={120} className="min-h-11 rounded-xl border border-white/10 bg-black/30 px-3 text-sm outline-none focus:border-[#BFFE00]" />
          {goals.length > 0 && <select value={form.event} onChange={(e) => setForm((f) => ({ ...f, event: e.target.value }))} aria-label="Link to a goal" className="min-h-11 rounded-xl border border-white/10 bg-black/30 px-3 text-sm"><option value="">Not linked to a goal</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.minute != null ? `${g.minute}' ` : ""}{g.player_name || "Goal"}</option>)}</select>}
          <button disabled={busy || !form.url.trim()} className="min-h-11 rounded-xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-40">{busy ? "Saving…" : "Add highlight"}</button>
        </form>
      )}
      {data.items.length === 0 ? <p className="text-sm text-white/50">No highlights yet.</p> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.items.map((h) => (
            <div key={h.id}>
              <Embed h={h} />
              <div className="mt-1.5 flex items-center justify-between gap-2"><p className="truncate text-sm font-bold">{h.minute != null ? `${h.minute}' · ` : ""}{h.title}</p>
                {data.can_add && <button type="button" aria-label={`Remove ${h.title}`} onClick={async () => { if (!window.confirm("Remove this highlight?")) return; try { await removeHighlight(h.id); qc.invalidateQueries({ queryKey: key }); } catch (e) { toast.error(e.message); } }} className="grid h-8 w-8 place-items-center rounded-lg text-white/45 hover:text-red-300"><Trash2 className="h-4 w-4" /></button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
