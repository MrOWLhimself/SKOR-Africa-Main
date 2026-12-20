import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Flag, Loader2, Pause, Play, Printer, RotateCcw, Trash2, Tv, Undo2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { canScoreMatch } from "@/hooks/useCanScoreMatch";
import { submittedStarters } from "@/lib/submittedLineup";
import { buildBox, fmtClock, is3x3, minutesRows, periodLabel, shotValues, shotZone } from "@/lib/basketballBox";
import FibaBoxScore from "@/components/basketball/FibaBoxScore";

const BroadcastPanel = React.lazy(() => import("@/components/matchdesk/BroadcastPanel"));

const LIME = "#BFFE00";
const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || "Could not save");
  return data;
}

const ACTIONS = [
  { k: "2m", label: "2PT", sv: "label2", sub: "made", type: "shot_2", made: true, tone: "good" },
  { k: "2x", label: "2PT", sv: "label2", sub: "missed", type: "shot_2", made: false, tone: "bad" },
  { k: "3m", label: "3PT", sv: "label3", sub: "made", type: "shot_3", made: true, tone: "good" },
  { k: "3x", label: "3PT", sv: "label3", sub: "missed", type: "shot_3", made: false, tone: "bad" },
  { k: "fm", label: "FT", sub: "made", type: "ft", made: true, tone: "good" },
  { k: "fx", label: "FT", sub: "missed", type: "ft", made: false, tone: "bad" },
  { k: "or", label: "OREB", sub: "off. rebound", type: "reb_off", tone: "info", team: true },
  { k: "dr", label: "DREB", sub: "def. rebound", type: "reb_def", tone: "info", team: true },
  { k: "st", label: "STL", sub: "steal", type: "steal", tone: "info" },
  { k: "bk", label: "BLK", sub: "block", type: "block", tone: "info" },
  { k: "to", label: "TO", sub: "turnover", type: "turnover", tone: "warn", team: true },
  { k: "pf", label: "FOUL", sub: "foul", type: "foul", tone: "warn" },
];
const TONE = {
  good: "border-emerald-400/40 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/20",
  bad: "border-rose-400/40 bg-rose-400/10 text-rose-100 hover:bg-rose-400/20",
  warn: "border-amber-300/40 bg-amber-300/10 text-amber-100 hover:bg-amber-300/20",
  info: "border-sky-400/40 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20",
};
const FOULS = [["personal", "Personal"], ["shooting", "Shooting"], ["offensive", "Offensive"], ["technical", "Technical"], ["unsportsmanlike", "Unsportsmanlike"], ["disqualifying", "Disqualifying"]];
const TYPE_LABEL = { shot_2: "2PT", shot_3: "3PT", ft: "FT", reb_off: "Offensive rebound", reb_def: "Defensive rebound", steal: "Steal", block: "Block", turnover: "Turnover", foul: "Foul", sub: "Substitution", timeout: "Timeout", lineup: "Five on court", two_point_made: "2PT", three_point_made: "3PT", free_throw_made: "FT" };

/** Live clock from the server state, ticking locally. */
function useGameClock(clock) {
  const base = useRef({ seconds: 0, at: Date.now(), running: false });
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!clock) return;
    base.current = { seconds: Number(clock.seconds ?? 0), at: Date.now(), running: !!clock.running };
    setTick((t) => t + 1);
  }, [clock?.seconds, clock?.running, clock?.server_now]);
  useEffect(() => {
    if (!clock?.running) return undefined;
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [clock?.running]);
  const b = base.current;
  const secs = b.running ? Math.max(0, b.seconds - (Date.now() - b.at) / 1000) : b.seconds;
  return { seconds: secs, whole: Math.ceil(secs - 0.001), running: b.running && secs > 0, period: clock?.period || 1 };
}

function Chip({ active, onClick, children, tone = "", className = "" }) {
  return <button type="button" onClick={onClick} className={`min-h-11 rounded-xl border px-3 text-sm font-bold transition ${active ? "border-[#BFFE00] bg-[#BFFE00] text-black" : `border-white/15 bg-white/[.04] text-white hover:bg-white/10 ${tone}`} ${className}`}>{children}</button>;
}

function Court({ onPick, marks = [] }) {
  const ref = useRef(null);
  const tap = (e) => {
    const r = ref.current.getBoundingClientRect();
    onPick(Math.round(((e.clientX - r.left) / r.width) * 1000) / 10, Math.round(((e.clientY - r.top) / r.height) * 1000) / 10);
  };
  // 28 x 15 m court drawn in a 280 x 150 box
  return (
    <svg ref={ref} viewBox="0 0 280 150" onClick={tap} className="w-full cursor-crosshair rounded-xl bg-[#3a2a17]" role="img" aria-label="Tap where the shot was taken">
      <g fill="none" stroke="rgba(255,255,255,.65)" strokeWidth="1">
        <rect x="1" y="1" width="278" height="148" />
        <line x1="140" y1="1" x2="140" y2="149" /><circle cx="140" cy="75" r="18" />
        {[0, 1].map((s) => {
          const bx = s ? 264.25 : 15.75, dir = s ? -1 : 1, base = s ? 279 : 1;
          return (
            <g key={s}>
              <rect x={s ? 221 : 1} y="50.5" width="58" height="49" />
              <circle cx={s ? 221 : 59} cy="75" r="18" />
              <line x1={base} y1="9" x2={base + dir * 29.9} y2="9" /><line x1={base} y1="141" x2={base + dir * 29.9} y2="141" />
              <path d={`M ${base + dir * 29.9} 9 A 67.5 67.5 0 0 ${s ? 0 : 1} ${base + dir * 29.9} 141`} />
              <circle cx={bx} cy="75" r="2.3" stroke="#f97316" />
            </g>
          );
        })}
      </g>
      {marks.map((m, i) => <circle key={i} cx={m.x * 2.8} cy={m.y * 1.5} r="2.6" fill={m.made ? "#34d399" : "transparent"} stroke={m.made ? "#34d399" : "#fb7185"} strokeWidth="1.2" />)}
    </svg>
  );
}

