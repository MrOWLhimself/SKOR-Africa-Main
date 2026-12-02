import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Flag, Loader2, RotateCcw, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import PremiumScoreboard, { ScoreboardShareButton, modelFromBasketball } from "@/components/matchday/PremiumScoreboard";

const sel = "h-10 w-full rounded-xl border border-border bg-background px-2 text-sm";
const qLabelFor = (x3) => (q) => (x3 ? (q === 1 ? "Game" : q === 2 ? "OT" : `OT${q - 1}`) : q <= 4 ? `Q${q}` : q === 5 ? "OT" : `OT${q - 4}`);

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

/**
 * Live basketball scoring, team first: tap +1 / +2 / +3 for a team as the basket is made (player optional).
 * Score by quarter, match score and the table are kept by the database (skor_bb_* functions).
 */
export default function BasketballLiveScorer({ match }) {
  const qc = useQueryClient();
  const key = ["bb-live", match.id];
  const { data: st } = useQuery({ queryKey: key, queryFn: () => call("skor_bb_state", { p_match_id: match.id }), staleTime: 0 });
  const { data: roster = { home: [], away: [] } } = useQuery({
    queryKey: ["bb-roster", match.id], staleTime: 300000,
    queryFn: async () => {
      const ids = [match.home_team_id, match.away_team_id].filter(Boolean);
      const { data } = ids.length ? await supabase.from("tournament_players").select("id,display_name,jersey_number,team_id,status").in("team_id", ids).order("jersey_number", { ascending: true, nullsFirst: false }) : { data: [] };
      const ok = (data || []).filter((p) => !["withdrawn", "rejected", "released"].includes(String(p.status || "").toLowerCase()));
      return { home: ok.filter((p) => p.team_id === match.home_team_id), away: ok.filter((p) => p.team_id === match.away_team_id) };
    },
  });
  const [player, setPlayer] = useState({ home: "", away: "" });
  const [busy, setBusy] = useState(false);
  const done = String(st?.status || match.status || "").toLowerCase() === "completed";
  const q = st?.quarter || 1;
  const x3 = /3x3/i.test(String(match.sport || ""));
  const NQ = x3 ? 1 : 4;
  const qLabel = qLabelFor(x3);

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      await fn();
      ["bb-live", "basketball-game", "match-period-scores", "basketball-game-events", "basketball-game-state", "match"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      if (okMsg) toast.success(okMsg);
    } catch (e) { toast.error(e.message || "Could not save"); } finally { setBusy(false); }
  };
  const score = (side, pts) => run(async () => {
    await call("skor_bb_score", { p_match_id: match.id, p_side: side, p_points: pts, p_player_id: player[side] || null });
    setPlayer({ home: "", away: "" });
  });
  const period = (action) => {
    if (action === "full_time" && !window.confirm(`Call full time: ${match.home_team_name} ${st?.home ?? 0} - ${st?.away ?? 0} ${match.away_team_name}?`)) return;
    run(() => call("skor_bb_period", { p_match_id: match.id, p_action: action }), action === "full_time" ? "Full time. Result saved." : null);
  };

  const sideCard = (side) => {
    const name = side === "home" ? match.home_team_name : match.away_team_name;
    return (
      <div key={side} className="min-w-0 rounded-2xl border border-border bg-card p-3">
        <p className="truncate font-heading text-lg">{name}</p>
        <select className={`${sel} mt-2`} value={player[side]} onChange={(e) => setPlayer((p) => ({ ...p, [side]: e.target.value }))} aria-label={`${name} scorer`} disabled={done}>
          <option value="">Scorer (optional)</option>
          {(roster[side] || []).map((p) => <option key={p.id} value={p.id}>{p.jersey_number != null ? `#${p.jersey_number} ` : ""}{p.display_name}</option>)}
        </select>
        <div className={`mt-2 grid gap-2 ${/3x3/i.test(String(match.sport || "")) ? "grid-cols-2" : "grid-cols-3"}`}>
          {(/3x3/i.test(String(match.sport || "")) ? [[1, "+1", "Inside arc / FT"], [2, "+2", "Beyond arc"]] : [[1, "+1", "Free throw"], [2, "+2", "2 points"], [3, "+3", "3 points"]]).map(([pts, big, small]) => (
            <button key={pts} type="button" disabled={busy || done} onClick={() => score(side, pts)} aria-label={`${name} ${small}`}
              className={`flex min-h-20 flex-col items-center justify-center rounded-2xl font-black shadow-lg transition active:scale-[.97] disabled:opacity-50 ${pts === 1 && !/3x3/i.test(String(match.sport || "")) ? "border border-white/15 bg-white/[.06] text-white" : side === "home" ? "bg-[linear-gradient(140deg,#D8FF4D,#9BD400)] text-black" : "bg-[linear-gradient(140deg,#7DD3FC,#0EA5E9)] text-black"}`}>
              <span className="font-heading text-2xl leading-none">{big}</span><span className="text-[10px] font-bold uppercase tracking-wide opacity-80">{small}</span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-3 rounded-3xl border border-primary/30 bg-card/60 p-4 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Live scoring</p>
          <h3 className="font-heading text-xl">{done ? "Full time" : `${qLabel(q)} in play`}</h3>
        </div>
        {busy && <Loader2 className="h-5 w-5 animate-spin text-primary" />}
      </div>
      <PremiumScoreboard match={match} model={modelFromBasketball(st, match)} />
      <div className="flex justify-end"><ScoreboardShareButton match={match} model={modelFromBasketball(st, match)} /></div>
      <div className="grid gap-3 sm:grid-cols-2">{sideCard("home")}{sideCard("away")}</div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => run(() => call("skor_bb_undo", { p_match_id: match.id }))} disabled={busy || done || !(st?.recent || []).length} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-bold disabled:opacity-50"><Undo2 className="h-4 w-4" />Undo last basket</button>
        {!done && <button type="button" onClick={() => period("next")} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-bold"><ChevronRight className="h-4 w-4" />{q < NQ ? `End ${qLabel(q)}, start ${qLabel(q + 1)}` : "Start overtime"}</button>}
        {!done && q >= NQ && <button type="button" onClick={() => period("full_time")} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"><Flag className="h-4 w-4" />Full time</button>}
        {done && <button type="button" onClick={() => period("reopen")} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-bold"><RotateCcw className="h-4 w-4" />Reopen match</button>}
      </div>
      {(st?.recent || []).length > 0 && (
        <ol className="space-y-1.5 text-sm">
          {st.recent.slice(0, 8).map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 rounded-xl bg-secondary/50 px-3 py-2">
              <span className="min-w-0 truncate"><b>+{e.points}</b> {e.side === "home" ? match.home_team_name : match.away_team_name}{e.player ? <span className="text-muted-foreground"> · {e.player}</span> : null}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">{qLabel(e.quarter)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
