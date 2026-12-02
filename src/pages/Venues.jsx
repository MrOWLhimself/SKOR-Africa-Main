import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MapPin, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SURFACES, addVenue, searchVenues, surfaceLabel } from "@/lib/venues";

const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";

/** Places directory: every stadium, campus field and pitch used on SKOR. Anyone signed in can add a place. */
export default function Venues() {
  const { user } = useAuth();
  const [q, setQ] = useState(""); const [adding, setAdding] = useState(false);
  const { data: rows = [], isLoading } = useQuery({ queryKey: ["venues", q], queryFn: () => searchVenues(q, 200) });
  usePageMeta({ title: "Football venues and sports grounds in Nigeria | SKOR Africa", description: "Stadiums, campus fields and pitches where competitions on SKOR Africa are played, with the matches held at each ground.", url: "https://skor.africa/venues" });
  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 pb-28">
      <header><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Places</p><h1 className="font-heading text-3xl">Venues</h1>
        <p className="text-sm text-muted-foreground">Stadiums, campus fields and pitches where SKOR competitions are played.</p></header>
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-[1.1rem] h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or town" className={`${input} pl-9`} aria-label="Search venues" /></label>
        {user && <button type="button" onClick={() => setAdding((v) => !v)} className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"><Plus className="h-4 w-4" />Add a place</button>}
      </div>
      {adding && <AddPlace onDone={() => setAdding(false)} />}
      {isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : (
        <div className="grid gap-2 sm:grid-cols-2">{rows.map((v) => (
          <Link key={v.id} to={`/venue/${v.slug}`} className="flex gap-3 rounded-2xl border border-border bg-card p-3 hover:border-primary">
            <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-secondary">{v.photo ? <img src={v.photo} alt="" className="h-full w-full object-cover" /> : <MapPin className="h-5 w-5 text-primary" />}</div>
            <div className="min-w-0"><p className="truncate font-bold">{v.name}</p><p className="truncate text-xs text-muted-foreground">{[v.city, v.state].filter(Boolean).join(", ") || "Location not added"}{v.surface ? ` · ${surfaceLabel(v.surface)}` : ""}</p>
              <p className="text-xs text-muted-foreground">{v.matches} match{v.matches === 1 ? "" : "es"}</p></div>
          </Link>))}
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No place found.</p>}
        </div>)}
    </main>
  );
}

function AddPlace({ onDone }) {
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", address: "", city: "", state: "", surface: "", capacity: "", floodlights: false });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (e) => { e.preventDefault(); setBusy(true); try { const r = await addVenue(f); toast.success(r.existing ? `${r.name} is already listed` : `${r.name} added`); onDone(); nav(`/venue/${r.slug}`); } catch (err) { toast.error(err.message); } finally { setBusy(false); } };
  return (
    <form onSubmit={save} className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
      <label className="text-sm font-bold sm:col-span-2">Name of the place<input required value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Lekan Salami Stadium" className={input} /></label>
      <label className="text-sm font-bold sm:col-span-2">Address or landmark<input value={f.address} onChange={(e) => set("address", e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">Town or city<input value={f.city} onChange={(e) => set("city", e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">State<input value={f.state} onChange={(e) => set("state", e.target.value)} className={input} /></label>
      <label className="text-sm font-bold">Surface<select value={f.surface} onChange={(e) => set("surface", e.target.value)} className={input}><option value="">Not sure</option>{SURFACES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-sm font-bold">Capacity<input type="number" min="0" value={f.capacity} onChange={(e) => set("capacity", e.target.value)} className={input} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.floodlights} onChange={(e) => set("floodlights", e.target.checked)} className="h-5 w-5 accent-primary" />Has floodlights</label>
      <div className="flex gap-2 sm:col-span-2"><button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy ? "Saving…" : "Add place"}</button>
        <button type="button" onClick={onDone} className="min-h-11 rounded-xl border border-border px-4 text-sm font-bold">Cancel</button></div>
    </form>
  );
}
