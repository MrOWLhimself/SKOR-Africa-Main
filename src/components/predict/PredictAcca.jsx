import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Layers, Loader2, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import { accaPoints, myAccas, saveAcca } from "@/lib/engagement";
import { canPredictMatch } from "@/lib/predictionEligibility";

const PICKS = [["home", "1"], ["draw", "X"], ["away", "2"]];
const TONE = { won: "text-[#BFFE00]", lost: "text-red-300", void: "text-white/45", pending: "text-white/60" };

/** Accumulator: 2-6 open fixtures, pick 1/X/2 each. All right pays big; one miss pays nothing (no points lost). */
export default function PredictAcca({ matches = [], userId }) {
  const qc = useQueryClient();
  const open = useMemo(() => matches.filter((m) => canPredictMatch(m) && !m.waug_event_id).slice(0, 40), [matches]);
  const [slip, setSlip] = useState({});
  const [busy, setBusy] = useState(false);
  const { data: accas = [] } = useQuery({ queryKey: ["my-accas", userId], queryFn: myAccas, enabled: !!userId });
  const legs = Object.keys(slip).length;
  const toggle = (id, pick) => setSlip((s) => { const n = { ...s }; if (n[id] === pick) delete n[id]; else if (n[id] || Object.keys(n).length < 6) n[id] = pick; else toast.message("An accumulator has up to 6 matches"); return n; });
  const place = async () => {
    setBusy(true);
    try { await saveAcca(Object.entries(slip).map(([match_id, pick]) => ({ match_id, pick }))); toast.success(`Accumulator placed: ${legs} legs, ${accaPoints(legs)} points if all land`); setSlip({}); qc.invalidateQueries({ queryKey: ["my-accas", userId] }); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  if (!userId) return <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-8 text-center"><p className="mb-3 text-sm text-white/60">Sign in to build an accumulator.</p><Link to="/login?redirect=%2Fpredict%3Ftab%3Dacca" className="inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-6 text-sm font-black text-black">Sign in</Link></div>;
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/10 bg-[#0D1310] p-4 text-sm text-white/70">
        <p className="flex items-center gap-2 font-black text-white"><Layers className="h-4 w-4 text-[#BFFE00]" />Accumulator</p>
        <p className="mt-1">Pick the result (1 home · X draw · 2 away) in 2 to 6 matches. All right: <b className="text-white">2 legs 9 · 3 legs 18 · 4 legs 30 · 5 legs 45 · 6 legs 63 points</b>. One miss scores 0, but you never lose points. Postponed matches drop out.</p>
      </div>
      {open.length < 2 ? <p className="py-8 text-center text-sm text-white/55">Not enough open fixtures for an accumulator right now.</p> : (
        <ul className="space-y-2">
          {open.map((m) => (
            <li key={m.id} className={`flex items-center gap-3 rounded-2xl border p-3 ${slip[m.id] ? "border-[#BFFE00]/50 bg-[#BFFE00]/[.05]" : "border-white/10 bg-[#0D1310]"}`}>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{m.home_team_name} v {m.away_team_name}</p><p className="text-[11px] text-white/45">{m.match_date} {m.match_time}</p></div>
              <div className="flex shrink-0 gap-1">{PICKS.map(([k, l]) => <button key={k} type="button" aria-pressed={slip[m.id] === k} aria-label={`${k} for ${m.home_team_name} v ${m.away_team_name}`} onClick={() => toggle(m.id, k)} className={`grid h-10 w-10 place-items-center rounded-xl text-sm font-black ${slip[m.id] === k ? "bg-[#BFFE00] text-black" : "border border-white/15 text-white/70"}`}>{l}</button>)}</div>
            </li>
          ))}
        </ul>
      )}
      {legs > 0 && (
        <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-3 rounded-2xl border border-[#BFFE00]/40 bg-[#0D1310]/95 p-3 backdrop-blur md:bottom-3">
          <button type="button" aria-label="Clear slip" onClick={() => setSlip({})} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/15"><X className="h-4 w-4" /></button>
          <p className="min-w-0 flex-1 text-sm"><b>{legs} leg{legs === 1 ? "" : "s"}</b>{legs >= 2 ? <> · win <b className="text-[#BFFE00]">+{accaPoints(legs)} pts</b></> : " · add at least one more"}</p>
          <button type="button" disabled={busy || legs < 2} onClick={place} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black disabled:opacity-40">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Place acca</button>
        </div>
      )}
      {accas.length > 0 && (
        <section>
          <p className="mb-2 text-xs font-black uppercase tracking-widest text-white/50">My accumulators</p>
          <ul className="space-y-2">{accas.map((a) => (
            <li key={a.id} className="rounded-2xl border border-white/10 bg-[#0D1310] p-3">
              <div className="flex items-center justify-between"><p className="text-sm font-black">{a.legs}-leg acca</p><p className={`text-xs font-black ${TONE[a.status]}`}>{a.status === "won" ? `Won +${a.points}` : a.status === "lost" ? "Lost" : a.status === "void" ? "Void" : `Pending · win ${a.potential}`}</p></div>
              <ul className="mt-2 space-y-1 text-xs text-white/70">{(a.legs_detail || []).map((l) => (
                <li key={l.match_id} className="flex items-center gap-2">{l.result ? (l.result === l.pick ? <CheckCircle2 className="h-3.5 w-3.5 text-[#BFFE00]" /> : <XCircle className="h-3.5 w-3.5 text-red-300" />) : <span className="h-3.5 w-3.5 rounded-full border border-white/30" />}<span className="truncate">{l.home} v {l.away}</span><span className="ml-auto shrink-0 font-bold">{l.pick === "home" ? "1" : l.pick === "draw" ? "X" : "2"}{l.score ? ` · ${l.score}` : ""}</span></li>))}</ul>
            </li>))}</ul>
        </section>
      )}
    </div>
  );
}
