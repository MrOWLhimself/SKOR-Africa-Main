import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ImagePlus, Instagram, Loader2, MessageCircle, Plus, Trash2, X } from "lucide-react";
import { updateSet, SIDE_COLORS } from "@/lib/streetSet";
import { processAndUploadPhoto } from "@/lib/fanLeagueEngine";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const input = "mt-1 w-full rounded-xl border border-white/15 bg-black/30 p-3 text-sm";
const card = "rounded-3xl border border-white/10 bg-[#0D1310] p-4";

/** "Sundays 07:00 · Wednesdays 18:00 (Unilag pitch)" */
export function scheduleText(set) {
  const list = Array.isArray(set?.schedule) && set.schedule.length ? set.schedule : set?.day ? [{ day: set.day, time: set.time }] : [];
  return list.map((x) => `${x.day}s${x.time ? ` ${String(x.time).slice(0, 5)}` : ""}${x.location && x.location !== set.location ? ` (${x.location})` : ""}`).join(" · ");
}

/** Preset colours plus the group's own kit colours plus any custom colour. */
export function ColorPick({ value, onChange, kits = [], label = "Colour" }) {
  const presets = [...kits.map((k) => [k.name, k.color]), ...SIDE_COLORS.filter(([, c]) => !kits.some((k) => k.color.toLowerCase() === c.toLowerCase()))];
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      {presets.map(([n, c]) => <button key={c} type="button" title={n} aria-label={n} onClick={() => onChange(c, n)} className={`h-7 w-7 rounded-full border-2 ${String(value).toLowerCase() === c.toLowerCase() ? "border-white" : "border-transparent"}`} style={{ background: c }} />)}
      <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-white/40" title="Any colour"><span className="sr-only">Pick any colour</span>
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value || "") ? value : "#bffe00"} onChange={(e) => onChange(e.target.value, null)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /><Plus className="m-auto mt-1 h-4 w-4 text-white/60" /></label>
    </div>
  );
}

async function upload(file) { const r = await processAndUploadPhoto(file); return r.photo; }

