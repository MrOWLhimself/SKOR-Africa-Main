import React, { useMemo, useState } from "react";
import TeamCrest from "@/components/team/TeamCrest";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarClock, CheckCircle, Clock, Crown, Flame, Info, Layers, Share2, Swords, Target, Trophy, Users, Zap } from "lucide-react";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { waugService } from "@/services/waugService";
import { canPredictMatch } from "@/lib/predictionEligibility";
import { predictionStatus } from "@/lib/predictionRules";
import PredictionShareStudio from "@/components/fan/PredictionShareStudio";
import PredictSlip from "@/components/predict/PredictSlip";
import PredictLeaderboard from "@/components/predict/PredictLeaderboard";
import PredictLeagues from "@/components/predict/PredictLeagues";
import PredictAcca from "@/components/predict/PredictAcca";
import PredictH2H from "@/components/predict/PredictH2H";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";

const safe = async (p, fb = []) => { try { return await p; } catch { return fb; } };
const TONE = { win: "text-[#BFFE00]", loss: "text-red-300", void: "text-white/45", pending: "text-white/55" };

function HowItWorks() {
  return (
    <details className="mb-6 rounded-2xl border border-white/10 bg-[#0D1310] p-4 text-sm text-white/70">
      <summary className="flex cursor-pointer items-center gap-2 font-black text-white"><Info className="h-4 w-4 text-[#BFFE00]" />How points work</summary>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        <li><b className="text-white">3</b> for the correct result, <b className="text-white">+4</b> for the exact score</li>
        <li><b className="text-white">2× High</b> doubles result points, or −2 if the result is wrong</li>
        <li><b className="text-white">3× Max</b> triples result points, or −5 if the result is wrong</li>
        <li>Side picks: both teams score +1, over/under +1, first scorer +3, player of the match +2</li>
        <li>Picks close at kickoff and can be edited until then</li>
        <li>Points come from the official result. Corrections rescore automatically. Points only, no money.</li>
      </ul>
    </details>
  );
}

