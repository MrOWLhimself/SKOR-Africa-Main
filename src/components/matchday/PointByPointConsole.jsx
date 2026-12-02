import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, PlayCircle, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { sportRules } from "@/lib/sportRules";
import { actionLabel, addPoint, getPointState, setupPoints, undoPoint } from "@/lib/pointScoring";
import { PointFeed, PointPlayerTable } from "@/components/matchday/PointScoreboard";
import PremiumScoreboard, { ScoreboardShareButton, modelFromPoints } from "@/components/matchday/PremiumScoreboard";
import { leadersOf } from "@/components/matchday/PointByPointLive";

const sel = "h-10 w-full rounded-xl border border-border bg-background px-2 text-sm";

function Setup({ match, sport, onDone }) {
  const rules = sportRules(sport);
  const [bestOf, setBestOf] = useState(rules?.bestOf || 3);
  const [first, setFirst] = useState("home");
  const [mtb, setMtb] = useState(false);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try { await setupPoints(match.id, bestOf, first, mtb); onDone(); } catch (e) { toast.error(e.message || "Could not start"); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl border border-primary/30 bg-card p-4">
      <p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Point by point</p>
      <h3 className="font-heading text-xl">Start scoring</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-bold">Best of<select className={sel} value={bestOf} onChange={(e) => setBestOf(Number(e.target.value))}>{[1, 3, 5, 7].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="text-xs font-bold">First to serve<select className={sel} value={first} onChange={(e) => setFirst(e.target.value)}><option value="home">{match.home_team_name}</option><option value="away">{match.away_team_name}</option></select></label>
      </div>
      {String(sport).toLowerCase() === "tennis" && <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={mtb} onChange={(e) => setMtb(e.target.checked)} />Deciding set is a match tiebreak (first to 10)</label>}
      <button type="button" onClick={start} disabled={busy} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}Start match</button>
    </div>
  );
}

function SidePad({ match, side, state, players, player, setPlayer, onTap, busy }) {
  const name = side === "home" ? match.home_team_name : match.away_team_name;
  const cat = state.catalog || { win: [], error: [] };
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate font-heading text-lg">{name}</p>
        {state.server === side && <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-black uppercase text-primary">Serving</span>}
      </div>
      <select className={`${sel} mt-2`} value={player} onChange={(e) => setPlayer(e.target.value)} aria-label={`${name} player`}>
        <option value="">Player (optional)</option>
        {players.map((p) => <option key={p.id} value={p.id}>{p.jersey_number != null ? `#${p.jersey_number} ` : ""}{p.display_name}</option>)}
      </select>
      <button type="button" disabled={busy || state.decided} onClick={() => onTap(side, "point")} aria-label={`Point ${name}`}
        className={`relative mt-2 flex min-h-28 w-full flex-col items-center justify-center overflow-hidden rounded-2xl font-black shadow-lg transition active:scale-[.98] disabled:opacity-50 ${side === "home" ? "bg-[linear-gradient(140deg,#D8FF4D,#9BD400)] text-black" : "bg-[linear-gradient(140deg,#7DD3FC,#0EA5E9)] text-black"}`}>
        <span className="font-heading text-5xl leading-none tabular-nums">{String(state.sport).toLowerCase() === "tennis" ? state.current?.points?.[side] ?? "0" : state.current?.[side] ?? 0}</span>
        <span className="mt-1 text-xs font-black uppercase tracking-[.2em] opacity-80">+1 point</span>
        {state.server === side && <span className="absolute left-3 top-3 rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-white">● Serve</span>}
      </button>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {cat.win.map((t) => <button key={t} type="button" disabled={busy || state.decided} onClick={() => onTap(side, t)} className="min-h-11 rounded-xl border border-primary/40 bg-primary/10 px-2 text-sm font-bold disabled:opacity-50">{actionLabel(t)}</button>)}
      </div>
      <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{name.split(" ")[0]} error (point to opponent)</p>
      <div className="mt-1 grid grid-cols-2 gap-1.5">
        {cat.error.map((t) => <button key={t} type="button" disabled={busy || state.decided} onClick={() => onTap(side, t)} className="min-h-11 rounded-xl border border-red-500/40 bg-red-500/5 px-2 text-sm font-semibold text-red-300 disabled:opacity-50">{actionLabel(t)}</button>)}
      </div>
    </div>
  );
}

/** Official point-by-point scoring for the organiser / match official. */
export default function PointByPointConsole({ match, sport }) {
  const qc = useQueryClient();
  const key = ["point-state", match.id];
  const { data: state, isLoading, refetch } = useQuery({ queryKey: key, queryFn: () => getPointState(match.id), staleTime: 0 });
  const { data: roster = { home: [], away: [] } } = useQuery({
    queryKey: ["point-roster", match.id], staleTime: 300000,
    queryFn: async () => {
      const ids = [match.home_team_id, match.away_team_id].filter(Boolean);
      if (!ids.length) return { home: [], away: [] };
      const { data } = await supabase.from("tournament_players").select("id,display_name,jersey_number,team_id,status").in("team_id", ids).order("jersey_number", { ascending: true, nullsFirst: false });
      const ok = (data || []).filter((p) => !["withdrawn", "rejected", "released"].includes(String(p.status || "").toLowerCase()));
      return { home: ok.filter((p) => p.team_id === match.home_team_id), away: ok.filter((p) => p.team_id === match.away_team_id) };
    },
  });
  const [players, setPlayers] = useState({ home: "", away: "" });
  const [busy, setBusy] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); ["match", "match-period-scores", "sport-match-public-details", "shared-sport-match"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); };

  const tap = async (side, type) => {
    setBusy(true);
    try {
      const st = await addPoint(match.id, side, type, players[side] || null);
      qc.setQueryData(key, (old) => ({ ...(old || {}), ...st }));
      setPlayers({ home: "", away: "" }); // pick the player again for the next rally
      refresh();
      if (st?.decided) toast.success("Match over. The result is saved.");
    } catch (e) { toast.error(e.message || "Could not record the point"); } finally { setBusy(false); }
  };
  const undo = async () => {
    setBusy(true);
    try { await undoPoint(match.id); refresh(); } catch (e) { toast.error(e.message || "Could not undo"); } finally { setBusy(false); }
  };

  if (isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-secondary" />;
  if (!state) return <Setup match={match} sport={sport} onDone={() => refetch()} />;
  return (
    <section className="space-y-3 text-foreground">
      <PremiumScoreboard match={match} model={modelFromPoints(state)} />
      <div className="flex justify-end"><ScoreboardShareButton match={match} model={modelFromPoints(state)} leaders={leadersOf(state, match)} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        {["home", "away"].map((side) => (
          <SidePad key={side} match={match} side={side} state={state} players={roster[side] || []} player={players[side]}
            setPlayer={(v) => setPlayers((p) => ({ ...p, [side]: v }))} onTap={tap} busy={busy} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={undo} disabled={busy || !state.points} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-4 text-sm font-bold disabled:opacity-50"><Undo2 className="h-4 w-4" />Undo last point</button>
        <span className="text-xs text-muted-foreground">{state.points} rallies recorded{busy && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" />}</span>
      </div>
      <PointFeed match={match} state={state} />
      <PointPlayerTable match={match} state={state} />
    </section>
  );
}
