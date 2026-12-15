import MatchAwardPanel from "./MatchAwardPanel";
import MatchPlayerCountNotice from './MatchPlayerCountNotice';
import FootballRulesPanel from './FootballRulesPanel';
import MatchWalkoverPanel from './MatchWalkoverPanel';
import {isWalkover} from '@/lib/footballResults';
import React, { useRef, useState } from "react";
import { Play, Square, Clock, BarChart3, Unlock, Settings2, CalendarClock } from "lucide-react";
import ReturnToScheduleDialog from "./ReturnToScheduleDialog";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { configureCoreMatchTiming, changeCoreMatchPeriod, finishCoreMatch, reopenCoreMatch, returnMatchToSchedule, setCoreMatchResult, startCoreMatch } from "@/lib/coreMatchService";
import { supabase } from "@/lib/supabase";
import ComprehensiveMatchResultModal from "./ComprehensiveMatchResultModal";
import { skor } from "@/api/skorClient";
import PenaltyShootout from "@/components/knockout/PenaltyShootout";
import usePersistentMatchClock from "@/hooks/usePersistentMatchClock";
import FullTimeChecklist from "./FullTimeChecklist";

const PERIOD_LABELS = {
  FIRST_HALF: "1st Half",
  HALF_TIME: "Half Time",
  SECOND_HALF: "2nd Half",
  EXTRA_TIME_FIRST_HALF: "ET 1st Half",
  EXTRA_TIME_BREAK: "ET Break",
  EXTRA_TIME_SECOND_HALF: "ET 2nd Half",
  PENALTY_SHOOTOUT: "Penalties",
  FULL_TIME: "Full Time",
};