function Sheet({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d1410] p-4 text-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3"><h3 className="text-lg font-black">{title}</h3><button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full bg-white/10"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

const INFO_FIELDS = [["game_no", "Game number"], ["crew_chief", "Crew chief"], ["umpire_1", "Umpire 1"], ["umpire_2", "Umpire 2"], ["commissioner", "Commissioner"], ["scorer", "Scorer"], ["assistant_scorer", "Assistant scorer"], ["timekeeper", "Timekeeper"], ["shot_clock_operator", "Shot clock operator"]];

/** Report details: game number, crew, table officials, coaches and captains. */
function GameInfo({ feed, players, onSaved, onClose }) {
  const m = feed.match;
  const [v, setV] = useState(() => ({ ...feed.info, home: { ...(feed.info?.home || {}) }, away: { ...(feed.info?.away || {}) } }));
  const [busy, setBusy] = useState(false);
  const input = "mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-base text-white";
  const save = async () => {
    setBusy(true);
    try { onSaved(await rpc("skor_bbx_game_info", { p_match_id: m.id, p_info: v })); toast.success("Game details saved"); onClose(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Game details for the report" onClose={onClose}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {INFO_FIELDS.map(([k, l]) => <label key={k} className="text-xs font-bold text-white/60">{l}<input value={v[k] || ""} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} className={input} /></label>)}
      </div>
      {["home", "away"].map((s) => (
        <div key={s} className="mt-4 border-t border-white/10 pt-3">
          <p className="mb-2 text-sm font-black">{s === "home" ? m.home_team_name : m.away_team_name}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="text-xs font-bold text-white/60">Coach<input value={v[s].coach || ""} onChange={(e) => setV((x) => ({ ...x, [s]: { ...x[s], coach: e.target.value } }))} className={input} /></label>
            <label className="text-xs font-bold text-white/60">Assistant coach(es)<input value={v[s].assistants || ""} onChange={(e) => setV((x) => ({ ...x, [s]: { ...x[s], assistants: e.target.value } }))} className={input} /></label>
            <label className="text-xs font-bold text-white/60">Captain
              <select value={v[s].captain_id || ""} onChange={(e) => setV((x) => ({ ...x, [s]: { ...x[s], captain_id: e.target.value || null } }))} className={input}>
                <option value="">Not set</option>
                {players.filter((p) => p.team_id === (s === "home" ? m.home_team_id : m.away_team_id)).map((p) => <option key={p.id} value={p.id}>{p.shirt != null ? `#${p.shirt} ` : ""}{p.name}</option>)}
              </select>
            </label>
          </div>
        </div>
      ))}
      <button type="button" disabled={busy} onClick={save} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-black text-black disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save details</button>
    </Sheet>
  );
}

function Setup({ feed, players, onSaved, side = null, onClose }) {
  const m = feed.match;
  const box = useMemo(() => buildBox(feed), [feed]);
  const x3 = is3x3(feed.match?.sport);
  const ON = x3 ? 3 : 5;
  const [cfg, setCfg] = useState(x3 && !feed.config.started ? { quarters: 1, quarter_minutes: 10, ot_minutes: 5, fouls_to_bonus: 7 } : { quarters: feed.config.quarters, quarter_minutes: feed.config.quarter_minutes, ot_minutes: feed.config.ot_minutes, fouls_to_bonus: feed.config.fouls_to_bonus });
  const [five, setFive] = useState({ home: box.onCourt.home, away: box.onCourt.away });
  const [busy, setBusy] = useState(false);
  const [fromClub, setFromClub] = useState(false);
  // Starting five from the lineups the clubs submitted, when nothing is on court yet.
  useEffect(() => {
    if (side || box.onCourt.home.length || box.onCourt.away.length) return;
    let on = true;
    Promise.all([submittedStarters(m.id, m.home_team_id), submittedStarters(m.id, m.away_team_id)]).then(([h, a]) => {
      if (!on || (!h.length && !a.length)) return;
      setFive({ home: h.slice(0, ON), away: a.slice(0, ON) }); setFromClub(true);
    });
    return () => { on = false; };
  }, []);
  const sides = side ? [side] : ["home", "away"];
  const toggle = (s, id) => setFive((f) => ({ ...f, [s]: f[s].includes(id) ? f[s].filter((x) => x !== id) : f[s].length >= ON ? f[s] : [...f[s], id] }));
  const save = async () => {
    if (!side && (five.home.length !== ON || five.away.length !== ON)) { toast.error(`Choose ${ON} starters for each team`); return; }
    setBusy(true);
    try {
      const data = await rpc("skor_bbx_setup", { p_match_id: m.id, p_config: side ? {} : cfg, p_home_five: sides.includes("home") ? five.home : null, p_away_five: sides.includes("away") ? five.away : null });
      onSaved(data); onClose?.();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const body = (
    <div className="space-y-4">
      {!side && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[["quarters", "Quarters"], ["quarter_minutes", "Minutes per quarter"], ["ot_minutes", "Overtime minutes"], ["fouls_to_bonus", "Team foul that gives free throws"]].map(([k, l]) => (
            <label key={k} className="text-xs font-bold text-white/60">{l}<input type="number" min="1" max="20" value={cfg[k]} onChange={(e) => setCfg((c) => ({ ...c, [k]: Number(e.target.value) }))} className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-base text-white" /></label>
          ))}
        </div>
      )}
      {fromClub && <p className="rounded-xl border border-[#BFFE00]/30 bg-[#BFFE00]/10 p-2 text-xs text-[#BFFE00]">Starting fives pre-filled from the lineups the clubs submitted.</p>}
      {sides.map((s) => {
        const teamId = s === "home" ? m.home_team_id : m.away_team_id;
        const squad = players.filter((p) => p.team_id === teamId);
        return (
          <div key={s}>
            <p className="mb-2 text-sm font-black">{s === "home" ? m.home_team_name : m.away_team_name} <span className="text-white/50">· {five[s].length}/{ON} on court</span></p>
            {squad.length ? <div className="flex flex-wrap gap-2">{squad.map((p) => <Chip key={p.id} active={five[s].includes(p.id)} onClick={() => toggle(s, p.id)}>{p.shirt != null ? `#${p.shirt} ` : ""}{p.name}</Chip>)}</div>
              : <p className="text-sm text-amber-200">No registered players for this team. Add the squad first.</p>}
          </div>
        );
      })}
      <button type="button" disabled={busy} onClick={save} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] px-5 font-black text-black disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{side ? "Save five on court" : "Start the stat console"}</button>
    </div>
  );
  if (side) return <Sheet title="Change five on court" onClose={onClose}>{body}</Sheet>;
  return (
    <div className="mx-auto max-w-3xl rounded-3xl border border-white/10 bg-white/[.03] p-5">
      <p className="text-[10px] font-black tracking-[.25em]" style={{ color: LIME }}>SET UP THE GAME</p>
      <h2 className="mt-1 text-2xl font-black">Format and starting five</h2>
      <p className="mb-4 mt-1 text-sm text-white/50">Starters get the * in the box score. You can change the five at any time. Add the crew chief, umpires, coaches and captains with “Details” at the top (for the report).</p>
      {body}
    </div>
  );
}

/**
 * Advanced basketball stat console (Match Desk). Every action is saved with the game clock;
 * the FIBA box score, minutes, +/- and team stats come from replaying the log (src/lib/basketballBox.js).
 */
export default function BasketballStatDesk({ matchId, backTo = "/admin/match-desk" }) {
  const qc = useQueryClient();
  const key = ["bbx-feed", matchId];
  const [busy, setBusy] = useState(false);
  const { data: feed, error, isLoading } = useQuery({ queryKey: key, queryFn: () => rpc("skor_bbx_feed", { p_match_id: matchId }), refetchInterval: busy ? false : 4000 });
  const { data: canScore } = useQuery({ queryKey: ["bbx-can", matchId, feed?.match?.tournament_id], enabled: !!feed?.match, queryFn: () => canScoreMatch({ id: matchId, tournament_id: feed.match.tournament_id }), staleTime: 300000 });
  const clock = useGameClock(feed?.clock);
  const [tab, setTab] = useState("console");
  const [sel, setSel] = useState(null); // {side, id}
  const [armed, setArmed] = useState(null);
  const [flow, setFlow] = useState(null); // follow-up sheet state
  const [fastBreak, setFastBreak] = useState(false);
  const [chart, setChart] = useState(() => { try { return localStorage.getItem("skor-bbx-chart") === "on"; } catch { return false; } });
  const [changeFive, setChangeFive] = useState(null);
  const [showInfo, setShowInfo] = useState(false);
  const [showCast, setShowCast] = useState(false);
  const lock = useRef(false);
  useEffect(() => { try { localStorage.setItem("skor-bbx-chart", chart ? "on" : "off"); } catch { /* storage unavailable */ } }, [chart]);

  const players = feed?.players || [];
  const pById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const m = feed?.match;
  const secBucket = Math.floor(clock.seconds / 5);
  const box = useMemo(() => (feed ? buildBox(feed, { nowPeriod: clock.period, nowClock: clock.seconds }) : null), [feed, secBucket, clock.period]);
  const done = /completed/i.test(m?.status || "");
  const SV = shotValues(m?.sport);
  const tl = (t) => (t === "shot_2" || t === "two_point_made" ? SV.label2 : t === "shot_3" || t === "three_point_made" ? SV.label3 : TYPE_LABEL[t] || t);
  const started = (feed?.events || []).some((e) => e.type === "lineup");
  const teamId = (s) => (s === "home" ? m.home_team_id : m.away_team_id);
  const other = (s) => (s === "home" ? "away" : "home");
  const name = (id) => { const p = pById.get(id); return p ? `${p.shirt != null ? `#${p.shirt} ` : ""}${p.name}` : "Player"; };
  const onCourt = (s) => box?.onCourt[s] || [];
  const bench = (s) => players.filter((p) => p.team_id === teamId(s) && !onCourt(s).includes(p.id));

  const apply = useCallback((data) => { if (data) qc.setQueryData(key, data); }, [qc, matchId]);
  const saveMinutes = useCallback(async (f) => {
    try { const b = buildBox(f || feed, { nowPeriod: clock.period, nowClock: clock.seconds }); await rpc("skor_bbx_save_minutes", { p_match_id: matchId, p_rows: minutesRows(b) }); } catch { /* best effort */ }
  }, [feed, clock.period, clock.seconds, matchId]);

  async function send(list) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      let data = null;
      for (const p of list) data = await rpc("skor_bbx_record", { p_match_id: matchId, p: { clock: clock.whole, client_id: uuid(), ...p } });
      apply(data);
      const first = list[0];
      toast.success(`${tl(first.type)}${first.made === true ? " made" : first.made === false ? " missed" : ""}${first.player_id ? ` · ${name(first.player_id)}` : ""} · ${fmtClock(clock.whole)}`);
      setSel(null); setArmed(null); setFlow(null); setFastBreak(false);
    } catch (e) { toast.error(e.message); } finally { lock.current = false; setBusy(false); }
  }

  async function clockDo(action, seconds) {
    setBusy(true);
    try {
      if (action === "next" || action === "full_time") await saveMinutes();
      const data = await rpc("skor_bbx_clock", { p_match_id: matchId, p_action: action, p_seconds: seconds ?? null });
      apply(data);
      if (action === "full_time") { await saveMinutes(data); toast.success("Full time. Box score saved."); }
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }

  // Save minutes regularly while the clock runs (for the public box score and leaders).
  useEffect(() => {
    if (!clock.running) return undefined;
    const id = setInterval(() => saveMinutes(), 90000);
    return () => clearInterval(id);
  }, [clock.running, saveMinutes]);

  // Space = start / stop the clock (laptop scorers).
  useEffect(() => {
    const onKey = (e) => {
      if (e.code !== "Space" || /input|textarea|select/i.test(e.target?.tagName || "") || flow || done) return;
      e.preventDefault(); clockDo(clock.running ? "stop" : "start");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function remove(ev) {
    if (!window.confirm(`Delete ${tl(ev.type) || ev.type}${ev.player_id ? ` · ${name(ev.player_id)}` : ""}?`)) return;
    setBusy(true);
    try { apply(await rpc("skor_bbx_delete", { p_match_id: matchId, p_event_id: ev.id })); toast.success("Removed"); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }
  const lastAction = [...(feed?.events || [])].reverse().find((e) => e.type !== "lineup");

  // Action flow
  function start(action, who) {
    const s = who?.side;
    if (!who && (action.team || action.type === "timeout")) { setFlow({ kind: "side", action }); return; }
    if (!who) { setArmed(action); setSel(null); return; }
    const base = { type: action.type, side: s, player_id: who.id || null, made: action.made };
    if (["shot_2", "shot_3"].includes(action.type)) {
      const tags = fastBreak ? ["fast_break"] : [];
      if (chart) { setFlow({ kind: "loc", base: { ...base, tags } }); return; }
      setFlow({ kind: action.made ? "made" : "missed", base: { ...base, tags } });
      return;
    }
    if (action.type === "ft") { if (action.made) send([base]); else setFlow({ kind: "missed", base }); return; }
    if (action.type === "foul") { setFlow({ kind: "foul", base: { ...base, foul_type: "personal" } }); return; }
    if (action.type === "steal") { setFlow({ kind: "steal", base }); return; }
    send([base]);
  }
  function tapPlayer(side, id) {
    if (done) return;
    if (armed) { start(armed, { side, id }); return; }
    setSel((cur) => (cur?.id === id ? null : { side, id }));
  }
  function tapAction(a) { if (done) return; if (sel) start(a, sel); else start(a, null); }

  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#080d0a] text-white/50"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (error || !feed) {
    const missing = /could not find the function|skor_bbx_feed/i.test(error?.message || "");
    return <div className="min-h-screen bg-[#080d0a] p-8 text-white"><Link to={backTo} className="inline-flex items-center gap-2 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />Back</Link><p className="mt-6 max-w-xl text-white/70">{missing ? "The basketball stat console is not installed on the database yet. Run SKOR-run-in-supabase-sql-editor.sql in the Supabase SQL editor, then reload." : error?.message || "Match not found."}</p></div>;
  }
  if (canScore === false) return <div className="min-h-screen bg-[#080d0a] p-8 text-white"><Link to={backTo} className="inline-flex items-center gap-2 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />Back</Link><p className="mt-6 text-white/70">Only the organiser or a match official can use the stat console for this game.</p></div>;

  const P = clock.period, Q = feed.config.quarters;
  const x3 = is3x3(m.sport);
  const sideBlock = (s) => {
    const fouls = box.teamFouls[s];
    return (
      <div className={`flex min-w-0 flex-1 items-center gap-3 ${s === "away" ? "flex-row-reverse text-right" : ""}`}>
        <div className="min-w-0">
          <p className="truncate text-sm font-black sm:text-base">{s === "home" ? m.home_team_name : m.away_team_name}</p>
          <div className={`mt-1 flex items-center gap-1 ${s === "away" ? "justify-end" : ""}`} aria-label={`${fouls} team fouls`}>
            {Array.from({ length: Math.max(feed.config.fouls_to_bonus, fouls) }, (_, i) => <span key={i} className={`h-2 w-2 rounded-full ${i < fouls ? "bg-amber-300" : "bg-white/15"}`} />)}
            {box.penalty[s] && <span className="ml-1 rounded bg-amber-300 px-1.5 text-[9px] font-black text-black">PENALTY</span>}
          </div>
        </div>
        <span className="font-heading text-5xl tabular-nums sm:text-6xl">{box.score[s]}</span>
      </div>
    );
  };

  const teamPanel = (s, compact = false) => (
    <div className={`min-w-0 rounded-2xl border border-white/10 bg-white/[.02] ${compact ? "p-1.5" : "p-2 sm:p-3"}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className={`truncate text-xs font-black uppercase tracking-widest ${s === "home" ? "text-[#BFFE00]" : "text-sky-300"}`}>On court</p>
        {!done && <button type="button" onClick={() => setChangeFive(s)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-white/10 px-2 text-[11px] font-bold text-white/70"><Users className="h-3.5 w-3.5" />Five</button>}
      </div>
      <div className="grid min-w-0 gap-1.5">
        {onCourt(s).map((id) => {
          const p = pById.get(id), r = box.teams[s].rows.find((x) => x.id === id);
          const active = sel?.id === id;
          return (
            <button key={id} type="button" onClick={() => tapPlayer(s, id)} className={`flex w-full min-w-0 overflow-hidden ${compact ? "min-h-12 gap-1.5 px-1.5" : "min-h-14 gap-2 px-2"} items-center rounded-xl border text-left transition ${active ? "border-[#BFFE00] bg-[#BFFE00]/15" : armed ? "border-[#BFFE00]/50 bg-white/[.05] animate-pulse" : "border-white/10 bg-white/[.04] hover:bg-white/10"}`}>
              <span className={`grid ${compact ? "h-9 w-9 text-lg" : "h-10 w-10 text-xl"} shrink-0 place-items-center rounded-lg font-heading ${s === "home" ? "bg-[#BFFE00] text-black" : "bg-sky-400 text-black"}`}>{p?.shirt ?? "–"}</span>
              <span className="min-w-0 flex-1"><span className={`block truncate font-bold ${compact ? "text-xs" : "text-sm"}`}>{p?.name || "Player"}</span><span className="block text-[11px] text-white/50 tabular-nums">{compact ? `${r?.pts || 0} pts` : `${r?.pts || 0} pts · ${r?.reb || 0} reb · ${r?.ast || 0} ast`}</span></span>
              <span className={`shrink-0 rounded-md px-1 py-0.5 text-[11px] font-black tabular-nums ${(r?.pf || 0) >= 4 ? "bg-rose-500 text-white" : "bg-white/10 text-white/70"}`}>F{r?.pf || 0}</span>
            </button>
          );
        })}
        {!onCourt(s).length && <p className="p-2 text-xs text-white/40">No five on court. Tap “Five”.</p>}
      </div>
      {!done && <button type="button" onClick={() => setFlow({ kind: "sub", side: s, out: null, in: null })} className="mt-2 min-h-10 w-full rounded-xl border border-white/10 text-xs font-black uppercase tracking-widest text-white/70 hover:bg-white/5">{compact ? "Sub" : "Substitution"}</button>}
    </div>
  );

  const sideChips = (s, onPick, exclude = []) => onCourt(s).filter((id) => !exclude.includes(id)).map((id) => <Chip key={id} onClick={() => onPick(id)}>{name(id)}</Chip>);

  return (
    <div className="min-h-screen bg-[#080d0a] pb-24 text-white">
      <div className="sticky top-0 z-40 border-b border-white/10 bg-[#080d0a]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2">
          <Link to={backTo} className="inline-flex min-h-10 items-center gap-1 text-sm text-white/60"><ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Match Desk</span></Link>
          <p className="hidden truncate text-[10px] font-black tracking-[.25em] md:block" style={{ color: LIME }}>SKOR MATCH DESK · BASKETBALL STATS</p>
          <div className="flex gap-1"><button type="button" onClick={() => setShowCast(true)} className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-[#BFFE00]/40 px-2.5 text-xs font-bold text-[#BFFE00]"><Tv className="h-3.5 w-3.5" />Cast</button><button type="button" onClick={() => setShowInfo(true)} className="min-h-9 whitespace-nowrap rounded-lg border border-white/15 px-2.5 text-xs font-bold text-white/80">Details</button>{[["console", "Console"], ["box", "Box score"], ["log", "Log"]].map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-9 whitespace-nowrap rounded-lg px-2.5 text-xs font-bold ${tab === k ? "bg-white text-black" : "text-white/60"}`}>{l}</button>)}</div>
        </div>
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 pb-3">
          {sideBlock("home")}
          <div className="flex shrink-0 flex-col items-center">
            <span className="text-[10px] font-black uppercase tracking-widest text-white/50">{done ? "Final" : periodLabel(P, Q)}</span>
            <button type="button" disabled={done || busy || !started} onClick={() => clockDo(clock.running ? "stop" : "start")} className={`mt-0.5 inline-flex items-center gap-2 rounded-xl px-3 py-1 font-heading text-3xl tabular-nums sm:text-4xl ${clock.running ? "bg-emerald-500/15 text-emerald-300" : "bg-white/5 text-white"} disabled:opacity-60`} aria-label={clock.running ? "Stop clock" : "Start clock"}>
              {clock.running ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}{fmtClock(clock.whole)}
            </button>
            {!done && started && (
              <div className="mt-1 flex gap-1">
                <button type="button" onClick={() => clockDo("set", Math.max(0, clock.whole - 1))} className="h-7 rounded-md bg-white/5 px-2 text-xs">-1s</button>
                <button type="button" onClick={() => clockDo("set", clock.whole + 1)} className="h-7 rounded-md bg-white/5 px-2 text-xs">+1s</button>
                <button type="button" onClick={() => { const v = window.prompt("Time left (mm:ss)", fmtClock(clock.whole)); if (!v) return; const [mm, ss] = v.split(":").map(Number); if (Number.isFinite(mm)) clockDo("set", mm * 60 + (Number.isFinite(ss) ? ss : 0)); }} className="h-7 rounded-md bg-white/5 px-2 text-xs">Set</button>
              </div>
            )}
          </div>
          {sideBlock("away")}
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-3 pt-3">
        {!started ? <Setup feed={feed} players={players} onSaved={apply} /> : tab === "box" ? (
          <div className="rounded-2xl border border-white/10 bg-white/[.02] p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">FIBA box score</h2><Link to={`/basketball/box-score?id=${encodeURIComponent(matchId)}`} target="_blank" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/15 px-3 text-sm font-bold"><Printer className="h-4 w-4" />Print / PDF</Link></div>
            <FibaBoxScore box={box} />
          </div>
        ) : tab === "log" ? (
          <ol className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10">
            {[...feed.events].reverse().map((e) => {
              const s = e.team_id === m.home_team_id ? "home" : "away";
              const what = e.type === "lineup" ? `${(e.meta?.on || []).map(name).join(", ")}` : e.type === "sub" ? `In ${name(e.in_id)} · out ${name(e.out_id)}` : `${tl(e.type) || e.type}${e.made === true ? " made" : e.made === false ? " missed" : ""}${e.foul_type ? ` (${e.foul_type})` : ""}${e.player_id ? ` · ${name(e.player_id)}` : e.type !== "timeout" ? " · team" : ""}${e.assist_id ? ` · assist ${name(e.assist_id)}` : ""}${e.opp_id ? ` · ${e.type === "foul" ? "on" : "from"} ${name(e.opp_id)}` : ""}`;
              return (
                <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="w-16 shrink-0 text-[11px] tabular-nums text-white/40">{periodLabel(e.period || 1, Q)} {e.clock != null ? fmtClock(e.clock) : ""}</span>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${s === "home" ? "bg-[#BFFE00]" : "bg-sky-400"}`} />
                  <span className="min-w-0 flex-1 truncate text-sm">{what}</span>
                  {e.points > 0 && <b className="shrink-0">+{e.points}</b>}
                  {!done && <button type="button" onClick={() => remove(e)} aria-label="Delete" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-white/50 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>}
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)]">
            <div className="grid grid-cols-2 gap-2 lg:hidden">{teamPanel("home", true)}{teamPanel("away", true)}</div>
            <div className="hidden lg:block">{teamPanel("home")}</div>
            <div className="space-y-3">
              <div className="rounded-2xl border border-white/10 bg-white/[.02] p-3">
                <p className="mb-2 min-h-5 text-center text-xs text-white/60">{armed ? <>Tap the player for <b className="text-white">{armed.label} {armed.sub}</b> · <button type="button" className="underline" onClick={() => setArmed(null)}>cancel</button></> : sel ? <>Selected <b className="text-white">{name(sel.id)}</b> · choose the action</> : "Tap a player, then the action (or the action, then the player)"}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {ACTIONS.map((a0) => ({ ...a0, label: a0.sv ? SV[a0.sv] : a0.label })).map((a) => <button key={a.k} type="button" disabled={done || busy} onClick={() => tapAction(a)} className={`flex min-h-16 flex-col items-center justify-center rounded-2xl border font-black transition active:scale-[.97] disabled:opacity-40 ${TONE[a.tone]} ${armed?.k === a.k ? "ring-2 ring-[#BFFE00]" : ""}`}><span className="text-lg leading-none">{a.label}</span><span className="mt-1 text-[10px] font-bold uppercase opacity-80">{a.sub}</span></button>)}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Chip active={fastBreak} onClick={() => setFastBreak((v) => !v)}>Fast break</Chip>
                  <Chip active={chart} onClick={() => setChart((v) => !v)}>Shot chart</Chip>
                  <Chip onClick={() => setFlow({ kind: "side", action: { type: "foul", foul_type: "technical_coach", label: "Coach / bench technical" } })} className="ml-auto">Coach T</Chip>
                  <Chip onClick={() => setFlow({ kind: "side", action: { type: "timeout", label: "Timeout" } })}>Timeout</Chip>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy || !lastAction || done} onClick={() => remove(lastAction)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold disabled:opacity-40"><Undo2 className="h-4 w-4" />Undo last</button>
                {!done && <button type="button" disabled={busy} onClick={() => { if (window.confirm(`End ${periodLabel(P, Q)} and start ${periodLabel(P + 1, Q)}?`)) clockDo("next"); }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold"><ChevronRight className="h-4 w-4" />{P < Q ? `Start ${periodLabel(P + 1, Q)}` : "Start overtime"}</button>}
                {!done && P >= Q && <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Call full time: ${m.home_team_name} ${box.score.home} - ${box.score.away} ${m.away_team_name}?`)) clockDo("full_time"); }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black"><Flag className="h-4 w-4" />Full time</button>}
                {done && <button type="button" disabled={busy} onClick={() => clockDo("reopen")} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold"><RotateCcw className="h-4 w-4" />Reopen</button>}
                {busy && <Loader2 className="h-5 w-5 animate-spin self-center text-[#BFFE00]" />}
              </div>
              <div className="overflow-x-auto rounded-2xl border border-white/10 p-3">
                <table className="w-full text-center text-sm tabular-nums">
                  <thead><tr className="text-[10px] uppercase tracking-widest text-white/40"><th className="text-left">Team</th>{box.periods.map((p) => <th key={p.period}>{p.label}</th>)}<th>T</th></tr></thead>
                  <tbody>{["home", "away"].map((s) => <tr key={s}><td className="max-w-[120px] truncate text-left text-xs font-bold">{s === "home" ? m.home_team_name : m.away_team_name}</td>{box.periods.map((p) => <td key={p.period}>{p[s]}</td>)}<td className="font-black">{box.score[s]}</td></tr>)}</tbody>
                </table>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-white/60">
                  {["home", "away"].map((s) => { const t = box.teams[s].totals; return <p key={s}>FG {t.fgm}/{t.fga} · 3P {t.p3m}/{t.p3a} · FT {t.ftm}/{t.fta} · REB {t.reb} · TO {t.tov}</p>; })}
                </div>
              </div>
            </div>
            <div className="hidden lg:block">{teamPanel("away")}</div>
          </div>
        )}
      </div>

      {showCast && <React.Suspense fallback={null}><BroadcastPanel match={{ ...feed.match, id: matchId }} sport="basketball" onClose={() => setShowCast(false)} /></React.Suspense>}
      {showInfo && <GameInfo feed={feed} players={players} onSaved={apply} onClose={() => setShowInfo(false)} />}
      {changeFive && <Setup feed={feed} players={players} side={changeFive} onSaved={apply} onClose={() => setChangeFive(null)} />}

      {flow?.kind === "side" && (
        <Sheet title={`${flow.action.label || tl(flow.action.type)}: which team?`} onClose={() => setFlow(null)}>
          <div className="grid grid-cols-2 gap-2">{["home", "away"].map((s) => <Chip key={s} onClick={() => send([{ type: flow.action.type, side: s, ...(flow.action.foul_type ? { foul_type: flow.action.foul_type } : {}) }])}>{s === "home" ? m.home_team_name : m.away_team_name}</Chip>)}</div>
          {["turnover", "reb_off", "reb_def"].includes(flow.action.type) && <p className="mt-3 text-xs text-white/50">Recorded as a team {flow.action.type === "turnover" ? "turnover" : "rebound"}. To credit a player, tap the player first.</p>}
        </Sheet>
      )}

      {flow?.kind === "loc" && (
        <Sheet title="Where was the shot?" onClose={() => setFlow(null)}>
          <Court marks={feed.events.filter((e) => e.x != null).map((e) => ({ x: Number(e.x), y: Number(e.y), made: e.made }))}
            onPick={(x, y) => {
              const z = shotZone(x, y);
              const type = z.three ? "shot_3" : "shot_2";
              if (type !== flow.base.type) toast.message(z.three ? `Beyond the arc: recorded as ${SV.label3}` : `Inside the arc: recorded as ${SV.label2}`);
              const tags = [...(flow.base.tags || []), ...(z.paint ? ["paint"] : [])];
              setFlow({ kind: flow.base.made ? "made" : "missed", base: { ...flow.base, type, x, y, zone: z.zone, tags } });
            }} />
          <button type="button" onClick={() => setFlow({ kind: flow.base.made ? "made" : "missed", base: flow.base })} className="mt-3 min-h-11 w-full rounded-xl border border-white/15 text-sm font-bold">Skip location</button>
        </Sheet>
      )}

      {flow?.kind === "made" && (
        <Sheet title={`${tl(flow.base.type)} made · ${name(flow.base.player_id)} · assist?`} onClose={() => setFlow(null)}>
          <div className="flex flex-wrap gap-2">
            {sideChips(flow.base.side, (id) => send([{ ...flow.base, assist_id: id }]), [flow.base.player_id])}
            <Chip onClick={() => send([flow.base])} tone="border-white/30">No assist</Chip>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
            {[["fast_break", "Fast break"], ["paint", "In the paint"], ["and_one", "And-one (foul too)"]].map(([t, l]) => {
              const on = (flow.base.tags || []).includes(t);
              return <Chip key={t} active={on} onClick={() => setFlow((f) => ({ ...f, base: { ...f.base, tags: on ? f.base.tags.filter((x) => x !== t) : [...(f.base.tags || []), t] } }))}>{l}</Chip>;
            })}
          </div>
        </Sheet>
      )}

      {flow?.kind === "missed" && (
        <Sheet title={`${tl(flow.base.type)} missed · ${name(flow.base.player_id)} · rebound?`} onClose={() => setFlow(null)}>
          {flow.base.type !== "ft" && (
            <div className="mb-4">
              <p className="mb-2 text-xs font-black uppercase tracking-widest text-white/50">Blocked by (optional)</p>
              <div className="flex flex-wrap gap-2">{onCourt(other(flow.base.side)).map((id) => <Chip key={id} active={flow.block === id} onClick={() => setFlow((f) => ({ ...f, block: f.block === id ? null : id }))}>{name(id)}</Chip>)}</div>
            </div>
          )}
          {(() => {
            const extra = flow.block ? [{ type: "block", side: other(flow.base.side), player_id: flow.block }] : [];
            const reb = (s, id) => send([flow.base, ...extra, { type: s === flow.base.side ? "reb_off" : "reb_def", side: s, player_id: id || null }]);
            return (
              <>
                {["home", "away"].map((s) => (
                  <div key={s} className="mb-3">
                    <p className="mb-2 text-xs font-black uppercase tracking-widest text-white/50">{s === flow.base.side ? "Offensive rebound" : "Defensive rebound"} · {s === "home" ? m.home_team_name : m.away_team_name}</p>
                    <div className="flex flex-wrap gap-2">{onCourt(s).map((id) => <Chip key={id} onClick={() => reb(s, id)}>{name(id)}</Chip>)}<Chip onClick={() => reb(s, null)} tone="border-white/30">Team</Chip></div>
                  </div>
                ))}
                <button type="button" onClick={() => send([flow.base, ...extra])} className="min-h-11 w-full rounded-xl border border-white/15 text-sm font-bold">No rebound (or record it later)</button>
              </>
            );
          })()}
        </Sheet>
      )}

      {flow?.kind === "foul" && (
        <Sheet title={`Foul · ${name(flow.base.player_id)}`} onClose={() => setFlow(null)}>
          <div className="flex flex-wrap gap-2">{FOULS.map(([k, l]) => <Chip key={k} active={flow.base.foul_type === k} onClick={() => setFlow((f) => ({ ...f, base: { ...f.base, foul_type: k } }))}>{l}</Chip>)}</div>
          {flow.base.foul_type !== "technical" && (
            <>
              <p className="mb-2 mt-4 text-xs font-black uppercase tracking-widest text-white/50">Fouled player (optional, for fouls drawn)</p>
              <div className="flex flex-wrap gap-2">{onCourt(other(flow.base.side)).map((id) => <Chip key={id} active={flow.base.opp_id === id} onClick={() => setFlow((f) => ({ ...f, base: { ...f.base, opp_id: f.base.opp_id === id ? null : id } }))}>{name(id)}</Chip>)}</div>
            </>
          )}
          <button type="button" onClick={() => send([flow.base])} className="mt-4 min-h-12 w-full rounded-xl bg-[#BFFE00] font-black text-black">Save foul</button>
        </Sheet>
      )}

      {flow?.kind === "steal" && (
        <Sheet title={`Steal · ${name(flow.base.player_id)} · who lost the ball?`} onClose={() => setFlow(null)}>
          <div className="flex flex-wrap gap-2">{sideChips(other(flow.base.side), (id) => send([{ ...flow.base, opp_id: id }]))}<Chip onClick={() => send([flow.base])} tone="border-white/30">Not sure (team turnover)</Chip></div>
        </Sheet>
      )}

      {flow?.kind === "sub" && (
        <Sheet title={`Substitution · ${flow.side === "home" ? m.home_team_name : m.away_team_name}`} onClose={() => setFlow(null)}>
          <p className="mb-2 text-xs font-black uppercase tracking-widest text-white/50">Going out</p>
          <div className="flex flex-wrap gap-2">{onCourt(flow.side).map((id) => <Chip key={id} active={flow.out === id} onClick={() => setFlow((f) => ({ ...f, out: id }))}>{name(id)}</Chip>)}</div>
          <p className="mb-2 mt-4 text-xs font-black uppercase tracking-widest text-white/50">Coming in</p>
          <div className="flex flex-wrap gap-2">{bench(flow.side).map((p) => <Chip key={p.id} active={flow.in === p.id} onClick={() => setFlow((f) => ({ ...f, in: p.id }))}>{name(p.id)}</Chip>)}</div>
          <button type="button" disabled={!flow.out || !flow.in} onClick={() => send([{ type: "sub", side: flow.side, in_id: flow.in, out_id: flow.out }])} className="mt-4 min-h-12 w-full rounded-xl bg-[#BFFE00] font-black text-black disabled:opacity-40">Save substitution</button>
        </Sheet>
      )}
    </div>
  );
}
