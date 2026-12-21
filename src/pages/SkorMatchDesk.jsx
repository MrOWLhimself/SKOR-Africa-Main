import React, { useEffect, useMemo, useRef, useState } from "react";
import { getDeskAccess } from "@/lib/deskAccess";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import DeskLineupBar from "@/components/matchday/DeskLineupBar";
import { ArrowLeft, Award, BarChart3, Clock, FileDown, Flag, Loader2, Pause, Play, RotateCcw, Search, Square, Timer, Tv, Undo2, Zap, ScanLine } from "lucide-react";
import { toast } from "sonner";
import { OUTBOX_EVENT, outboxCount, readOutbox } from "@/lib/eventOutbox";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import usePersistentMatchClock from "@/hooks/usePersistentMatchClock";
import { changeCoreMatchPeriod, configureCoreMatchTiming, finishCoreMatch, startCoreMatch } from "@/lib/coreMatchService";
import CapturePopup from "@/components/matchdesk/CapturePopup";
import AssistStep from "@/components/matchdesk/AssistStep";
import LateLineupSheet from "@/components/matchdesk/LateLineupSheet";
import RollingSubsBoard from "@/components/matchdesk/RollingSubsBoard";
import SubsUsedBar from "@/components/matchdesk/SubsUsedBar";
import { playsWithoutKeeper, useFormatRules } from "@/lib/footballFormats";
const BroadcastPanel = React.lazy(() => import("@/components/matchdesk/BroadcastPanel"));
import BasketballStatDesk from "@/components/basketball/BasketballStatDesk";
import SetSportStatDesk from "@/components/setsport/SetSportStatDesk";
import { supportsPoints } from "@/lib/pointScoring";
import { useSquadReadiness } from "@/hooks/useSquadReadiness";
import { confirmMotm, getMotmRecommendation } from "@/lib/ratingService";
import { CARD_REASONS, EVENTS, GROUPS, ZONES, eventsFor, fmtClock, getPossession, halfLength, loadMatchStats, loadSquads, openPossessionTeam, possessionTotals, recordAssist, ASSIST_TYPES, takesAssist, setGoalAssist, recordCapture, setPossession, undoCapture, flushDeskOutbox } from "@/lib/matchDesk";

const LIME = "#BFFE00";
const TONE = {
  good: "border-emerald-400/40 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/20",
  bad: "border-rose-400/40 bg-rose-400/10 text-rose-100 hover:bg-rose-400/20",
  warn: "border-amber-300/40 bg-amber-300/10 text-amber-100 hover:bg-amber-300/20",
  info: "border-sky-400/40 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20",
};
const normPeriod = (v) => String(v || "PRE_MATCH").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^1ST_HALF$/, "FIRST_HALF").replace(/^2ND_HALF$/, "SECOND_HALF").replace(/^HALFTIME$/, "HALF_TIME");
const PERIOD_LABEL = { PRE_MATCH: "Pre-match", FIRST_HALF: "1st half", HALF_TIME: "Half time", SECOND_HALF: "2nd half", FULL_TIME: "Full time" };

export default function SkorMatchDesk() {
  const { matchId } = useParams();
  const { user } = useAuth();
  // Access is checked by DeskAccessGate (SKOR admins and Match Desk analysts) and again by every database call.
  if (!user) return <div className="min-h-screen bg-[#080d0a] p-10 text-white/60">Sign in to use the Match Desk.</div>;
  return matchId ? <DeskForSport matchId={matchId} /> : <Picker />;
}

/** Basketball matches open the basketball stat console; everything else the football desk. */
function DeskForSport({ matchId }) {
  const { data: sport, isLoading } = useQuery({
    queryKey: ["match-desk-sport", matchId], staleTime: 600000,
    queryFn: async () => {
      const { data: m } = await supabase.from("matches").select("sport,tournament_id").eq("id", matchId).maybeSingle();
      if (m?.sport) return String(m.sport).toLowerCase();
      if (!m?.tournament_id) return "football";
      const { data: t } = await supabase.from("tournaments").select("sport").eq("id", m.tournament_id).maybeSingle();
      return String(t?.sport || "football").toLowerCase();
    },
  });
  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#080d0a] text-white/50"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (sport === "basketball" || /3x3/.test(sport)) return <BasketballStatDesk matchId={matchId} backTo="/admin/match-desk" />;
  if (supportsPoints(sport)) return <SetSportStatDesk matchId={matchId} backTo="/admin/match-desk" />;
  return <Desk matchId={matchId} />;
}