/** Settings → Profile: photos, playing days, kit colours, links, fee and rules. */
export function ProfileEditor({ detail, refreshSet }) {
  const s = detail.set;
  const [f, setF] = useState({
    description: s.description || "", logo_url: s.logo || "", cover_url: s.cover || "", gallery: s.gallery || [],
    schedule: Array.isArray(s.schedule) && s.schedule.length ? s.schedule : [{ day: s.day || "Sunday", time: s.time || "07:00", location: s.location || "" }],
    kit_colors: Array.isArray(s.kit_colors) && s.kit_colors.length ? s.kit_colors : [{ name: "Bibs", color: "#FF9F43" }, { name: "No bibs", color: "#F2F2F2" }],
    whatsapp_url: s.whatsapp_url || "", instagram_url: s.instagram_url || "", fee: s.fee || "", rules: s.rules || "",
  });
  const [up, setUp] = useState("");
  const save = useMutation({ mutationFn: () => updateSet(s.id, f), onSuccess: () => { toast.success("Profile saved"); refreshSet(); }, onError: (e) => toast.error(e.message) });
  const pick = async (key, file) => {
    if (!file) return; setUp(key);
    try { const url = await upload(file); setF((x) => (key === "gallery" ? { ...x, gallery: [...x.gallery, url].slice(0, 12) } : { ...x, [key]: url })); toast.success("Photo added. Save to keep it."); }
    catch (e) { toast.error(e.message); } finally { setUp(""); }
  };
  const setRow = (key, i, patch) => setF((x) => ({ ...x, [key]: x[key].map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const PhotoButton = ({ k, label }) => <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-white/[.08] px-3 text-xs font-black">{up === k ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{label}<input type="file" accept="image/*" className="hidden" onChange={(e) => pick(k, e.target.files?.[0])} /></label>;
  return (
    <section className={`${card} space-y-4`}>
      <h3 className="text-sm font-black">Group profile</h3>
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/30" style={{ aspectRatio: "3 / 1" }}>
        {f.cover_url ? <img src={f.cover_url} alt="" className="h-full w-full object-cover" /> : <p className="grid h-full place-items-center text-xs text-white/40">No cover photo</p>}
        {f.logo_url && <img src={f.logo_url} alt="" className="absolute bottom-2 left-2 h-14 w-14 rounded-xl border-2 border-black object-cover" />}
      </div>
      <div className="flex flex-wrap gap-2">{PhotoButton({ k: "cover_url", label: f.cover_url ? "Change cover" : "Add cover photo" })}{PhotoButton({ k: "logo_url", label: f.logo_url ? "Change logo" : "Add logo" })}</div>
      <label className="block text-xs font-bold">About the group<textarea rows={3} maxLength={1000} className={input} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Who you are, the level, what to bring…" /></label>

      <div>
        <p className="text-xs font-bold">Playing days</p>
        {f.schedule.map((r, i) => (
          <div key={i} className="mt-2 grid grid-cols-[1fr_auto_auto] gap-2 sm:grid-cols-[140px_110px_1fr_auto]">
            <select aria-label="Day" className="min-h-10 rounded-lg border border-white/15 bg-black/30 px-2 text-sm" value={r.day} onChange={(e) => setRow("schedule", i, { day: e.target.value })}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
            <input aria-label="Time" type="time" className="min-h-10 rounded-lg border border-white/15 bg-black/30 px-2 text-sm" value={r.time || ""} onChange={(e) => setRow("schedule", i, { time: e.target.value })} />
            <input aria-label="Pitch (optional)" placeholder="Pitch (if different)" className="col-span-2 min-h-10 rounded-lg border border-white/15 bg-black/30 px-2 text-sm sm:col-span-1" value={r.location || ""} onChange={(e) => setRow("schedule", i, { location: e.target.value })} />
            <button type="button" aria-label="Remove day" disabled={f.schedule.length === 1} onClick={() => setF((x) => ({ ...x, schedule: x.schedule.filter((_, j) => j !== i) }))} className="row-start-1 grid min-h-10 w-10 place-items-center rounded-lg border border-white/15 disabled:opacity-30 sm:row-start-auto"><X className="h-4 w-4" /></button>
          </div>))}
        {f.schedule.length < 7 && <button type="button" onClick={() => setF((x) => ({ ...x, schedule: [...x.schedule, { day: DAYS.find((d) => !x.schedule.some((r) => r.day === d)) || "Saturday", time: x.schedule[0]?.time || "07:00", location: "" }] }))} className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-lg bg-white/[.08] px-3 text-xs font-black"><Plus className="h-3.5 w-3.5" />Add another day</button>}
      </div>

      <div>
        <p className="text-xs font-bold">Team colours (bibs / kits you play in)</p>
        <p className="text-[11px] text-white/45">These colours are offered first when you pick sides and permanent teams.</p>
        {f.kit_colors.map((k, i) => (
          <div key={i} className="mt-2 flex flex-wrap items-center gap-2">
            <span className="h-8 w-8 rounded-full border border-white/20" style={{ background: k.color }} />
            <input aria-label="Colour name" value={k.name} maxLength={20} onChange={(e) => setRow("kit_colors", i, { name: e.target.value })} className="min-h-9 w-32 rounded-lg border border-white/15 bg-black/30 px-2 text-sm" />
            <ColorPick value={k.color} onChange={(c) => setRow("kit_colors", i, { color: c })} />
            <button type="button" aria-label="Remove colour" onClick={() => setF((x) => ({ ...x, kit_colors: x.kit_colors.filter((_, j) => j !== i) }))} className="grid h-9 w-9 place-items-center rounded-lg border border-white/15"><Trash2 className="h-4 w-4" /></button>
          </div>))}
        {f.kit_colors.length < 8 && <button type="button" onClick={() => setF((x) => ({ ...x, kit_colors: [...x.kit_colors, { name: `Team ${x.kit_colors.length + 1}`, color: "#5BC0FF" }] }))} className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-lg bg-white/[.08] px-3 text-xs font-black"><Plus className="h-3.5 w-3.5" />Add colour</button>}
      </div>

      <div>
        <p className="text-xs font-bold">Photos ({f.gallery.length}/12)</p>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">{f.gallery.map((u, i) => (
          <div key={u} className="relative aspect-square overflow-hidden rounded-xl"><img src={u} alt="" className="h-full w-full object-cover" />
            <button type="button" aria-label="Remove photo" onClick={() => setF((x) => ({ ...x, gallery: x.gallery.filter((_, j) => j !== i) }))} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/70"><X className="h-4 w-4" /></button></div>))}
          {f.gallery.length < 12 && <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-white/20 text-white/50">{up === "gallery" ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-6 w-6" />}<input type="file" accept="image/*" className="hidden" onChange={(e) => pick("gallery", e.target.files?.[0])} /></label>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-bold">WhatsApp group link<input className={input} value={f.whatsapp_url} onChange={(e) => setF({ ...f, whatsapp_url: e.target.value })} placeholder="https://chat.whatsapp.com/…" /></label>
        <label className="block text-xs font-bold">Instagram<input className={input} value={f.instagram_url} onChange={(e) => setF({ ...f, instagram_url: e.target.value })} placeholder="https://instagram.com/…" /></label>
        <label className="block text-xs font-bold">Fee (optional)<input className={input} maxLength={60} value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} placeholder="₦500 per session" /></label>
      </div>
      <label className="block text-xs font-bold">House rules<textarea rows={3} maxLength={1500} className={input} value={f.rules} onChange={(e) => setF({ ...f, rules: e.target.value })} placeholder="Arrive by 6:45, winner stays on, 2 goals or 10 minutes…" /></label>
      <button type="button" onClick={() => save.mutate()} disabled={save.isPending || !!up} className="min-h-12 w-full rounded-2xl bg-[#BFFE00] text-sm font-black text-black">{save.isPending ? "Saving…" : "Save profile"}</button>
    </section>
  );
}

/** Public About tab: description, schedule, colours, fee, rules, links and photos. */
export function AboutTab({ detail }) {
  const s = detail.set;
  return (
    <div className="space-y-3">
      <section className={card}>
        {s.description ? <p className="whitespace-pre-line text-sm text-white/80">{s.description}</p> : <p className="text-sm text-white/45">No description yet.</p>}
        <dl className="mt-3 grid gap-2 text-sm">
          <div className="flex gap-2"><dt className="w-24 shrink-0 text-white/45">When</dt><dd>{scheduleText(s) || "Not set"}</dd></div>
          {s.location && <div className="flex gap-2"><dt className="w-24 shrink-0 text-white/45">Where</dt><dd>{s.location}</dd></div>}
          {s.fee && <div className="flex gap-2"><dt className="w-24 shrink-0 text-white/45">Fee</dt><dd>{s.fee}</dd></div>}
          {(s.kit_colors || []).length > 0 && <div className="flex gap-2"><dt className="w-24 shrink-0 text-white/45">Colours</dt><dd className="flex flex-wrap gap-2">{s.kit_colors.map((k) => <span key={k.color} className="inline-flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full" style={{ background: k.color }} />{k.name}</span>)}</dd></div>}
        </dl>
        {(s.whatsapp_url || s.instagram_url) && <div className="mt-3 flex flex-wrap gap-2">
          {s.whatsapp_url && <a href={s.whatsapp_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#25D366] px-3 text-xs font-black text-[#04210F]"><MessageCircle className="h-4 w-4" />WhatsApp group</a>}
          {s.instagram_url && <a href={s.instagram_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white/[.08] px-3 text-xs font-black"><Instagram className="h-4 w-4" />Instagram</a>}
        </div>}
      </section>
      {s.rules && <section className={card}><h3 className="text-sm font-black">House rules</h3><p className="mt-1 whitespace-pre-line text-sm text-white/75">{s.rules}</p></section>}
      {(s.gallery || []).length > 0 && <section className={card}><h3 className="text-sm font-black">Photos</h3>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">{s.gallery.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-xl"><img src={u} alt="" loading="lazy" className="h-full w-full object-cover" /></a>)}</div></section>}
    </div>
  );
}
