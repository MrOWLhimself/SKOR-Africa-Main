import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ExternalLink, Lightbulb, Loader2, MapPin, Pencil, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SURFACES, mapsLink, surfaceLabel, updateVenue, venuePage } from "@/lib/venues";

const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "");
const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";

/** Public page for one place: details, map link, upcoming matches, results and competitions held there. */
export default function VenuePage() {
  const { slug } = useParams();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["venue", slug], queryFn: () => venuePage(slug), retry: false });
  const v = data?.venue || {}, s = data?.stats || {};
  const where = [v.city, v.state].filter(Boolean).join(", ");
  usePageMeta(data ? { title: `${v.name}${v.city ? `, ${v.city}` : ""} | Venue | SKOR Africa`,
    description: `${v.name}${where ? ` in ${where}` : ""}: ${s.matches || 0} matches in ${s.competitions || 0} competitions on SKOR Africa. Fixtures, results and directions.`,
    url: `https://skor.africa/venue/${v.slug}`, image: v.photo_url || undefined,
    structuredData: { "@context": "https://schema.org", "@type": "StadiumOrArena", name: v.name, address: { "@type": "PostalAddress", addressLocality: v.city || undefined, addressRegion: v.state || undefined, addressCountry: "NG", streetAddress: v.address || undefined },
      ...(v.latitude != null && v.longitude != null ? { geo: { "@type": "GeoCoordinates", latitude: v.latitude, longitude: v.longitude } } : {}), maximumAttendeeCapacity: v.capacity || undefined, url: `https://skor.africa/venue/${v.slug}` } } : { title: "Venue | SKOR Africa" });
  if (isLoading) return <main className="grid min-h-[60vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></main>;
  if (error) return <main className="grid min-h-[60vh] place-items-center px-4 text-sm font-bold">Place not found. <Link to="/venues" className="ml-1 underline">All venues</Link></main>;
  const facts = [v.surface && surfaceLabel(v.surface), v.capacity && `${Number(v.capacity).toLocaleString()} capacity`, v.floodlights && "Floodlights"].filter(Boolean);
  return (
    <main className="mx-auto max-w-3xl space-y-3 px-4 py-6 pb-28">
      {v.photo_url && <img src={v.photo_url} alt={v.name} className="max-h-64 w-full rounded-2xl object-cover" />}
      <header>
        <Link to="/venues" className="text-xs font-black uppercase tracking-[.2em] text-primary">Venues</Link>
        <h1 className="font-heading text-3xl">{v.name}</h1>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="h-4 w-4" />{[v.address, where].filter(Boolean).join(", ") || "Location not added yet"}</p>
        {facts.length > 0 && <p className="mt-1 text-sm">{facts.join(" · ")}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={mapsLink(v)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-bold hover:border-primary"><ExternalLink className="h-3.5 w-3.5" />Directions</a>
          {v.can_edit && <button type="button" onClick={() => setEditing((x) => !x)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-bold"><Pencil className="h-3.5 w-3.5" />Edit details</button>}
        </div>
      </header>
      {editing && <EditPlace v={v} onDone={() => { setEditing(false); qc.invalidateQueries({ queryKey: ["venue", slug] }); }} />}
      <section className="grid grid-cols-3 gap-2">{[["Matches", s.matches], ["Played", s.played], ["Goals", s.goals]].map(([l, n]) => (
        <div key={l} className="rounded-2xl border border-border bg-card p-3 text-center"><p className="text-2xl font-black">{n || 0}</p><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{l}</p></div>))}</section>
      {(data.upcoming || []).length > 0 && <Block icon={CalendarClock} title="Upcoming matches">{data.upcoming.map((m) => (
        <Link key={m.id} to={`/matches/${m.id}`} className="block py-2 text-sm hover:text-primary">
          <span className="block text-xs text-muted-foreground">{day(m.date)}{m.time && m.time !== "00:00" ? ` · ${m.time}` : ""} · {m.competition}</span><span className="block font-bold">{m.home} vs {m.away}</span></Link>))}</Block>}
      {(data.recent || []).length > 0 && <Block icon={Trophy} title="Recent results">{data.recent.map((m) => (
        <Link key={m.id} to={`/matches/${m.id}`} className="block py-2 text-sm hover:text-primary">
          <span className="block text-xs text-muted-foreground">{day(m.date)} · {m.competition}</span><span className="block">{m.home} <b>{m.score}</b> {m.away}</span></Link>))}</Block>}
      {(data.competitions || []).length > 0 && <Block icon={Users} title="Competitions played here">{data.competitions.map((c) => (
        <Link key={`${c.slug}-${c.name}`} to={`/competition/${c.slug}`} className="flex justify-between py-2 text-sm hover:text-primary"><span>{c.name}</span><span className="text-xs text-muted-foreground">{c.matches} matches</span></Link>))}</Block>}
      {!s.matches && <p className="flex items-center gap-2 rounded-2xl border border-border p-4 text-sm text-muted-foreground"><Lightbulb className="h-4 w-4" />No matches here yet. Organisers can choose this place when they schedule a fixture.</p>}
    </main>
  );
}

function Block({ icon: Icon, title, children }) {
  return <section className="rounded-2xl border border-border bg-card p-4"><h2 className="flex items-center gap-2 font-bold"><Icon className="h-4 w-4 text-primary" />{title}</h2><div className="mt-1 divide-y divide-border/60">{children}</div></section>;
}

function EditPlace({ v, onDone }) {
  const [f, setF] = useState({ address: v.address || "", city: v.city || "", state: v.state || "", surface: v.surface || "", capacity: v.capacity ?? "", floodlights: !!v.floodlights, photo_url: v.photo_url || "", latitude: v.latitude ?? "", longitude: v.longitude ?? "", notes: v.notes || "" });
  const [busy, setBusy] = useState(false);
  const set = (k, val) => setF((x) => ({ ...x, [k]: val }));
  const save = async (e) => { e.preventDefault(); setBusy(true); try { await updateVenue(v.id, f); toast.success("Saved"); onDone(); } catch (err) { toast.error(err.message); } finally { setBusy(false); } };
  return (
    <form onSubmit={save} className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
      <label className="text-sm font-bold sm:col-span-2">Address or landmark<input value={f.address} onChange={(e) => set("address", e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">Town or city<input value={f.city} onChange={(e) => set("city", e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">State<input value={f.state} onChange={(e) => set("state", e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">Surface<select value={f.surface} onChange={(e) => set("surface", e.target.value)} className={input}><option value="">Not sure</option>{SURFACES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-sm font-bold">Capacity<input type="number" min="0" value={f.capacity} onChange={(e) => set("capacity", e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">Latitude<input value={f.latitude} onChange={(e) => set("latitude", e.target.value)} placeholder="e.g. 6.8205" className={input} /></label>
      <label className="text-sm font-bold">Longitude<input value={f.longitude} onChange={(e) => set("longitude", e.target.value)} placeholder="e.g. 3.9173" className={input} /></label>
      <label className="text-sm font-bold sm:col-span-2">Photo link<input value={f.photo_url} onChange={(e) => set("photo_url", e.target.value)} className={input} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.floodlights} onChange={(e) => set("floodlights", e.target.checked)} className="h-5 w-5 accent-primary" />Has floodlights</label>
      <div className="flex gap-2 sm:col-span-2"><button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
        <button type="button" onClick={onDone} className="min-h-11 rounded-xl border border-border px-4 text-sm font-bold">Cancel</button></div>
    </form>
  );
}