function Picker() {
  const [q, setQ] = useState("");
  const [comp, setComp] = useState(() => { try { return localStorage.getItem("skor-desk-comp") || ""; } catch { return ""; } });
  const { data: access } = useQuery({ queryKey: ["desk-access-picker"], queryFn: getDeskAccess, staleTime: 300000 });
  const limited = access && !access.admin && !access.all ? { comps: new Set((access.tournaments || []).map((t) => t.id)), matches: new Set(access.matches || []) } : null;
  const { data: matches = [], isLoading } = useQuery({
    queryKey: ["match-desk-picker"],
    queryFn: async () => {
      const since = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
      const { data, error } = await supabase.from("matches").select("id,home_team_name,away_team_name,home_score,away_score,status,match_period,match_date,match_time,venue,sport,tournament_id")
        .not("home_team_id", "is", null).not("away_team_id", "is", null).gte("match_date", since).order("match_date").order("match_time").limit(1000);
      if (error) throw error;
      const ids = [...new Set((data || []).map((m) => m.tournament_id).filter(Boolean))];
      const names = new Map();
      for (let i = 0; i < ids.length; i += 150) {
        const { data: ts } = await supabase.from("tournaments").select("id,name").in("id", ids.slice(i, i + 150));
        for (const t of ts || []) names.set(t.id, t.name);
      }
      return (data || []).map((m) => ({ ...m, tournament: names.get(m.tournament_id) || "" }));
    },
  });
  const visible = limited ? matches.filter((m) => limited.comps.has(m.tournament_id) || limited.matches.has(m.id)) : matches;
  const comps = [...new Map(visible.filter((m) => m.tournament_id).map((m) => [m.tournament_id, m.tournament || "Competition"])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const pickComp = (v) => { setComp(v); try { localStorage.setItem("skor-desk-comp", v); } catch { /* ignore */ } };
  const rows = visible.filter((m) => (!comp || !comps.some(([id]) => id === comp) || m.tournament_id === comp) && `${m.home_team_name} ${m.away_team_name} ${m.venue || ""} ${m.tournament}`.toLowerCase().includes(q.toLowerCase())).slice(0, 200);
  return (
    <div className="min-h-screen bg-[#080d0a] text-white">
      <div className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-[10px] font-black tracking-[.25em]" style={{ color: LIME }}>SKOR MATCH DESK · ADMIN PREVIEW</p>
        <h1 className="mt-2 text-3xl font-black">Choose a match to capture</h1>
        <p className="mt-2 text-sm text-white/50">{access && !access.admin ? "You're a Match Desk analyst: record events and possession. The organiser starts and ends each match." : "Live possession and event capture. SKOR admins and the Match Desk analysts you add below."}</p>
        <select aria-label="Competition" value={comp} onChange={(e) => pickComp(e.target.value)} className="mt-6 min-h-11 w-full rounded-xl border border-white/10 bg-[#0D1310] px-3 text-sm font-bold">
          <option value="">{limited ? "My competitions" : "All competitions"} ({visible.length} matches)</option>
          {comps.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <label className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3"><Search className="h-4 w-4 text-white/40" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search team or venue" className="min-h-11 w-full bg-transparent text-sm outline-none" /></label>
        <div className="mt-4 divide-y divide-white/8 overflow-hidden rounded-2xl border border-white/10">
          {isLoading ? <p className="p-5 text-white/40">Loading matches...</p> : rows.length ? rows.map((m) => (
            <Link key={m.id} to={`/admin/match-desk/${encodeURIComponent(m.id)}`} className="flex items-center justify-between gap-4 p-4 hover:bg-white/[.03]">
              <div className="min-w-0"><p className="truncate font-bold">{m.sport && !/football|soccer/i.test(m.sport) && <span className="mr-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-white/60">{m.sport}</span>}{m.home_team_name} <span className="text-white/40">vs</span> {m.away_team_name}</p><p className="text-xs text-white/40">{[m.tournament, m.match_date, m.match_time, m.venue].filter(Boolean).join(" · ")}</p></div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${/live|half/i.test(m.status || "") ? "bg-red-500 text-white" : "bg-white/10 text-white/60"}`}>{/completed|finished/i.test(m.status || "") ? `${m.home_score ?? 0}-${m.away_score ?? 0}` : m.status || "Scheduled"}</span>
            </Link>
          )) : <p className="p-5 text-white/40">No matches in the last 3 days or upcoming.</p>}
        </div>
        {access?.admin && <Link to="/admin/match-analysts" className="mt-6 inline-flex min-h-11 items-center rounded-xl border border-white/15 px-4 text-sm font-bold">Manage Match Desk analysts →</Link>}
      </div>
    </div>
  );
}

function Desk({ matchId }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [mode, setMode] = useState(() => { try { return localStorage.getItem("skor-desk-mode") || "simple"; } catch { return "simple"; } });
  const [armed, setArmed] = useState(null);
  const [subOff, setSubOff] = useState(null);
  const [zone, setZone] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [autoPoss, setAutoPoss] = useState(true);
  const [log, setLog] = useState([]);
  const [editAssist, setEditAssist] = useState(null);
  const [ftSheet, setFtSheet] = useState(null);
  const [filter, setFilter] = useState({ home: "", away: "" });
  // Pop-up capture (event -> team -> pitch). The direct "arm then tap the list" flow stays available.
  const [popupMode, setPopupMode] = useState(() => { try { return localStorage.getItem("skor-desk-popup") !== "off"; } catch { return true; } });
  const [popup, setPopup] = useState(null);
  const [showTiming, setShowTiming] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showMotm, setShowMotm] = useState(false);
  const [showCast, setShowCast] = useState(false);
  useEffect(() => { try { localStorage.setItem("skor-desk-popup", popupMode ? "on" : "off"); } catch { /* storage unavailable */ } }, [popupMode]);
  const lock = useRef(false);
  const [pending, setPending] = useState(() => outboxCount(matchId));
  useEffect(() => { try { localStorage.setItem("skor-desk-mode", mode); } catch { /* storage unavailable */ } }, [mode]);

  const { data: match } = useQuery({
    queryKey: ["match-desk", matchId],
    queryFn: async () => { const { data, error } = await supabase.from("matches").select("*").eq("id", matchId).single(); if (error) throw error; return data; },
    refetchInterval: 5000,
  });
  const { data: squads, dataUpdatedAt: squadsVersion } = useQuery({ queryKey: ["match-desk-squads", matchId], enabled: !!match?.id, queryFn: () => loadSquads(match), refetchInterval: 30000 });
  const { data: formatRules } = useFormatRules(match?.tournament_id);
  const { data: emptySquads = [] } = useSquadReadiness(match?.tournament_id, { enabled: !!match?.home_team_id && !!match?.away_team_id, teamIds: [match?.home_team_id, match?.away_team_id].filter(Boolean) });
  const rolling = formatRules?.sub_mode === "rolling" && !formatRules?.legacy;
  const { data: stats, refetch: refetchStats } = useQuery({ queryKey: ["match-desk-stats", matchId], enabled: !!match?.id && showStats, queryFn: () => loadMatchStats(match), refetchInterval: showStats ? 15000 : false });
  const { data: poss } = useQuery({ queryKey: ["match-desk-poss", matchId], enabled: !!match?.id, queryFn: () => getPossession(matchId), refetchInterval: 10000 });
  useQuery({
    queryKey: ["match-desk-log", matchId], enabled: !!match?.id,
    queryFn: async () => {
      const [{ data: official }, analysis] = await Promise.all([
        supabase.from("match_events").select("id,event_type,minute,event_second,player_name,player_id,related_player_name,team_id,created_at,metadata").eq("match_id", matchId).order("created_at", { ascending: false }).limit(25),
        supabase.rpc("phase6_get_recent_analysis_events", { p_match_id: matchId, p_limit: 25 }).then(({ data }) => data || []).catch(() => []),
      ]);
      const label = (t, outcome) => (outcome && EVENTS.find((e) => e.code === t && e.outcome === outcome)?.label) || EVENTS.find((e) => e.type === t || (e.code === t && !e.outcome))?.label || `${String(t || "").replace(/_/g, " ").toLowerCase()}${outcome ? ` · ${String(outcome).toLowerCase()}` : ""}`;
      const rows = [
        ...(official || []).map((e) => ({ kind: "official", id: e.id, label: label(e.event_type), minute: e.minute, second: e.event_second, player: e.player_name, team: e.team_id, at: e.created_at, eventType: e.event_type, goalType: e.metadata?.goal_type || e.metadata?.set_piece || null, assistStatus: e.metadata?.assist_status || null, assistName: e.related_player_name || null, playerId: e.player_id })),
        ...(Array.isArray(analysis) ? analysis : analysis?.events || []).filter((e) => !e.deleted_at).map((e) => ({ kind: "analysis", id: e.id, label: label(e.event_type, e.outcome), minute: e.minute, second: e.second, player: e.player_name || e.display_name, team: e.team_id, at: e.created_at })),
        ...readOutbox().filter((p) => p.match_id === matchId).map((p) => ({ kind: "queued", id: null, mutationId: p.mutation_id, label: label(p.event_type), minute: Math.floor(Number(p.minute) || 0), second: p.event_second, player: p.player_name, team: p.team_id, at: p.queued_at })),
      ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
      setLog(rows.slice(0, 30));
      return rows.length;
    },
  });

  const clock = usePersistentMatchClock(match);
  const period = normPeriod(match?.match_period);
  const live = /live/i.test(match?.status || "") && !["PRE_MATCH", "HALF_TIME", "FULL_TIME"].includes(period);
  const spells = poss?.spells || [];
  const possTeam = openPossessionTeam(spells);
  const totals = possessionTotals(spells, clock.totalSeconds, match?.home_team_id, match?.away_team_id);
  const players = squads?.players || [];
  const side = (teamId) => players.filter((p) => p.team_id === teamId);

  const refresh = () => ["match-desk", "match-desk-poss", "match-desk-log", "match-desk-squads", "match-desk-stints", "match-desk-subs-used"].forEach((k) => qc.invalidateQueries({ queryKey: [k, matchId] }));

  // Events captured while the connection was down are kept on this device and sent in order once it returns.
  useEffect(() => {
    const count = () => setPending(outboxCount(matchId));
    const flush = async () => {
      if (!outboxCount()) return;
      const r = await flushDeskOutbox();
      if (r.sent) toast.success(`${r.sent} saved event${r.sent === 1 ? "" : "s"} synced to the match.`);
      for (const x of r.rejected) toast.error(`Not saved: ${String(x.event_type || "event").replace(/_/g, " ")} at ${Math.floor(Number(x.minute) || 0)}'. ${x.error}`, { duration: 12000 });
      if (r.sent || r.rejected.length) refresh();
      count();
    };
    window.addEventListener(OUTBOX_EVENT, count);
    window.addEventListener("online", flush);
    const timer = window.setInterval(flush, 15000);
    flush();
    return () => { window.removeEventListener(OUTBOX_EVENT, count); window.removeEventListener("online", flush); window.clearInterval(timer); };
  }, [matchId]);

  async function givePossession(teamId) {
    try { await setPossession(matchId, teamId, clock.totalSeconds); qc.invalidateQueries({ queryKey: ["match-desk-poss", matchId] }); }
    catch (e) { toast.error(e.message || "Possession could not be changed"); }
  }

  async function capture({ event, team, player, other, reason, assister, assistStatus }) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      // 'none' and 'skipped' travel with the goal (also when it is queued offline); 'set' is written with the assist.
      const extraMeta = takesAssist(event) && assistStatus && assistStatus !== "set" ? { assist_status: assistStatus } : assister ? { assist_status: "set" } : null;
      const entry = await recordCapture({ match, event, team, player, second: other, clock: clock.totalSeconds, zone, reason, extraMeta });
      setLog((l) => [{ ...entry, minute: clock.minute, second: clock.second, player: event.team ? null : player?.display_name, team, at: new Date().toISOString(), eventType: event.type, assistStatus: extraMeta?.assist_status || null }, ...l].slice(0, 30));
      if (assister && ASSIST_TYPES.includes(event.type)) {
        try {
          if (entry.kind === "official" && entry.id) await setGoalAssist(entry.id, "set", assister);
          else await recordAssist({ match, team, assister, scorer: player, clock: clock.totalSeconds, goalEventId: entry.id });
          setLog((l) => [{ kind: "official", id: null, label: "Assist", minute: clock.minute, second: clock.second, player: assister.display_name, team, at: new Date().toISOString() }, ...l].slice(0, 30));
        } catch (err) { toast.error(`Goal saved, but the assist failed: ${err?.message || err}. Use "Assist" on the goal in the log to add it.`); }
      }
      if (autoPoss && event.gain && team && team !== possTeam && entry.kind !== "queued") await givePossession(team);
      if (entry.kind === "queued") toast.message(`${event.label} saved on this device · ${fmtClock(clock.totalSeconds)}`, { description: "No connection right now. It will be sent to the match automatically when the signal returns." });
      else toast.success(`${event.label}${player && !event.team ? ` · ${player.display_name}` : ""} · ${fmtClock(clock.totalSeconds)}`);
      if (!event.sticky) setArmed(null);
      setSubOff(null); setZone(null);
      if (entry.kind === "official") refresh();
    } catch (e) {
      const msg = String(e?.message || e);
      toast.error(/player is no longer active|not found|participation/i.test(msg) && event.kind === "analysis" ? `${msg}. Analysis events need an approved lineup for this match.` : msg);
    } finally { lock.current = false; setBusy(false); }
  }

  function onPlayer(player) {
    if (!armed) { toast.message("Choose an event first, then the player."); return; }
    if (!live) { toast.error("Start the match (or the next half) before capturing."); return; }
    if (armed.team) return;
    if (armed.pair) {
      if (!subOff) { setSubOff(player); toast.message(`Off: ${player.display_name}. Now tap the player coming on.`); return; }
      if (player.team_id !== subOff.team_id) { toast.error("Both players must be from the same team."); return; }
      setConfirm({ event: armed, team: player.team_id, player, other: subOff });
      return;
    }
    const payload = { event: armed, team: player.team_id, player };
    if (armed.verify) setConfirm(payload); else capture(payload);
  }

  function onTeam(teamId) {
    if (!armed?.team) return;
    if (!live) { toast.error("Start the match (or the next half) before capturing."); return; }
    capture({ event: armed, team: teamId, player: null });
  }

  async function undo(entry) {
    try { await undoCapture(entry); setLog((l) => l.filter((x) => (x.mutationId || x.id) !== (entry.mutationId || entry.id))); toast.success(`Undone: ${entry.label}`); refresh(); }
    catch (e) { toast.error(e.message || "Could not undo"); }
  }

  async function saveTiming(minutes) {
    const m = Number(minutes);
    if (!Number.isInteger(m) || m < 5 || m > 90) { toast.error("Use a whole number of minutes between 5 and 90."); return; }
    setBusy(true);
    try { await configureCoreMatchTiming(matchId, m); toast.success(`Match length set: 2 x ${m} minutes`); setShowTiming(false); refresh(); }
    catch (e) { toast.error(e.message || "Match length could not be saved"); }
    finally { setBusy(false); }
  }

  async function downloadReport() {
    setBusy(true);
    try {
      const [{ downloadMatchDeskReport }, data] = await Promise.all([import("@/lib/matchDeskReport"), stats ? Promise.resolve(stats) : loadMatchStats(match)]);
      await downloadMatchDeskReport({ match, stats: data, possession: totals, halfMinutes: halfLength(match) });
      toast.success("Match report downloaded.");
    } catch (e) { toast.error(e.message || "Report could not be created"); }
    finally { setBusy(false); }
  }

  async function periodAction() {
    const next = !/live|half/i.test(match?.status || "") || period === "PRE_MATCH" ? "kickoff" : period === "FIRST_HALF" ? "ht" : period === "HALF_TIME" ? "second" : period === "SECOND_HALF" ? "ft" : null;
    if (!next) return;
    const text = { kickoff: "Kick off now?", ht: "Blow for half time?", second: "Start the second half?", ft: "Blow for full time? This finishes the match." }[next];
    if (!window.confirm(text)) return;
    setBusy(true);
    try {
      if (next === "kickoff") await startCoreMatch(matchId);
      if (next === "ht") { await givePossession(null); await changeCoreMatchPeriod(matchId, "HALF_TIME", halfLength(match), 0); }
      if (next === "second") await changeCoreMatchPeriod(matchId, "SECOND_HALF", halfLength(match), 0);
      if (next === "ft") {
        await givePossession(null);
        // A team without a lineup gets the 30-second "who started?" sheet first; finishing happens after it.
        const missing = await teamsWithoutLineup(match);
        if (missing.teams.length) { setFtSheet({ ...missing, idx: 0, message: null }); return; }
        await finishMatch();
        return;
      }
      refresh();
    } catch (e) { toast.error(e.message || "Match state could not be changed"); }
    finally { setBusy(false); }
  }
  async function finishMatch(sheet = null) {
    try { await finishCoreMatch(matchId); setFtSheet(null); refresh(); toast.success("Full time"); }
    catch (e) {
      const msg = e.message || "Match could not be finished";
      // The competition requires lineups: keep the sheet open on the team that still has none.
      if (/lineup/i.test(msg)) { const m = await teamsWithoutLineup(match); if (m.teams.length) { setFtSheet({ ...m, idx: 0, message: msg, required: true }); return; } }
      toast.error(msg); if (sheet) setFtSheet(null);
    }
  }
  function nextSheet(saved) {
    const s = ftSheet; if (!s) return;
    if (saved) toast.success(`Lineup saved for ${s.teams[s.idx].name}`);
    if (s.idx + 1 < s.teams.length) { setFtSheet({ ...s, idx: s.idx + 1, message: null }); return; }
    setBusy(true); finishMatch(s).finally(() => setBusy(false));
  }
  const periodLabel = !/live|half/i.test(match?.status || "") || period === "PRE_MATCH" ? "Kick off" : period === "FIRST_HALF" ? "Half time" : period === "HALF_TIME" ? "Start 2nd half" : period === "SECOND_HALF" ? "Full time" : null;

  const noKeeper = playsWithoutKeeper(formatRules);
  const events = useMemo(() => eventsFor(mode, { noKeeper }), [mode, noKeeper]);
  if (!match) return <div className="grid min-h-screen place-items-center bg-[#080d0a] text-white/50"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  const homeId = match.home_team_id, awayId = match.away_team_id;
  const teamName = (id) => (id === homeId ? match.home_team_name : id === awayId ? match.away_team_name : "");

  return (
    <div className="min-h-screen bg-[#080d0a] pb-10 text-white">
      {/* Header: phone-first. Row 1 clock, row 2 scoreboard, row 3 main action, row 4 tools, then possession. */}
      <header className="z-20 border-b border-white/10 bg-[#080d0a]/95 backdrop-blur lg:sticky lg:top-0">
        <div className="mx-auto max-w-[1500px] px-4 py-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => navigate("/admin/match-desk")} aria-label="Back to matches" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10"><ArrowLeft className="h-4 w-4" /></button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[10px] font-black tracking-[.2em]" style={{ color: LIME }}>MATCH DESK · PREVIEW</p>
              <p className="truncate text-[11px] font-bold uppercase tracking-wider text-white/45">{PERIOD_LABEL[period] || period.replace(/_/g, " ").toLowerCase()} · {halfLength(match)}' halves{(() => { const limit = (period === "SECOND_HALF" ? 2 : 1) * halfLength(match) * 60; return ["FIRST_HALF", "SECOND_HALF"].includes(period) && clock.totalSeconds > limit ? <span className="ml-1 text-amber-300">+{Math.ceil((clock.totalSeconds - limit) / 60)}'</span> : null; })()}</p>
            </div>
            <p className="shrink-0 font-mono text-3xl font-black tabular-nums" style={{ color: clock.running ? LIME : "white" }} aria-label="Match clock">{fmtClock(clock.totalSeconds)}</p>
          </div>

          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-white/10 bg-white/[.03] px-3 py-3 lg:mt-2">
            <p className="line-clamp-2 break-words text-right text-sm font-black leading-tight sm:text-xl">{match.home_team_name}</p>
            <p className="rounded-xl bg-white/10 px-3 py-1 font-mono text-2xl font-black tabular-nums sm:text-3xl">{match.home_score ?? 0}<span className="mx-1.5 text-white/40">-</span>{match.away_score ?? 0}</p>
            <p className="line-clamp-2 break-words text-sm font-black leading-tight sm:text-xl">{match.away_team_name}</p>
          </div>

          <div className="mt-3 flex gap-2">
            {periodLabel && <button type="button" disabled={busy} onClick={periodAction} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-red-500 px-4 text-base font-black text-white disabled:opacity-50 sm:flex-none">{period === "FIRST_HALF" ? <Pause className="h-4 w-4" /> : period === "SECOND_HALF" ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}{periodLabel}</button>}
            <button type="button" disabled={!log.length || busy} onClick={() => undo(log[0])} aria-label="Undo last capture" className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-bold disabled:opacity-40 ${periodLabel ? "" : "flex-1 sm:flex-none"}`}><Undo2 className="h-4 w-4" /><span className={periodLabel ? "hidden sm:inline" : ""}>Undo last</span></button>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
            <button type="button" onClick={() => setShowTiming(true)} disabled={!!match.actual_kickoff_at} title={match.actual_kickoff_at ? "Match length is set before kick-off" : "Set match length"} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold disabled:opacity-40"><Clock className="h-4 w-4" />{halfLength(match)}'</button>
            <button type="button" onClick={() => setShowStats((v) => !v)} aria-pressed={showStats} className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-bold ${showStats ? "border-transparent text-black" : "border-white/15"}`} style={showStats ? { background: LIME } : undefined}><BarChart3 className="h-4 w-4" />Stats</button>
            <button type="button" onClick={downloadReport} disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold disabled:opacity-40"><FileDown className="h-4 w-4" />Report</button>
            <button type="button" onClick={() => setShowCast(true)} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold"><Tv className="h-4 w-4" />Cast</button>
            <button type="button" onClick={() => setShowMotm(true)} className="col-span-2 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 px-3 text-sm font-bold text-amber-200 sm:col-span-1"><Award className="h-4 w-4" />{match.man_of_match_name ? `MOTM: ${match.man_of_match_name}` : "Man of the Match"}</button>
            <a href={`/gate?match=${encodeURIComponent(match.id)}`} className="col-span-3 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold sm:col-span-1"><ScanLine className="h-4 w-4" />Gate check-in</a>
            <div className="col-span-3 grid grid-cols-2 rounded-xl border border-white/15 p-1 sm:col-span-1 sm:flex" role="group" aria-label="Capture mode">{["simple", "advanced"].map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setArmed(null); }} className={`min-h-9 rounded-lg px-4 text-xs font-black capitalize ${mode === m ? "text-black" : "text-white/60"}`} style={mode === m ? { background: LIME } : undefined}>{m}</button>)}</div>
          </div>
        </div>

        {/* Possession */}
        <div className="mx-auto max-w-[1500px] px-4 pb-3">
          <div className="flex items-center justify-between text-xs font-black tabular-nums"><span>{totals.home}%</span><span className="text-white/40">POSSESSION</span><span>{totals.away}%</span></div>
          <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-white/10"><div style={{ width: `${totals.home}%`, background: LIME }} /><div className="flex-1 bg-sky-400/70" /></div>
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2">
            <PossButton active={possTeam === homeId} onClick={() => givePossession(homeId)} label={match.home_team_name} />
            <button type="button" onClick={() => givePossession(null)} disabled={!possTeam} className="min-h-11 rounded-xl border border-white/15 px-3 text-xs font-bold text-white/70 disabled:opacity-40">Dead ball</button>
            <PossButton active={possTeam === awayId} onClick={() => givePossession(awayId)} label={match.away_team_name} away />
          </div>
          <label className="mt-2 inline-flex min-h-9 items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={autoPoss} onChange={(e) => setAutoPoss(e.target.checked)} className="h-4 w-4" />Auto possession from events</label>
        </div>
      </header>

      <DeskLineupBar match={match} onChanged={() => qc.invalidateQueries({ queryKey: ["match-desk-squads", matchId] })} />
      {(!live || squads?.source !== "lineup") && (
        <div className="mx-auto mt-3 max-w-[1500px] px-4">
          <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[.06] p-3">
            {!live && <p className="text-sm font-bold text-amber-200">{period === "HALF_TIME" ? "Half time: start the second half to continue capturing." : period === "FULL_TIME" || /completed|finished/i.test(match.status || "") ? "This match has finished. Captures are closed." : "Tap Kick off to start capturing."}</p>}
            {squads?.source === "squad" && <p className={`text-xs leading-5 text-white/55 ${!live ? "mt-1" : ""}`}>No lineup submitted yet, so the registered squad is shown. Goals, cards and subs work; passes and tackles need a lineup.</p>}
            {squads?.source === "submitted" && <p className={`text-xs leading-5 text-white/55 ${!live ? "mt-1" : ""}`}>Showing the submitted lineups (starters on the pitch, substitutes on the bench). They lock automatically at kick-off.</p>}
          </div>
        </div>
      )}

      {formatRules && !match.waug_event_id && (rolling
        ? <RollingSubsBoard match={match} rules={formatRules} players={players} version={squadsVersion} clockSeconds={clock.totalSeconds} live={live} teamName={teamName} onRecorded={refresh} />
        : <SubsUsedBar match={match} rules={formatRules} teamName={teamName} />)}

      {emptySquads.length > 0 && (
        <div role="status" className="mx-auto mt-3 max-w-[1500px] px-4">
          <div className="rounded-2xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">
            <b>{emptySquads.map((t) => t.name).join(" and ")} {emptySquads.length === 1 ? "has" : "have"} no registered players.</b> Goals can still be recorded by typing the scorer's name. Leave "Add this player to the squad" ticked so the goal counts in their stats.
          </div>
        </div>
      )}

      {/* Armed status */}
      <div className="mx-auto mt-3 flex max-w-[1500px] flex-wrap items-center gap-2 px-4 text-sm">
        <label className="inline-flex min-h-9 items-center gap-2 rounded-2xl border border-white/10 px-3 text-xs text-white/70"><input type="checkbox" checked={popupMode} onChange={(e) => { setPopupMode(e.target.checked); setArmed(null); setSubOff(null); }} />Pop-up capture</label>
        <span className="inline-flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-white/10 px-3 py-1 text-xs sm:flex-none sm:text-sm"><Zap className="h-4 w-4 shrink-0" style={{ color: LIME }} /><span>{armed ? <>Armed: <b>{armed.label}</b>{armed.sticky ? " (stays armed)" : ""}{armed.pair ? (subOff ? ` · off: ${subOff.display_name}, tap player on` : " · tap player off") : armed.team ? " · tap a team" : " · tap a player"}</> : "Choose an event, then a player"}</span></span>
        {armed && <button type="button" onClick={() => { setArmed(null); setSubOff(null); }} className="min-h-9 rounded-full border border-white/15 px-3 text-xs">Clear</button>}
        {zone && <span className="inline-flex min-h-9 items-center rounded-full border border-white/10 px-3 text-xs">Zone {zone.id} <button type="button" onClick={() => setZone(null)} className="ml-2 text-white/50">×</button></span>}
        {busy && <Loader2 className="h-4 w-4 animate-spin text-white/50" />}
      </div>

      <main className="mx-auto mt-3 grid max-w-[1500px] gap-4 px-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]">
        <Squad title={match.home_team_name} badge="HOME" players={side(homeId)} filter={filter.home} setFilter={(v) => setFilter((f) => ({ ...f, home: v }))} onPlayer={onPlayer} armed={armed} subOff={subOff} onTeam={() => onTeam(homeId)} hasBall={possTeam === homeId} />
        <section className="order-first space-y-4 lg:order-none">
          {mode === "advanced" && <Zones zone={zone} setZone={setZone} />}
          {GROUPS.map((g) => { const list = events.filter((e) => e.group === g); if (!list.length) return null; return (
            <div key={g} className="rounded-2xl border border-white/10 bg-white/[.025] p-3">
              <p className="mb-2 text-[10px] font-black uppercase tracking-[.2em] text-white/40">{g}</p>
              <div className={`grid gap-2 ${mode === "simple" ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
                {list.map((e) => <button key={e.key} type="button" onClick={() => { if (popupMode) { if (!live) { toast.error("Start the match (or the next half) before capturing."); return; } setArmed(null); setSubOff(null); setPopup({ event: e, step: "team" }); return; } setArmed(armed?.key === e.key ? null : e); setSubOff(null); }} className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-2 py-1 text-sm font-black leading-tight transition ${TONE[e.tone]} ${armed?.key === e.key ? "ring-2 ring-offset-2 ring-offset-[#080d0a]" : ""}`} style={armed?.key === e.key ? { "--tw-ring-color": LIME } : undefined}>
                  <span>{e.label}</span>{(e.verify || e.kind === "official") && <span className="mt-0.5 text-[9px] font-black uppercase tracking-wider opacity-60">{e.verify ? "Official · confirm" : "Official"}</span>}
                </button>)}
              </div>
            </div>
          ); })}
          <p className="text-[11px] text-white/40">Buttons marked Official update the match record (and the score for goals). All other buttons are analysis only.</p>
        </section>
        <Squad title={match.away_team_name} badge="AWAY" away players={side(awayId)} filter={filter.away} setFilter={(v) => setFilter((f) => ({ ...f, away: v }))} onPlayer={onPlayer} armed={armed} subOff={subOff} onTeam={() => onTeam(awayId)} hasBall={possTeam === awayId} />
      </main>

      {showStats && (
        <section className="mx-auto mt-6 max-w-[1500px] px-4">
          <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4">
            <div className="mb-3 flex items-center gap-2"><BarChart3 className="h-4 w-4" style={{ color: LIME }} /><h2 className="font-black">Match stats</h2><span className="text-xs text-white/40">updates every 15 s</span><button type="button" onClick={() => refetchStats()} className="ml-auto min-h-9 rounded-lg border border-white/10 px-3 text-xs">Refresh</button></div>
            <div className="mb-2 flex justify-between text-sm font-black"><span className="truncate">{match.home_team_name}</span><span className="truncate">{match.away_team_name}</span></div>
            <StatRow label="Possession %" home={totals.home} away={totals.away} />
            {stats ? stats.rows.map((r) => <StatRow key={r.label} label={r.label} home={r.home} away={r.away} suffix={r.suffix} />) : <p className="text-sm text-white/40">Loading stats...</p>}
          </div>
        </section>
      )}

      {pending > 0 && <div role="status" className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-300/40 bg-[#1a1608] px-4 py-2 text-xs font-bold text-amber-100 shadow-lg" style={{ marginBottom: "env(safe-area-inset-bottom)" }}><span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />{pending} event{pending === 1 ? "" : "s"} waiting for signal · keep this screen open</div>}

      {/* Capture log */}
      <section className="mx-auto mt-6 max-w-[1500px] px-4">
        <div className="rounded-2xl border border-white/10 bg-white/[.025]">
          <div className="flex items-center gap-2 border-b border-white/10 p-4"><Timer className="h-4 w-4" style={{ color: LIME }} /><h2 className="font-black">Capture log</h2><span className="text-xs text-white/40">latest first · undo any line</span></div>
          {log.length ? <ul className="divide-y divide-white/8">{log.map((e) => (
            <li key={`${e.kind}-${e.id || e.mutationId}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="w-12 font-mono text-xs text-white/50">{String(e.minute ?? 0).padStart(2, "0")}:{String(e.second ?? 0).padStart(2, "0")}</span>
              <span className={`rounded px-1.5 text-[10px] font-black ${e.kind === "official" ? "bg-red-500/20 text-red-200" : e.kind === "queued" ? "bg-amber-300/20 text-amber-200" : "bg-white/10 text-white/60"}`}>{e.kind === "official" ? "OFFICIAL" : e.kind === "queued" ? "WAITING" : "ANALYSIS"}</span>
              <span className="min-w-0 flex-1 truncate"><b>{e.label}</b>{e.player ? ` · ${e.player}` : ""}<span className="text-white/40"> · {teamName(e.team)}</span>{e.eventType === "goal" && !e.goalType && <span className="text-white/45">{e.assistName ? ` · assist ${e.assistName}` : e.assistStatus === "none" ? " · no assist" : " · assist not set"}</span>}</span>
              {e.kind === "official" && e.id && e.eventType === "goal" && !e.goalType && <button type="button" onClick={() => setEditAssist(e)} className="inline-flex min-h-9 items-center rounded-lg border border-[#BFFE00]/40 px-2 text-xs font-bold text-[#BFFE00]">{e.assistName || e.assistStatus === "none" ? "Change assist" : "Add assist"}</button>}
              <button type="button" onClick={() => undo(e)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-white/10 px-2 text-xs text-white/60 hover:text-white"><RotateCcw className="h-3.5 w-3.5" />Undo</button>
            </li>))}</ul> : <p className="p-4 text-sm text-white/40">Nothing captured yet.</p>}
        </div>
      </section>

      <CapturePopup popup={popup} setPopup={setPopup} match={match} players={players} clockSeconds={clock.totalSeconds} onRecord={(payload) => capture(payload)} busy={busy} onSquadChanged={refresh} />

      {showCast && <React.Suspense fallback={null}><BroadcastPanel match={match} onClose={() => setShowCast(false)} onQuickGoal={(teamId) => {
        if (!live) { toast.error("Start the match (or the next half) before recording a goal."); return; }
        const goal = events.find((x) => x.key === "goal") || EVENTS.find((x) => x.key === "goal");
        setShowCast(false); setArmed(null); setSubOff(null);
        setPopup({ event: goal, step: "player", team: teamId });
      }} /></React.Suspense>}
      {ftSheet && ftSheet.teams[ftSheet.idx] && (
        <LateLineupSheet key={ftSheet.teams[ftSheet.idx].id} match={match} teamId={ftSheet.teams[ftSheet.idx].id} teamName={ftSheet.teams[ftSheet.idx].name} sideSize={ftSheet.side}
          required={ftSheet.required || ftSheet.requiredRule} message={ftSheet.message}
          onSaved={() => nextSheet(true)} onLater={() => nextSheet(false)} onClose={() => setFtSheet(null)} />
      )}

      {editAssist && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Add or change assist">
          <div className="w-full rounded-t-3xl border border-white/10 bg-[#0d1410] p-4 sm:max-w-xl sm:rounded-3xl sm:p-5">
            <AssistStep players={players} scorer={{ display_name: editAssist.player, tournament_player_id: editAssist.playerId }} teamId={editAssist.team} busy={busy}
              title={editAssist.assistName ? "Change assist" : "Add assist"} subtitle={match.official_verified_lock ? "This match is locked. Organisers can change it with a reason." : `Goal at ${editAssist.minute ?? 0}'`}
              cancelLabel="Close" onCancel={() => setEditAssist(null)}
              onChoose={async (p, status) => {
                let reason = null;
                if (match.official_verified_lock) { reason = window.prompt("Reason for changing the assist on a locked match"); if (!reason || reason.trim().length < 3) return; }
                setBusy(true);
                try { await setGoalAssist(editAssist.id, status, p, reason); toast.success(status === "set" ? `Assist: ${p.display_name}` : status === "none" ? "Marked: no assist" : "Assist skipped"); setEditAssist(null); refresh(); }
                catch (err) { toast.error(err.message || "Assist could not be saved"); }
                finally { setBusy(false); }
              }} />
          </div>
        </div>
      )}

      {showMotm && <MotmPicker match={match} players={players} onClose={() => setShowMotm(false)} onSaved={() => { setShowMotm(false); refresh(); }} />}

      {showTiming && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Match length">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#111820] p-5">
            <p className="text-[10px] font-black tracking-[.2em]" style={{ color: LIME }}>MATCH LENGTH</p>
            <h3 className="mt-1 text-xl font-black">Minutes per half</h3>
            <p className="mt-1 text-xs text-white/50">Set before kick-off. Grassroots and youth matches often play shorter halves; half time, full time and added time follow this length.</p>
            <div className="mt-4 grid grid-cols-3 gap-2">{[20, 25, 30, 35, 40, 45].map((m) => <button key={m} type="button" disabled={busy} onClick={() => saveTiming(m)} className={`min-h-12 rounded-xl border font-black ${halfLength(match) === m ? "border-transparent text-black" : "border-white/15"}`} style={halfLength(match) === m ? { background: LIME } : undefined}>{m}'</button>)}</div>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); saveTiming(new FormData(e.currentTarget).get("m")); }}>
              <input name="m" type="number" min="5" max="90" placeholder="Other" className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-transparent px-3 text-sm outline-none" />
              <button type="submit" disabled={busy} className="min-h-11 rounded-xl px-4 text-sm font-black text-black" style={{ background: LIME }}>Save</button>
            </form>
            <button type="button" onClick={() => setShowTiming(false)} className="mt-3 min-h-11 w-full rounded-xl border border-white/15 font-bold">Close</button>
          </div>
        </div>
      )}

      {confirm && takesAssist(confirm.event) && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Assisted by">
          <div className="w-full rounded-t-3xl border border-white/10 bg-[#0d1410] p-4 sm:max-w-xl sm:rounded-3xl sm:p-5">
            <AssistStep players={players} scorer={confirm.player} teamId={confirm.team} busy={busy} subtitle={`${teamName(confirm.team)} · ${fmtClock(clock.totalSeconds)} · tap once to save the goal`}
              cancelLabel="Cancel" onCancel={() => { setConfirm(null); setSubOff(null); }}
              onChoose={(p, status) => { const c = confirm; setConfirm(null); capture({ ...c, assister: p, assistStatus: status }); }} />
          </div>
        </div>
      )}
      {confirm && !takesAssist(confirm.event) && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Confirm official event">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#111820] p-5">
            <p className="text-[10px] font-black tracking-[.2em]" style={{ color: LIME }}>CONFIRM OFFICIAL EVENT</p>
            <h3 className="mt-2 text-2xl font-black">{confirm.event.label}</h3>
            <p className="mt-2 text-sm text-white/70">{confirm.event.pair ? <>On: <b>{confirm.player.display_name}</b> · Off: <b>{confirm.other.display_name}</b></> : <><b>#{confirm.player?.jersey_number ?? "-"} {confirm.player?.display_name}</b></>} · {teamName(confirm.team)} · {fmtClock(clock.totalSeconds)}</p>
            <p className="mt-2 text-xs text-white/40">This updates the official match record{["goal", "own_goal", "penalty_goal"].includes(confirm.event.type) ? " and the score" : ""}.</p>
            {ASSIST_TYPES.includes(confirm.event.type) && (
              <div className="mt-3 text-left">
                <p className="mb-1.5 text-[11px] font-black uppercase tracking-widest text-white/50">Assist</p>
                <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
                  <button type="button" aria-pressed={!confirm.assister} onClick={() => setConfirm((c) => ({ ...c, assister: null }))} className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${!confirm.assister ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/15"}`}>No assist</button>
                  {players.filter((p) => p.team_id === confirm.team && (p.tournament_player_id || p.id) !== (confirm.player?.tournament_player_id || confirm.player?.id)).sort((a, b) => Number(!!b.onPitch) - Number(!!a.onPitch) || (a.jersey_number ?? 99) - (b.jersey_number ?? 99)).map((p) => {
                    const on = confirm.assister && (confirm.assister.tournament_player_id || confirm.assister.id) === (p.tournament_player_id || p.id);
                    return <button key={p.tournament_player_id || p.id} type="button" aria-pressed={!!on} onClick={() => setConfirm((c) => ({ ...c, assister: p }))} className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${on ? "border-[#BFFE00] bg-[#BFFE00] text-black" : p.onPitch ? "border-white/15" : "border-white/5 text-white/40"}`}>#{p.jersey_number ?? "–"} {p.display_name}</button>;
                  })}
                </div>
              </div>
            )}
            {CARD_REASONS[confirm.event.type] && (
              <div className="mt-3 text-left">
                <p className="mb-1.5 text-[11px] font-black uppercase tracking-widest text-white/50">Reason (for the referee report)</p>
                <div className="flex flex-wrap gap-1.5">{CARD_REASONS[confirm.event.type].map((r) => <button key={r} type="button" aria-pressed={confirm.reason === r} onClick={() => setConfirm((c) => ({ ...c, reason: c.reason === r ? null : r }))} className={`min-h-9 rounded-full border px-3 text-xs font-bold ${confirm.reason === r ? "border-amber-300 bg-amber-300 text-black" : "border-white/15 text-white/70"}`}>{r}</button>)}</div>
              </div>
            )}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => { setConfirm(null); setSubOff(null); }} className="min-h-11 flex-1 rounded-xl border border-white/15 font-bold">Cancel</button>
              <button type="button" onClick={() => { const c = confirm; setConfirm(null); capture(c); }} className="min-h-11 flex-1 rounded-xl font-black text-black" style={{ background: LIME }}><Flag className="mr-1 inline h-4 w-4" />Record</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PossButton({ active, onClick, label, away }) {
  return <button type="button" onClick={onClick} aria-pressed={active} className={`min-h-11 min-w-0 truncate rounded-xl border px-3 text-sm font-black ${active ? (away ? "border-sky-400 bg-sky-400 text-black" : "border-transparent text-black") : "border-white/15 text-white/70"}`} style={active && !away ? { background: LIME } : undefined}>{active ? "● " : ""}{label}</button>;
}

function Zones({ zone, setZone }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.025] p-3">
      <div className="mb-2 flex items-center justify-between"><p className="text-[10px] font-black uppercase tracking-[.2em] text-white/40">Pitch zone (optional)</p><p className="text-[10px] text-white/40">Home attacks →</p></div>
      <div className="relative grid grid-cols-6 overflow-hidden rounded-xl border-2 border-white/30 bg-gradient-to-r from-emerald-800 to-emerald-700">
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/40" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40" />
        {ZONES.map((z) => <button key={z.id} type="button" onClick={() => setZone(zone?.id === z.id ? null : z)} className={`relative h-12 border border-white/10 text-xs font-black ${zone?.id === z.id ? "text-black" : "text-white/80 hover:bg-white/10"}`} style={zone?.id === z.id ? { background: LIME } : undefined}>{z.id}</button>)}
      </div>
    </div>
  );
}

function Squad({ title, badge, away, players, filter, setFilter, onPlayer, armed, subOff, onTeam, hasBall }) {
  const shown = players.filter((p) => `${p.jersey_number ?? ""} ${p.display_name}`.toLowerCase().includes(filter.toLowerCase()));
  const onPitch = shown.filter((p) => p.onPitch), bench = shown.filter((p) => !p.onPitch);
  const row = (p) => {
    const offPicked = subOff && (subOff.tournament_player_id || subOff.id) === (p.tournament_player_id || p.id);
    return <button key={p.tournament_player_id || p.id} type="button" onClick={() => onPlayer(p)} className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-left ${offPicked ? "border-amber-300 bg-amber-300/15" : "border-white/8 hover:border-white/25 hover:bg-white/[.04]"} ${armed && !armed.team ? "" : "opacity-80"}`}>
      <span className="w-8 text-center font-mono text-lg font-black">{p.jersey_number ?? "-"}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{p.display_name}</span><span className="block text-[11px] text-white/40">{p.is_goalkeeper ? "Goalkeeper" : p.position || (p.onPitch ? "On pitch" : "Bench")}{p.registered_jersey_number != null && p.jersey_number != null && p.registered_jersey_number !== p.jersey_number && <span className="text-amber-300"> · reg. #{p.registered_jersey_number}</span>}</span></span>
    </button>;
  };
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[.025] p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0"><p className="truncate font-black">{title}</p><p className="text-[11px] text-white/40">{hasBall ? "In possession" : " "}</p></div>
        <button type="button" onClick={onTeam} disabled={!armed?.team} className={`min-h-9 rounded-full px-3 text-[11px] font-black ${armed?.team ? "text-black" : "bg-white/10 text-white/50"}`} style={armed?.team ? { background: away ? "#38bdf8" : LIME } : undefined}>{armed?.team ? `${armed.label} · ${badge}` : badge}</button>
      </div>
      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search number or name" className="mb-3 min-h-11 w-full rounded-xl border border-white/10 bg-transparent px-3 text-sm outline-none" />
      <p className="mb-1 text-[10px] font-black uppercase tracking-[.2em] text-white/40">On the pitch ({onPitch.length})</p>
      <div className="space-y-1.5">{onPitch.map(row)}</div>
      {bench.length > 0 && <><p className="mb-1 mt-4 text-[10px] font-black uppercase tracking-[.2em] text-white/40">Bench ({bench.length})</p><div className="space-y-1.5">{bench.map(row)}</div></>}
      {!players.length && <p className="text-sm text-white/40">No players found for this team.</p>}
    </section>
  );
}

function StatRow({ label, home, away, suffix = "" }) {
  const h = Number(home) || 0, a = Number(away) || 0, total = h + a;
  const hw = total ? (h / total) * 100 : 50;
  return (
    <div className="border-t border-white/5 py-2">
      <div className="flex items-center justify-between text-sm"><b className="tabular-nums">{h}{suffix}</b><span className="text-xs text-white/50">{label}</span><b className="tabular-nums">{a}{suffix}</b></div>
      <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-white/10"><div style={{ width: `${hw}%`, background: LIME }} /><div className="flex-1 bg-sky-400/70" /></div>
    </div>
  );
}

// Man of the Match: pick from players who took part; the rating engine's recommendation is highlighted.
function MotmPicker({ match, players, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [team, setTeam] = useState(match.home_team_id);
  const { data: rec } = useQuery({ queryKey: ["motm-rec", match.id], queryFn: () => getMotmRecommendation(match.id) });
  const list = players.filter((p) => p.team_id === team);
  const pick = async (p) => {
    const id = p.tournament_player_id || p.player_id || p.id;
    setBusy(true);
    try { await confirmMotm(match.id, id, "Selected on SKOR Match Desk"); toast.success(`${p.display_name} is Man of the Match`); onSaved(); }
    catch (e) { toast.error(/did not appear/i.test(e.message || "") ? `${p.display_name} has no recorded appearance in this match yet.` : e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Man of the Match">
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-[#111820] p-5 sm:max-w-md sm:rounded-3xl">
        <p className="text-[10px] font-black tracking-[.2em] text-amber-200">MAN OF THE MATCH</p>
        <h3 className="mt-1 text-xl font-black">{match.man_of_match_name ? `Current: ${match.man_of_match_name}` : "Choose the player"}</h3>
        <div className="mt-3 grid grid-cols-2 gap-2">{[match.home_team_id, match.away_team_id].map((id) => (
          <button key={id} type="button" onClick={() => setTeam(id)} aria-pressed={team === id} className={`min-h-11 truncate rounded-xl border px-3 text-sm font-bold ${team === id ? "border-amber-300 bg-amber-300 text-black" : "border-white/15 text-white/70"}`}>{id === match.home_team_id ? match.home_team_name : match.away_team_name}</button>
        ))}</div>
        <ul className="mt-3 divide-y divide-white/5">{list.map((p) => {
          const id = p.tournament_player_id || p.player_id || p.id;
          const recommended = rec?.recommended_player_id && rec.recommended_player_id === id;
          return (
            <li key={id}><button type="button" disabled={busy} onClick={() => pick(p)} className="flex min-h-12 w-full items-center gap-3 px-1 text-left hover:bg-white/5 disabled:opacity-50">
              <span className="w-8 text-center font-mono font-black">{p.jersey_number ?? "–"}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{p.display_name}</span>
              {recommended && <span className="rounded-full bg-amber-300/15 px-2 py-0.5 text-[10px] font-black text-amber-200">Top rated {rec.recommended_rating ? Number(rec.recommended_rating).toFixed(1) : ""}</span>}
            </button></li>
          );
        })}</ul>
        {!list.length && <p className="py-4 text-sm text-white/50">No players listed for this team.</p>}
        <button type="button" onClick={onClose} className="mt-4 min-h-11 w-full rounded-xl border border-white/15 font-bold">Close</button>
      </div>
    </div>
  );
}


/** Teams in this match with no starting lineup, plus the competition's side size and lineup rule. */
async function teamsWithoutLineup(match) {
  if (!match?.id || match.waug_event_id) return { teams: [], side: 11 };
  const [{ data: lp }, { data: t }] = await Promise.all([
    supabase.from("match_lineup_players").select("team_id").eq("match_id", match.id).or("is_starting.eq.true,subbed_in_minute.not.is.null").limit(200),
    match.tournament_id ? supabase.from("tournaments").select("players_on_field,matchday_lineup_rules").eq("id", match.tournament_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (/walkover|forfeit/i.test(match.result_type || "")) return { teams: [], side: 11 };
  const has = new Set((lp || []).map((r) => r.team_id));
  const teams = [[match.home_team_id, match.home_team_name], [match.away_team_id, match.away_team_name]].filter(([id]) => id && !has.has(id)).map(([id, name]) => ({ id, name }));
  return { teams, side: Number(t?.players_on_field) || 11, requiredRule: String(t?.matchday_lineup_rules?.require_lineup_to_complete) === "true" };
}