const normalizePeriod = (value) => {
  const raw = String(value || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (["1ST_HALF", "FIRST_HALF"].includes(raw)) return "FIRST_HALF";
  if (["HALF_TIME", "HALFTIME"].includes(raw)) return "HALF_TIME";
  if (["2ND_HALF", "SECOND_HALF"].includes(raw)) return "SECOND_HALF";
  if (["EXTRA_TIME", "EXTRA_TIME_FIRST_HALF"].includes(raw)) return "EXTRA_TIME_FIRST_HALF";
  if (raw === "EXTRA_TIME_BREAK") return "EXTRA_TIME_BREAK";
  if (raw === "EXTRA_TIME_SECOND_HALF") return "EXTRA_TIME_SECOND_HALF";
  if (["PENALTIES", "PENALTY_SHOOTOUT"].includes(raw)) return "PENALTY_SHOOTOUT";
  if (["FULL_TIME", "FULLTIME"].includes(raw)) return "FULL_TIME";
  return raw || "PRE_MATCH";
};

const NEXT_PERIOD = {
  FIRST_HALF: { period: "HALF_TIME", label: "Half Time", minute: 45 },
  HALF_TIME: { period: "SECOND_HALF", label: "Start 2nd Half", minute: 45 },
  EXTRA_TIME_FIRST_HALF: { period: "EXTRA_TIME_BREAK", label: "ET Half Time", minute: 105 },
  EXTRA_TIME_BREAK: { period: "EXTRA_TIME_SECOND_HALF", label: "Start ET 2nd Half", minute: 105 },
};

export default function MatchControlBar({ match, onStatusChange, tournamentId }) {
  const [busy, setBusy] = useState(false);
  const [showClockEdit, setShowClockEdit] = useState(false);
  const [showResultModal, setShowResultModal] = useState(false);
  const [showPenalties, setShowPenalties] = useState(false);
  const actionLockRef = useRef(false);
  const qc = useQueryClient();
  const clock = usePersistentMatchClock(match);
  const { data: sportEngine } = useQuery({
    queryKey: ['match-approved-rules', tournamentId],
    enabled: !!tournamentId,
    staleTime: 60000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('resolve_sport_engine', { p_context_type: 'tournament', p_context_id: tournamentId });
      if (error) throw error;
      return data;
    },
  });
  const halfMinutes = Number(match.period_duration_minutes || sportEngine?.rule_profile?.rules?.period_duration_minutes || 45);
  const extraMinutes = Number(sportEngine?.rule_profile?.rules?.extra_time_period_minutes || 15);
  const [duration, setDuration] = useState(null);
  const extraTimeAllowed = sportEngine?.rule_profile?.rules?.extra_time_enabled !== false && (!match.waug_event_id || !!sportEngine?.binding_id);

  const isScheduled = ["pending", "scheduled", "upcoming"].includes(String(match.status || "").toLowerCase());
  const isLive = ["live", "half time", "halftime"].includes(String(match.status || "").toLowerCase());
  const isCompleted = ["completed", "finished", "ended", "full time", "full-time", "ft", "closed"].includes(String(match.status || "").toLowerCase());
  const period = normalizePeriod(match.match_period);
  const baseNext = NEXT_PERIOD[period];
  const next = baseNext ? {...baseNext,minute:period.startsWith("EXTRA_TIME")?halfMinutes*2+extraMinutes:halfMinutes} : null;
  const stageText = `${match?.stage || ""} ${match?.round_name || ""}`.toLowerCase();
  const isKnockout = /knock|round of|quarter|semi|final/.test(stageText);
  const scoresLevel = Number(match.home_score || 0) === Number(match.away_score || 0);
  const penaltiesLevel = Number(match.home_penalty_score ?? match.home_score_pens ?? 0) === Number(match.away_penalty_score ?? match.away_score_pens ?? 0);
  const currentScore = `${match.home_score ?? 0}–${match.away_score ?? 0}`;

  const refresh = async () => Promise.all([
    qc.invalidateQueries({ queryKey: ["match", match.id] }),
    qc.invalidateQueries({ queryKey: ["events", match.id] }),
    qc.invalidateQueries({ queryKey: ["tournament-matches-public", tournamentId] }),
    qc.invalidateQueries({ queryKey: ["tournament-standings-public", tournamentId] }),
    qc.invalidateQueries({ queryKey: ["tournament-canonical-public", tournamentId] }),
    qc.invalidateQueries({ queryKey: ["tournament-players", tournamentId] }),
    qc.invalidateQueries({ queryKey: ["tp", tournamentId] }),
  ]);

  const run = async (action) => {
    if (busy || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    try { await action(); }
    catch (error) { toast.error(error?.message || "Match action failed."); }
    finally { actionLockRef.current = false; setBusy(false); }
  };

  const kickoff = () => run(async () => {
    if(duration!==null && !match.actual_kickoff_at) await configureCoreMatchTiming(match.id,duration);
    await startCoreMatch(match.id);
    await refresh();
    onStatusChange?.("Live");
    toast.success("Match is live.");
  });

  const changePeriod = (toPeriod, minute) => run(async () => {
    await changeCoreMatchPeriod(match.id, toPeriod, minute, 0);
    await refresh();
    toast.success(PERIOD_LABELS[toPeriod] || toPeriod.replaceAll("_", " "));
  });

  const [showChecklist, setShowChecklist] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const fullTime = () => run(async () => {
    setShowChecklist(false);
    const result = await finishCoreMatch(match.id);
    await refresh();
    onStatusChange?.("Completed", result);
    const syncIssues = [(result?.standings?.ok === false || result?.standings?.success === false) && `standings: ${result.standings.reason || 'recalculation failed'}`,
      (result?.ratings?.ok === false || result?.ratings?.success === false) && `ratings: ${result.ratings.reason || 'recalculation failed'}`].filter(Boolean);
    if (syncIssues.length) toast.warning(`Result published. Check ${syncIssues.join('; ')}.`);
    else toast.success(result?.games_result_status ? `Full Time ${currentScore}. Result submitted for verification.` : `Full Time ${currentScore}. Result published.`);
  });

  const returnToSchedule = (reason) => run(async () => {
    const result = await returnMatchToSchedule(match.id, reason);
    setShowReturn(false);
    await refresh();
    onStatusChange?.("Scheduled");
    toast.success(`Match returned to the schedule.${result?.events_removed ? ` ${result.events_removed} event${result.events_removed === 1 ? "" : "s"} removed and kept in the audit log.` : ""}`);
  });

  const reopen = () => run(async () => {
    await reopenCoreMatch(match.id);
    await refresh();
    onStatusChange?.("Live");
    toast.success("Match reopened for correction. Full Time will republish the corrected result.");
  });

  const startExtraTime = () => changePeriod("EXTRA_TIME_FIRST_HALF", halfMinutes*2);
  const startPenalties = () => run(async () => {
    await changeCoreMatchPeriod(match.id, "PENALTY_SHOOTOUT", period === "SECOND_HALF" ? halfMinutes*2 : halfMinutes*2+extraMinutes*2, 0);
    await refresh();
    setShowPenalties(true);
    toast.success("Penalty shootout ready. Record each kick, then confirm the winner.");
  });
  const confirmPenalties = (result) => run(async () => {
    await setCoreMatchResult(match.id, Number(match.home_score || 0), Number(match.away_score || 0), "Completed", {
      homePenaltyScore: result.homeScore, awayPenaltyScore: result.awayScore, penaltyKicks: result,
    });
    // Kick-by-kick list for the public match page (needs the shootout_kicks SQL; the totals above are what count).
    try { await skor.supabase.rpc("skor_save_shootout_kicks", { p_match: String(match.id), p_home: result.homeKicks || [], p_away: result.awayKicks || [] }); } catch { /* optional */ }
    setShowPenalties(false);
    await refresh();
    onStatusChange?.("Completed");
    toast.success(`Shootout published ${result.homeScore}–${result.awayScore}.`);
  });
  const canFinish = ["SECOND_HALF", "EXTRA_TIME_SECOND_HALF", "PENALTY_SHOOTOUT"].includes(period)
    && !(isKnockout && scoresLevel && period === "SECOND_HALF")
    && !(isKnockout && scoresLevel && period === "EXTRA_TIME_SECOND_HALF")
    && !(period === "PENALTY_SHOOTOUT" && penaltiesLevel);

  if(isWalkover(match))return <MatchWalkoverPanel key={match.id} match={match} onSaved={refresh}/>;

  return (
    <>
    <MatchWalkoverPanel key={match.id} match={match} onSaved={refresh}/>
    <MatchAwardPanel key={"award-"+match.id} match={match} onSaved={refresh}/>
    <FootballRulesPanel match={match}/>
    <MatchPlayerCountNotice match={match}/>
    <div className="mx-4 my-3 rounded-2xl overflow-hidden" style={{ background: "#161B22", border: "1px solid rgba(191,254,0,0.15)" }}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-5"><div><p className="text-xs uppercase tracking-widest text-white/60">{PERIOD_LABELS[period] || "Before kickoff"} · {halfMinutes} minutes per half</p><p className="mt-1 font-mono text-5xl font-black tabular-nums text-[#BFFE00] sm:text-6xl">{clock.minute}:{String(clock.second).padStart(2,"0")}</p><p className="mt-2 text-xs text-white/60">{clock.running?"Clock running":"Clock stopped"}</p></div>{isScheduled&&<label className="text-sm font-bold text-white">Minutes per half<input type="number" min="1" max="90" value={duration??halfMinutes} onChange={e=>setDuration(e.target.value)} className="mt-2 block min-h-11 w-28 rounded-xl border border-white/20 bg-[#090C10] p-3 text-white"/><span className="mt-2 block text-xs font-normal text-white/60">Set before kickoff. Two halves.</span></label>}</div>
      <div className="p-3 flex items-center gap-2 flex-wrap">
        <p className="text-xs font-bold uppercase tracking-widest mr-auto" style={{ color: "rgba(255,255,255,0.4)" }}>Match Controls</p>

        {isScheduled && (
          <>
            <button onClick={kickoff} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(229,57,53,0.15)", color: "#E53935", border: "1px solid rgba(229,57,53,0.3)" }}>
              <Play className="w-4 h-4" /> Kick Off
            </button>
            <button onClick={() => setShowResultModal(true)} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <Settings2 className="w-4 h-4" /> Set Result
            </button>
          </>
        )}

        {isLive && (
          <>
            <button onClick={() => setShowClockEdit(v => !v)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs uppercase tracking-wider" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <Clock className="w-3.5 h-3.5" /> {PERIOD_LABELS[period] || period} · {clock.minute}:{String(clock.second).padStart(2, "0")}
            </button>

            {next ? (
              <button onClick={() => changePeriod(next.period, next.minute)} disabled={busy} className="px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(191,254,0,0.08)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.2)" }}>
                {next.label}
              </button>
            ) : isKnockout && scoresLevel && period === "SECOND_HALF" ? (
              <>
                {extraTimeAllowed && <button onClick={startExtraTime} disabled={busy} className="px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(191,254,0,0.08)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.2)" }}>Extra Time</button>}
                <button onClick={startPenalties} disabled={busy} className="px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.1)" }}>Penalties</button>
              </>
            ) : isKnockout && scoresLevel && period === "EXTRA_TIME_SECOND_HALF" ? (
              <button onClick={startPenalties} disabled={busy} className="px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(191,254,0,0.08)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.2)" }}>Penalties</button>
            ) : period === "PENALTY_SHOOTOUT" ? (
              <button onClick={() => setShowPenalties(true)} disabled={busy} className="px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "#BFFE00", color: "#0D1117" }}>Enter Shootout</button>
            ) : (
              <button onClick={() => setShowChecklist(true)} disabled={busy || !canFinish} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-40" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.1)" }}>
                <Square className="w-4 h-4" /> {busy ? "Working..." : "Full Time"}
              </button>
            )}
            <button onClick={() => setShowResultModal(true)} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <Settings2 className="w-4 h-4" /> Set Result
            </button>
            <button onClick={() => setShowReturn(true)} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(252,211,77,0.08)", color: "#FCD34D", border: "1px solid rgba(252,211,77,0.25)" }}>
              <CalendarClock className="w-4 h-4" /> Return to schedule
            </button>
          </>
        )}

        {isCompleted && (
          <>
            <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "#BFFE00" }}>Full Time · Published</span>
            <button onClick={reopen} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(191,254,0,0.08)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.2)" }}>
              <Unlock className="w-4 h-4" /> Reopen
            </button>
            <button onClick={() => setShowReturn(true)} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(252,211,77,0.08)", color: "#FCD34D", border: "1px solid rgba(252,211,77,0.25)" }}>
              <CalendarClock className="w-4 h-4" /> Return to schedule
            </button>
            <button onClick={() => setShowResultModal(true)} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-50" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <Settings2 className="w-4 h-4" /> Set Result
            </button>
            <button onClick={() => window.location.assign(`/matches/${match.id}/statistics`)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm uppercase tracking-wider" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <BarChart3 className="w-4 h-4" /> Match Stats
            </button>
          </>
        )}
      </div>

      {isLive && showClockEdit && (
        <div className="px-4 py-3 text-xs" style={{ borderTop: "1px solid rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.45)" }}>
          The normal Match Centre follows the match period in sequence. Referee assignment and lineup submission are optional and never block these controls.
        </div>
      )}
    </div>
    {showReturn && <ReturnToScheduleDialog match={match} busy={busy} onConfirm={returnToSchedule} onClose={() => setShowReturn(false)} />}
    {showChecklist && <FullTimeChecklist match={match} halfMinutes={halfMinutes} busy={busy} onConfirm={fullTime} onClose={() => setShowChecklist(false)} />}
    <ComprehensiveMatchResultModal open={showResultModal} onOpenChange={setShowResultModal} match={match} tournamentId={tournamentId} />
    {showPenalties && <PenaltyShootout matchId={match.id} tournamentId={match.tournament_id} homeTeam={{ id: match.home_team_id, name: match.home_team_name }} awayTeam={{ id: match.away_team_id, name: match.away_team_name }} onConfirm={confirmPenalties} onClose={() => setShowPenalties(false)} />}
    </>
  );
}
