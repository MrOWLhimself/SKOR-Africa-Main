import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Loader2, Trash2, UsersRound } from "lucide-react";
import { supabase } from "@/lib/supabase";

const rpc = async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw new Error(error.message); return data; };
const GROUPS = ["Possession", "Attack", "Defence", "Goalkeeping", "Discipline"];
const PRESETS = (home, away) => [
  { label: `Passing · ${home}`, team_side: "home", groups: ["Possession"] },
  { label: `Passing · ${away}`, team_side: "away", groups: ["Possession"] },
  { label: "Attack (both teams)", team_side: "both", groups: ["Attack"] },
  { label: "Defence (both teams)", team_side: "both", groups: ["Defence"] },
  { label: "Goalkeepers", team_side: "both", groups: ["Goalkeeping"] },
  { label: "Cards, fouls & subs", team_side: "both", groups: ["Discipline"] },
];

/** Organiser match centre: split Match Desk recording between people (one part of the desk each). */
export default function DeskStationsPanel({ matchId, home = "Home", away = "Away" }) {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({ queryKey: ["desk-stations", matchId], queryFn: () => rpc("skor_desk_stations", { p_match: matchId }), enabled: !!matchId });
  const [f, setF] = useState({ email: "", label: "", team_side: "both", groups: [] }), [busy, setBusy] = useState(false);
  const link = `${window.location.origin}/match-desk/${encodeURIComponent(matchId)}`;
  const refresh = () => qc.invalidateQueries({ queryKey: ["desk-stations", matchId] });
  const add = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const r = await rpc("skor_desk_station_save", { p_match: matchId, p: f }); toast.success(r.linked ? "Added. They've been notified." : "Added. Send them the link: they sign up with this email."); setF({ email: "", label: "", team_side: "both", groups: [] }); refresh(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const remove = async (s) => { if (!window.confirm(`Remove ${s.email} from "${s.label}"?`)) return; try { await rpc("skor_desk_station_remove", { p_station: s.id }); refresh(); } catch (err) { toast.error(err.message); } };
  const side = (s) => (s === "home" ? home : s === "away" ? away : "Both teams");
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <p className="flex items-center gap-1.5 font-black"><UsersRound className="h-4 w-4 text-primary" />Match Desk team</p>
      <p className="mt-1 text-xs text-muted-foreground">Split recording so each person watches one thing: for example passes for {home} and passes for {away}, one person on attack, one on defence, one on the keepers. They open the link on their phone and see only their buttons. Everything goes into the same match record.</p>
      {isLoading ? <Loader2 className="mt-3 h-5 w-5 animate-spin text-primary" /> : data.length > 0 && (
        <div className="mt-3 divide-y divide-border/60">{data.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1"><b className="block truncate">{s.label}</b><span className="block truncate text-[11px] text-muted-foreground">{s.name || s.email} · {side(s.team_side)} · {s.groups.join(", ")}{s.linked ? ` · ${s.events} entries` : " · hasn't signed in yet"}</span></span>
            <button type="button" aria-label="Remove" onClick={() => remove(s)} className="grid h-9 w-9 place-items-center rounded-lg border border-border"><Trash2 className="h-4 w-4" /></button>
          </div>))}</div>
      )}
      <form onSubmit={add} className="mt-3 space-y-2 rounded-xl border border-border p-3">
        <div className="flex flex-wrap gap-1.5">{PRESETS(home, away).map((p) => <button key={p.label} type="button" onClick={() => setF((x) => ({ ...x, ...p }))} className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${f.label === p.label ? "border-primary bg-primary/15" : "border-border"}`}>{p.label}</button>)}</div>
        <div className="grid gap-2 sm:grid-cols-3">
          <input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Their email" className="min-h-10 rounded-lg border border-border bg-background px-3 text-sm sm:col-span-2" />
          <select value={f.team_side} onChange={(e) => setF({ ...f, team_side: e.target.value })} className="min-h-10 rounded-lg border border-border bg-background px-2 text-sm"><option value="both">Both teams</option><option value="home">{home}</option><option value="away">{away}</option></select>
        </div>
        <div className="flex flex-wrap gap-1.5">{GROUPS.map((g) => { const on = f.groups.includes(g); return <button key={g} type="button" onClick={() => setF((x) => ({ ...x, groups: on ? x.groups.filter((y) => y !== g) : [...x.groups, g] }))} className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{g}</button>; })}</div>
        <input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Name for this station (optional)" className="min-h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" />
        <div className="flex flex-wrap gap-2">
          <button disabled={busy || !f.groups.length} className="min-h-10 rounded-lg bg-primary px-4 text-sm font-black text-primary-foreground disabled:opacity-50">{busy ? "Adding…" : "Add person"}</button>
          <button type="button" onClick={() => { navigator.clipboard?.writeText(link); toast.success("Station link copied"); }} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-border px-3 text-sm font-bold"><Copy className="h-4 w-4" />Copy station link</button>
        </div>
      </form>
    </section>
  );
}
