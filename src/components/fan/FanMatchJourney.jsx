import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { getMatchReactions, reactToMatch, REACTIONS } from "@/lib/fanLeague";
import PredictSlip from "@/components/predict/PredictSlip";

// The fan's match-day path on the match page: Predict → Live (react) → Vote MOTM → Share.
// Before kickoff it shows the prediction slip; during the match the pick status and live reactions.
const phaseOf = (m) => {
  const s = String(m.status || "").toLowerCase();
  if (["completed", "finished", "full-time", "ft"].includes(s)) return "ft";
  if (s === "live" || s.includes("half")) return "live";
  if (["postponed", "cancelled", "canceled", "abandoned"].includes(s)) return "off";
  return "pre";
};
const outcome = (h, a) => (h > a ? "H" : h < a ? "A" : "D");

export default function FanMatchJourney({ match }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const phase = phaseOf(match);
  const [burst, setBurst] = useState(null);
  const { data: picks = [] } = useQuery({
    queryKey: ["predictions", match.id, user?.id],
    queryFn: async () => { try { return await skor.entities.FanPrediction.filter({ match_id: match.id, user_id: user.id }); } catch { return []; } },
    enabled: !!user?.id,
    staleTime: 60000,
  });
  const pick = picks.find((p) => !p.pick_format) || null;
  const { data: rx } = useQuery({
    queryKey: ["match-reactions", match.id],
    queryFn: () => getMatchReactions(match.id),
    enabled: phase !== "pre" && phase !== "off",
    refetchInterval: phase === "live" ? 20000 : false,
    staleTime: 15000,
    retry: false,
  });
  const { data: voted } = useQuery({
    queryKey: ["fan-motm-voted", match.id, user?.id],
    queryFn: async () => { const { count } = await skor.supabase.from("fan_motm_votes").select("id", { count: "exact", head: true }).eq("match_id", match.id).eq("user_id", user.id); return (count || 0) > 0; },
    enabled: !!user?.id && phase === "ft",
    staleTime: 60000,
  });
  if (phase === "off") return null;

  const react = async (type, icon) => {
    if (!user?.id) { toast("Sign in to react and earn points", { action: { label: "Sign in", onClick: () => { window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`; } } }); return; }
    setBurst(icon); setTimeout(() => setBurst(null), 700);
    try { const next = await reactToMatch(match.id, type); qc.setQueryData(["match-reactions", match.id], next); }
    catch (e) { toast.error(e.message); }
  };

  const hs = Number(match.home_score ?? 0), as = Number(match.away_score ?? 0);
  const ph = pick ? Number(pick.predicted_home_score) : null, pa = pick ? Number(pick.predicted_away_score) : null;
  const pickState = !pick ? null : ph === hs && pa === as ? "exact" : outcome(ph, pa) === outcome(hs, as) ? "result" : "off";
  const steps = [
    ["Predict", !!pick || phase !== "pre"],
    ["Live", phase === "live" || phase === "ft"],
    ["Vote MOTM", !!voted],
    ["Share", false],
  ];
  const current = phase === "pre" ? 0 : phase === "live" ? 1 : voted ? 3 : 2;

  return (
    <section className="mt-4 overflow-hidden rounded-3xl border border-white/10 bg-[#0D1310]">
      <div className="flex gap-1 overflow-x-auto border-b border-white/[.06] p-2 [scrollbar-width:none]">
        {steps.map(([label, done], i) => (
          <span key={label} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-black ${i === current ? "bg-[#BFFE00] text-black" : done ? "bg-[#BFFE00]/12 text-[#BFFE00]" : "bg-white/[.05] text-white/45"}`}>
            {done && i !== current ? <Check className="h-3 w-3" /> : <span className="text-[10px] opacity-60">{i + 1}</span>}{label}
          </span>
        ))}
      </div>

      <div className="p-4">
        {phase === "pre" && (
          <>
            <p className="mb-2 text-sm font-black">{pick ? "Your prediction is in" : "Predict the score · +5 points, +15 if exact"}</p>
            <PredictSlip match={match} userId={user?.id} />
          </>
        )}

        {phase !== "pre" && pick && (
          <p className="mb-3 text-sm">
            Your pick <b>{ph}-{pa}</b>{" "}
            {phase === "live"
              ? pickState === "exact" ? <span className="font-black text-[#BFFE00]">is spot on right now (+15 if it stays)</span>
              : pickState === "result" ? <span className="font-black text-[#BFFE00]">is on track for the result (+10)</span>
              : <span className="text-white/55">needs a change in the score</span>
              : pickState === "exact" ? <span className="font-black text-[#BFFE00]">was exact! +15</span>
              : pickState === "result" ? <span className="font-black text-[#BFFE00]">got the result. +10</span>
              : <span className="text-white/55">didn't come in this time</span>}
          </p>
        )}

        {(phase === "live" || phase === "ft") && (
          <>
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">{phase === "live" ? "React live" : "Fan reactions"}</p>
              {rx?.fans > 0 && <p className="text-[11px] text-white/45">{Number(rx.fans).toLocaleString()} fan{rx.fans === 1 ? "" : "s"} reacting</p>}
            </div>
            <div className="relative mt-2 grid grid-cols-6 gap-1 rounded-2xl bg-white/[.04] p-1.5">
              {REACTIONS.map(([type, icon]) => (
                <button key={type} type="button" onClick={() => react(type, icon)} disabled={phase !== "live"} aria-label={`React ${type}`} className="flex min-h-14 flex-col items-center justify-center rounded-xl text-2xl transition active:scale-90 enabled:hover:bg-white/[.06] disabled:cursor-default">
                  <span>{icon}</span><span className="text-[10px] font-black text-white/50">{Number(rx?.counts?.[type] || 0).toLocaleString()}</span>
                </button>
              ))}
              {burst && <span className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 -translate-y-6 animate-bounce text-4xl">{burst}</span>}
            </div>
          </>
        )}

        {phase === "ft" && (
          <div className="mt-3 rounded-2xl border border-[#BFFE00]/25 bg-[#BFFE00]/[.05] p-3 text-sm">
            {voted ? "Thanks for voting for Fan Man of the Match (+5). Share the result below." : "Fan Man of the Match voting is open. Cast your vote below for +5 points."}
            {user?.id && <Link to="/fan" className="mt-1 block text-xs font-black text-[#BFFE00]">See your points and streak →</Link>}
          </div>
        )}
      </div>
    </section>
  );
}
