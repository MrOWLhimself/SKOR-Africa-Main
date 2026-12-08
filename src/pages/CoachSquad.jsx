import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ClipboardList, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { AVAILABILITY, availabilityCounts, coachSquad, setPlayerAvailability } from "@/lib/coach";

const TONE = { available: "bg-primary text-primary-foreground", doubtful: "bg-amber-400 text-black", injured: "bg-red-400 text-black", unavailable: "bg-white/70 text-black" };

/** Coach squad: mark each player fit, doubtful, injured or away. Suspensions come from the discipline records. */
export default function CoachSquad() {
  const [params] = useSearchParams();
  const teamId = params.get("team");
  const matchId = params.get("match");
  const qc = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [saving, setSaving] = useState("");
  const { data, isLoading, error } = useQuery({ queryKey: ["coach-squad", teamId], queryFn: () => coachSquad(teamId), enabled: !!teamId, staleTime: 60_000 });

  const change = async (player, status) => {
    if (player.status === status) return;
    setSaving(player.id);
    const key = ["coach-squad", teamId];
    const before = qc.getQueryData(key);
    qc.setQueryData(key, (d) => d && { ...d, players: d.players.map((p) => (p.id === player.id ? { ...p, status, updated_at: new Date().toISOString() } : p)) });
    try { await setPlayerAvailability(teamId, player.id, status); }
    catch (e) { qc.setQueryData(key, before); toast.error(e.message || "Not saved. Check your connection."); }
    finally { setSaving(""); }
  };

  if (!teamId) return <Shell><p className="text-sm text-muted-foreground">Open this page from your coach home.</p></Shell>;
  if (isLoading) return <Shell><Loader2 className="h-6 w-6 animate-spin text-primary" /></Shell>;
  if (error) return <Shell><p className="text-sm text-red-400">{error.message}</p></Shell>;
  const players = data?.players || [];
  const c = availabilityCounts(players);
  const shown = filter === "all" ? players : players.filter((p) => p.suspended || p.status !== "available");

  return (
    <Shell>
      <Link to="/coach" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground"><ChevronLeft className="h-4 w-4" />Coach home</Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[11px] font-black uppercase tracking-[.18em] text-primary">Squad</p><h1 className="font-heading text-4xl leading-none">{data?.team?.name}</h1></div>
        {matchId && <Link to={`/squad?match=${encodeURIComponent(matchId)}&team=${encodeURIComponent(teamId)}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground"><ClipboardList className="h-4 w-4" />Pick the lineup</Link>}
      </header>

      <div className="grid grid-cols-4 gap-2">
        {[["Fit", c.available, "text-primary"], ["Doubtful", c.doubtful, "text-amber-300"], ["Injured / away", c.out, "text-red-300"], ["Suspended", c.suspended, "text-muted-foreground"]].map(([l, n, cls]) => (
          <div key={l} className="rounded-2xl border border-border bg-card p-3 text-center"><b className={`block font-heading text-3xl leading-none ${cls}`}>{n}</b><span className="mt-1 block text-[11px] font-bold text-muted-foreground">{l}</span></div>
        ))}
      </div>

      <div className="flex gap-2">{[["all", `Everyone (${players.length})`], ["out", "Not fully fit"]].map(([k, l]) => <button key={k} type="button" onClick={() => setFilter(k)} className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${filter === k ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>

      <section className="divide-y divide-border/60 rounded-2xl border border-border bg-card px-3">
        {!shown.length && <p className="py-6 text-center text-sm text-muted-foreground">{players.length ? "Everyone is fit." : "No players registered for this team yet."}</p>}
        {shown.map((p) => (
          <div key={p.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 py-3 ${p.suspended ? "opacity-70" : ""}`}>
            <span className="w-8 shrink-0 text-center font-heading text-2xl text-muted-foreground">{p.number || "–"}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{p.name}</span><span className="block truncate text-xs text-muted-foreground">{[p.position, p.goals ? `${p.goals} goal${p.goals === 1 ? "" : "s"}` : null, p.motm ? `${p.motm} Man of the Match` : null].filter(Boolean).join(" · ") || " "}</span></span>
            {p.suspended
              ? <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-black text-red-300"><ShieldAlert className="h-3.5 w-3.5" />Suspended</span>
              : <span role="radiogroup" aria-label={`${p.name} availability`} className="flex overflow-hidden rounded-xl border border-border">
                  {AVAILABILITY.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={p.status === k} disabled={saving === p.id} onClick={() => change(p, k)} className={`min-h-9 px-2.5 text-[11px] font-black sm:px-3 ${p.status === k ? TONE[k] : "text-muted-foreground hover:text-foreground"}`}>{l}</button>)}
                </span>}
          </div>
        ))}
      </section>
      <p className="text-xs text-muted-foreground">Only your team's coaches and club staff see this list. Suspensions come from the competition's discipline records.</p>
    </Shell>
  );
}

function Shell({ children }) { return <main className="mx-auto max-w-3xl space-y-4 px-4 py-6 pb-28">{children}</main>; }