export default function PredictionCenter() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const gamesScope = params.get("games") === "waug-2026";
  const selectedMatchId = params.get("match");
  const referralToken = params.get("ref");
  const inviteCode = params.get("league");
  const tab = params.get("tab") || (inviteCode ? "leagues" : params.get("h2h") ? "h2h" : "fixtures");
  const setTab = (t) => { const next = new URLSearchParams(params); next.set("tab", t); setParams(next, { replace: true }); };
  const [shareState, setShareState] = useState(null);

  const { data: matches = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["predict-matches-v4", gamesScope, selectedMatchId], refetchInterval: 60000, refetchIntervalInBackground: false,
    queryFn: async () => {
      let tournamentIds = null;
      if (gamesScope) { const games = await waugService.public("sports"); tournamentIds = (games.rows || []).filter((s) => String(s.engine_type || "").toLowerCase() === "football" && s.tournament_id).map((s) => String(s.tournament_id)); if (!tournamentIds.length) return []; }
      const scoped = (q) => (tournamentIds ? q.in("tournament_id", tournamentIds) : q);
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const [future, off, selected] = await Promise.all([
        scoped(skor.supabase.from("matches").select("*")).in("status", ["Scheduled", "scheduled", "Upcoming", "upcoming"]).gte("match_date", today).order("match_date", { ascending: true }).order("match_time", { ascending: true }).limit(120),
        safe(skor.supabase.from("tournaments").select("id").eq("predictions_enabled", false).then((r) => (r.error ? [] : (r.data || []).map((t) => t.id)))),
        selectedMatchId ? scoped(skor.supabase.from("matches").select("*")).eq("id", selectedMatchId).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      if (future.error) throw future.error;
      const disabled = new Set(off);
      const rows = [...(selected.data ? [selected.data] : []), ...(future.data || [])].filter((m) => !disabled.has(m.tournament_id));
      return [...new Map(rows.map((m) => [m.id, m])).values()];
    },
  });
  const { data: myPredictions = [] } = useQuery({ queryKey: ["my-predictions", user?.id], queryFn: () => safe(skor.entities.FanPrediction.filter({ user_id: user.id }, "-created_date", 100)), enabled: !!user });
  const picks = useMemo(() => myPredictions.filter((p) => !p.pick_format), [myPredictions]);
  const pickMatchIds = useMemo(() => picks.map((p) => p.match_id).filter(Boolean), [picks]);
  const { data: pickMatches = [] } = useQuery({ queryKey: ["my-prediction-matches", pickMatchIds.join(",")], queryFn: () => safe(skor.supabase.from("matches").select("id,home_team_name,away_team_name,match_date,match_time,status,home_score,away_score,tournament_id,round_name,home_team_id,away_team_id,waug_event_id").in("id", pickMatchIds).then((r) => r.data || [])), enabled: pickMatchIds.length > 0 });
  const { data: fanRows = [] } = useQuery({ queryKey: ["prediction-fan-profile", user?.id], queryFn: () => safe(skor.entities.FanProfile.filter({ user_id: user.id })), enabled: !!user });
  const fan = fanRows[0];

  const open = useMemo(() => matches.filter((m) => (!m.sport || m.sport.toLowerCase() === "football") && (canPredictMatch(m) || m.id === selectedMatchId))
    .sort((a, b) => (a.id === selectedMatchId ? -1 : b.id === selectedMatchId ? 1 : `${a.match_date}${a.match_time}`.localeCompare(`${b.match_date}${b.match_time}`))), [matches, selectedMatchId]);
  const scoped = gamesScope ? picks.filter((p) => pickMatches.some((m) => m.id === p.match_id && m.waug_event_id)) : picks;
  const settled = scoped.filter((p) => p.is_settled && p.actual_outcome !== "void");
  const correct = settled.filter((p) => p.actual_outcome === p.predicted_outcome).length;
  const points = settled.reduce((s, p) => s + Number(p.points_awarded || 0), 0);
  const matchFor = (id) => pickMatches.find((m) => m.id === id) || matches.find((m) => m.id === id);

  const TABS = [["fixtures", `Fixtures (${open.length})`, CalendarClock], ["mine", `My picks (${scoped.length})`, Trophy], ["acca", "Acca", Layers], ["h2h", "H2H", Swords], ["leaderboard", "Leaderboard", Crown], ["leagues", "Leagues", Users]];
  return (
    <div className="min-h-screen bg-[#070B08] text-white">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {gamesScope && <Link to="/waug2026" className="mb-4 inline-flex min-h-11 items-center text-sm text-[#BFFE00]">Back to WAUG 2026</Link>}
        {referralToken && <div className="mb-5 flex items-center gap-3 rounded-2xl border border-[#BFFE00]/25 bg-[#BFFE00]/10 p-4"><Swords className="h-5 w-5 shrink-0 text-[#BFFE00]" /><div><p className="font-semibold">A friend challenged you.</p><p className="text-xs text-white/60">Make your pick. If you complete it, they earn influence points.</p></div></div>}

        <section className="relative mb-6 overflow-hidden rounded-[2rem] border border-white/10 bg-[linear-gradient(135deg,#0B2C1D,#087A55)] p-6 sm:p-8">
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#BFFE00]/10 blur-3xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-5">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#BFFE00]/25 bg-[#BFFE00]/10 px-3 py-1.5 text-xs font-black text-[#D9FF74]"><Target className="h-4 w-4" />{gamesScope ? "WAUG 2026 predictions" : "SKOR Predict"}</div>
              <h1 className="mt-4 text-4xl font-black tracking-[-.04em] sm:text-6xl">Call the score.</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-white/65 sm:text-base">Pick scores, back yourself with a confidence stake, and beat your friends in a private league. Points only.</p>
            </div>
            <div className="flex gap-2"><button type="button" onClick={() => setTab("leaderboard")} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-bold"><Crown className="h-4 w-4" />Leaderboard</button><button type="button" onClick={() => setTab("leagues")} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black"><Users className="h-4 w-4" />Leagues</button></div>
          </div>
        </section>

        <div className="mb-6"><CommercialSponsorSlot placementKey="predict_inline" /></div>

        {user && (
          <div className="mb-6 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
            {[["Points", points, Zap], ["Picks", scoped.length, Target], ["Correct", `${settled.length ? Math.round((100 * correct) / settled.length) : 0}%`, CheckCircle], ["Share XP", fan?.share_points || 0, Share2], ["Influence", fan?.influence_score || 0, Flame]].map(([l, v, Icon], i) => (
              <div key={l} className={`rounded-2xl border border-white/10 bg-[#0D1310] p-3 text-center ${i > 2 ? "hidden sm:block" : ""}`}><Icon className="mx-auto mb-1 h-4 w-4 text-[#BFFE00]" /><p className="text-xl font-black tabular-nums sm:text-2xl">{v}</p><p className="text-[10px] text-white/50 sm:text-xs">{l}</p></div>
            ))}
          </div>
        )}

        <div className="mb-5">
          <div className="flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-[#0D1310] p-1.5">{TABS.map(([k, l, Icon]) => <button key={k} type="button" onClick={() => setTab(k)} className={`flex min-h-11 flex-1 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-black sm:text-sm ${tab === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}><Icon className="h-4 w-4" />{l}</button>)}</div>
        </div>

        {tab === "fixtures" && (
          <>
            {gamesScope ? <p className="mb-5 text-sm text-white/60">Football predictions close at kickoff. Exact score: 7 points. Correct outcome: 3 points. Picks are scored after the official result is published; corrections recalculate them. Score picks exclude penalty shootouts.</p> : <HowItWorks />}
            <div className="space-y-4">
              {isLoading && <p className="py-12 text-center text-white/50">Loading fixtures…</p>}
              {isError && <div role="alert" className="py-8 text-center"><p className="mb-3">Fixtures could not be loaded.</p><button type="button" onClick={() => refetch()} className="min-h-11 rounded-xl bg-[#BFFE00] px-5 font-black text-black">Retry</button></div>}
              {!isLoading && !isError && open.length === 0 && <div className="py-16 text-center text-white/50"><Clock className="mx-auto mb-3 h-10 w-10 opacity-30" /><p>No fixtures open for predictions right now.</p></div>}
              {open.map((m) => <PredictSlip key={m.id} match={m} userId={user?.id} referralToken={referralToken} highlight={m.id === selectedMatchId} onShare={(prediction, match) => setShareState({ prediction, match })} />)}
            </div>
          </>
        )}

        {tab === "mine" && (
          <div className="space-y-3">
            {!user ? <div className="py-16 text-center"><Link to="/login?redirect=%2Fpredict%3Ftab%3Dmine" className="inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-6 font-black text-black">Sign in</Link></div>
              : scoped.length === 0 ? <p className="py-12 text-center text-white/50">No predictions yet. Pick a fixture to start.</p>
              : scoped.map((p) => {
                const m = matchFor(p.match_id); const st = predictionStatus(p); const items = p.actual_payload?.items || [];
                return (
                  <article key={p.id} className="rounded-2xl border border-white/10 bg-[#0D1310] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex min-w-0 items-center gap-1.5 truncate text-sm font-bold">{m ? <><TeamCrest id={m.home_team_id} name={m.home_team_name} size={20} /><span className="truncate">{m.home_team_name}</span><span className="text-white/40">vs</span><TeamCrest id={m.away_team_id} name={m.away_team_name} size={20} /><span className="truncate">{m.away_team_name}</span></> : "Match prediction"}</p>
                        <p className="text-[11px] text-white/45">{[m?.round_name, m?.match_date].filter(Boolean).join(" · ")}</p>
                        <p className="mt-2 text-2xl font-black tabular-nums">{p.predicted_home_score}<span className="px-1.5 text-[#BFFE00]">:</span>{p.predicted_away_score}{p.is_settled && p.actual_payload?.home != null && <span className="ml-3 text-sm font-bold text-white/45">Final {p.actual_payload.home}–{p.actual_payload.away}</span>}</p>
                        <p className={`mt-1 text-xs font-bold ${TONE[st.tone]}`}>{st.label}</p>
                      </div>
                      {m && <button type="button" onClick={() => setShareState({ prediction: p, match: m })} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-bold"><Share2 className="h-4 w-4" />Share</button>}
                    </div>
                    {items.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{items.map((i) => <span key={i.key} className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${i.points < 0 ? "bg-red-500/15 text-red-300" : "bg-[#BFFE00]/10 text-[#BFFE00]"}`}>{i.label} {i.points > 0 ? "+" : ""}{i.points}</span>)}</div>}
                  </article>
                );
              })}
          </div>
        )}

        {tab === "leaderboard" && <PredictLeaderboard title={gamesScope ? "WAUG predictors" : "Top predictors"} />}
        {tab === "leagues" && <PredictLeagues userId={user?.id} inviteCode={inviteCode} />}
        {tab === "acca" && <PredictAcca matches={matches} userId={user?.id} />}
        {tab === "h2h" && <PredictH2H userId={user?.id} inviteCode={params.get("h2h")} />}

        {!gamesScope && <Link to="/predict/sports" className="mt-8 inline-flex min-h-11 items-center rounded-xl border border-white/15 px-5 text-sm font-bold">Other sports predictions</Link>}
        <PredictionShareStudio open={!!shareState} onOpenChange={(v) => !v && setShareState(null)} prediction={shareState?.prediction} match={shareState?.match} userName={user?.full_name || fan?.display_name || "SKOR Fan"} />
      </div>
    </div>
  );
}
