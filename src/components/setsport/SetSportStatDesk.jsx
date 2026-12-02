import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, PlayCircle, Printer, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { canScoreMatch } from "@/hooks/useCanScoreMatch";
import { buildSetBox, rallyLabel, sportKind } from "@/lib/setSportBox";
import { sportRules } from "@/lib/sportRules";
import SetSportBoxScore from "@/components/setsport/SetSportBoxScore";
import { Chip, Sheet, TONE } from "@/components/matchdesk/DeskUi";
import { submittedStarters } from "@/lib/submittedLineup";

const LIME = "#BFFE00";
const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
async function rpc(name, args) { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message || "Could not save"); return data; }
const POS = ["I", "II", "III", "IV", "V", "VI"];
const OFFICIALS = {
  volleyball: [["game_no", "Match number"], ["referee_1", "1st referee"], ["referee_2", "2nd referee"], ["scorer", "Scorer"], ["assistant_scorer", "Assistant scorer"], ["line_judges", "Line judges"], ["supervisor", "Referee supervisor"]],
  tennis: [["game_no", "Match number"], ["chair_umpire", "Chair umpire"], ["referee_1", "Referee"], ["line_judges", "Line umpires"], ["supervisor", "Supervisor"]],
  racket: [["game_no", "Match number"], ["chair_umpire", "Umpire"], ["referee_1", "Referee"], ["scorer", "Scorer"], ["line_judges", "Line / service judges"]],
};

function StartMatch({ feed, onDone }) {
  const m = feed.match; const rules = sportRules(m.sport);
  const [bestOf, setBestOf] = useState(rules?.bestOf || 3); const [first, setFirst] = useState("home"); const [mtb, setMtb] = useState(false); const [busy, setBusy] = useState(false);
  const sel = "mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-base text-white";
  const go = async () => { setBusy(true); try { await rpc("skor_point_setup", { p_match_id: m.id, p_best_of: bestOf, p_first_server: first, p_match_tiebreak: mtb }); onDone(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-white/10 bg-white/[.03] p-5">
      <p className="text-[10px] font-black tracking-[.25em]" style={{ color: LIME }}>START THE MATCH</p>
      <h2 className="mt-1 text-2xl font-black">{m.sport}: format and first serve</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-bold text-white/60">Best of<select className={sel} value={bestOf} onChange={(e) => setBestOf(Number(e.target.value))}>{[1, 3, 5, 7].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="text-xs font-bold text-white/60">First to serve<select className={sel} value={first} onChange={(e) => setFirst(e.target.value)}><option value="home">{m.home_team_name}</option><option value="away">{m.away_team_name}</option></select></label>
      </div>
      {sportKind(m.sport) === "tennis" && <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={mtb} onChange={(e) => setMtb(e.target.checked)} />Deciding set is a match tiebreak (first to 10)</label>}
      <button type="button" disabled={busy} onClick={go} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-black text-black disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-5 w-5" />}Start match</button>
    </div>
  );
}

function Lineup({ feed, box, side, unit, onSaved, onClose }) {
  const m = feed.match; const kind = box.kind;
  const beach = String(m.sport).toLowerCase() === "beach volleyball";
  const need = kind === "volleyball" ? (beach ? 2 : 6) : null;
  const teamId = side === "home" ? m.home_team_id : m.away_team_id;
  const squad = feed.players.filter((p) => p.team_id === teamId);
  const [pos, setPos] = useState(() => (box.onCourt[side]?.length ? [...box.onCourt[side]] : []));
  const [lib, setLib] = useState(() => [...(box.libero[side] || [])]);
  const [busy, setBusy] = useState(false);
  const [fromClub, setFromClub] = useState(false);
  // Pre-fill from the lineup the club submitted for this match (set 1, nothing chosen yet).
  useEffect(() => {
    if (pos.length) return;
    let on = true;
    submittedStarters(m.id, teamId).then((ids) => { if (on && ids.length) { setPos(need ? ids.slice(0, need) : ids.slice(0, 2)); setFromClub(true); } });
    return () => { on = false; };
  }, []);
  const toggle = (id) => setPos((p) => (p.includes(id) ? p.filter((x) => x !== id) : need && p.length >= need ? p : [...p, id]));
  const toggleLib = (id) => setLib((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length >= 2 ? l : [...l, id]));
  const save = async () => {
    if (need && pos.length !== need) { toast.error(`Choose ${need} players in serving order`); return; }
    if (!pos.length) { toast.error("Choose the player(s)"); return; }
    setBusy(true);
    try { onSaved(await rpc("skor_point_action", { p_match_id: m.id, p: { kind: "lineup", side, unit, meta: { positions: pos, libero: lib.filter((x) => !pos.includes(x)) }, client_id: uuid() } })); onClose?.(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const label = (p) => `${p.shirt != null ? `#${p.shirt} ` : ""}${p.name}`;
  return (
    <Sheet title={`${side === "home" ? m.home_team_name : m.away_team_name} · ${kind === "volleyball" ? `starting ${need} for set ${unit}` : "player(s)"}`} onClose={onClose || (() => {})}>
      {fromClub && <p className="mb-2 rounded-xl border border-[#BFFE00]/30 bg-[#BFFE00]/10 p-2 text-xs text-[#BFFE00]">Pre-filled from the lineup the club submitted. Check the rotation order before saving.</p>}
      {kind === "volleyball" && <p className="mb-3 text-sm text-white/60">Tap players in rotation order: the first is position I (serves first), then II, III, IV, V, VI.</p>}
      {kind !== "volleyball" && <p className="mb-3 text-sm text-white/60">Singles: one player. Doubles: both players.</p>}
      <div className="flex flex-wrap gap-2">
        {squad.map((p) => { const i = pos.indexOf(p.id); return <Chip key={p.id} active={i >= 0} onClick={() => toggle(p.id)}>{i >= 0 && kind === "volleyball" ? `${POS[i]} · ` : ""}{label(p)}</Chip>; })}
        {!squad.length && <p className="text-sm text-amber-200">No registered players for this side. Add the squad first.</p>}
      </div>
      {kind === "volleyball" && !beach && (
        <>
          <p className="mb-2 mt-4 text-xs font-black uppercase tracking-widest text-white/50">Libero (up to 2)</p>
          <div className="flex flex-wrap gap-2">{squad.filter((p) => !pos.includes(p.id)).map((p) => <Chip key={p.id} active={lib.includes(p.id)} onClick={() => toggleLib(p.id)}>{label(p)}</Chip>)}</div>
        </>
      )}
      <button type="button" disabled={busy} onClick={save} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-black text-black disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save</button>
    </Sheet>
  );
}

function Details({ feed, kind, onSaved, onClose }) {
  const m = feed.match; const info = feed.session?.info || {};
  const [v, setV] = useState(() => ({ ...info, home: { ...(info.home || {}) }, away: { ...(info.away || {}) } }));
  const [busy, setBusy] = useState(false);
  const input = "mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-base text-white";
  const save = async () => { setBusy(true); try { onSaved(await rpc("skor_point_info", { p_match_id: m.id, p_info: v })); toast.success("Details saved"); onClose(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  return (
    <Sheet title="Match details for the report" onClose={onClose}>
      <div className="grid gap-2 sm:grid-cols-3">{OFFICIALS[kind].map(([k, l]) => <label key={k} className="text-xs font-bold text-white/60">{l}<input value={v[k] || ""} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} className={input} /></label>)}</div>
      {["home", "away"].map((s) => (
        <div key={s} className="mt-4 border-t border-white/10 pt-3">
          <p className="mb-2 text-sm font-black">{s === "home" ? m.home_team_name : m.away_team_name}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs font-bold text-white/60">Coach<input value={v[s].coach || ""} onChange={(e) => setV((x) => ({ ...x, [s]: { ...x[s], coach: e.target.value } }))} className={input} /></label>
            <label className="text-xs font-bold text-white/60">Assistant coach(es)<input value={v[s].assistants || ""} onChange={(e) => setV((x) => ({ ...x, [s]: { ...x[s], assistants: e.target.value } }))} className={input} /></label>
            {kind === "volleyball" && <label className="text-xs font-bold text-white/60">Captain<select value={v[s].captain_id || ""} onChange={(e) => setV((x) => ({ ...x, [s]: { ...x[s], captain_id: e.target.value || null } }))} className={input}><option value="">Not set</option>{feed.players.filter((p) => p.team_id === (s === "home" ? m.home_team_id : m.away_team_id)).map((p) => <option key={p.id} value={p.id}>{p.shirt != null ? `#${p.shirt} ` : ""}{p.name}</option>)}</select></label>}
          </div>
        </div>
      ))}
      <button type="button" disabled={busy} onClick={save} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-black text-black disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save details</button>
    </Sheet>
  );
}

/**
 * Pro stat console for volleyball, beach volleyball, tennis, table tennis, badminton and squash (Match Desk).
 * Rallies are replayed by the database rules; player and team stats come from src/lib/setSportBox.js.
 */
export default function SetSportStatDesk({ matchId, backTo = "/admin/match-desk" }) {
  const qc = useQueryClient();
  const key = ["sp-feed", matchId];
  const [busy, setBusy] = useState(false);
  const { data: feed, error, isLoading, refetch } = useQuery({ queryKey: key, queryFn: () => rpc("skor_point_feed", { p_match_id: matchId }), refetchInterval: busy ? false : 4000 });
  const { data: canScore } = useQuery({ queryKey: ["sp-can", matchId, feed?.match?.tournament_id], enabled: !!feed?.match, queryFn: () => canScoreMatch({ id: matchId, tournament_id: feed.match.tournament_id }), staleTime: 300000 });
  const [tab, setTab] = useState("console");
  const [sel, setSel] = useState(null); // {side, id}
  const [armed, setArmed] = useState(null);
  const [flow, setFlow] = useState(null);
  const [serveNo, setServeNo] = useState(1);
  const [lineup, setLineup] = useState(null);
  const [showInfo, setShowInfo] = useState(false);
  const [dismissed, setDismissed] = useState(null);
  const lock = useRef(false);

  const box = useMemo(() => (feed?.session ? buildSetBox(feed) : null), [feed]);
  const apply = (d) => { if (d) qc.setQueryData(key, d); };
  const m = feed?.match;
  const kind = sportKind(m?.sport || feed?.session?.sport);
  const st = feed?.state;
  const done = !!st?.decided;
  const unit = st?.unit_number || 1;
  const pById = useMemo(() => new Map((feed?.players || []).map((p) => [p.id, p])), [feed]);
  const name = (id) => { const p = pById.get(id); return p ? `${p.shirt != null ? `#${p.shirt} ` : ""}${p.name}` : "Player"; };
  const teamName = (s) => (s === "home" ? m.home_team_name : m.away_team_name);
  const sideOfPlayer = (id) => (pById.get(id)?.team_id === m.home_team_id ? "home" : "away");
  const hasLineup = (s) => (feed?.actions || []).some((a) => a.kind === "lineup" && a.side === s && a.unit === unit);
  const needLineup = kind === "volleyball" && !done && feed?.session ? ["home", "away"].find((s) => !hasLineup(s)) : null;

  async function rally(p) {
    if (lock.current) return; lock.current = true; setBusy(true);
    try {
      const data = await rpc("skor_point_add2", { p_match_id: matchId, p: { client_id: uuid(), server_player_id: box?.serverPlayer || null, ...p } });
      apply(data); setSel(null); setArmed(null); setFlow(null); setServeNo(1);
      toast.success(`${rallyLabel(p.type)}${p.player_id ? ` · ${name(p.player_id)}` : ""} · ${teamName(p.by_side)}`);
      if (data?.state?.decided) toast.success("Match over. The result is saved.");
    } catch (e) { toast.error(e.message); } finally { lock.current = false; setBusy(false); }
  }
  async function action(p, msg) {
    if (lock.current) return; lock.current = true; setBusy(true);
    try { apply(await rpc("skor_point_action", { p_match_id: matchId, p: { client_id: uuid(), unit, ...p } })); setSel(null); setArmed(null); setFlow(null); if (msg) toast.success(msg); }
    catch (e) { toast.error(e.message); } finally { lock.current = false; setBusy(false); }
  }
  async function undo() {
    if (!window.confirm("Undo the last entry?")) return;
    setBusy(true); try { apply(await rpc("skor_point_undo_last", { p_match_id: matchId })); toast.success("Undone"); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }
  async function delAction(a) {
    if (!window.confirm("Delete this entry?")) return;
    setBusy(true); try { apply(await rpc("skor_point_action_delete", { p_match_id: matchId, p_action_id: a.id })); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }

  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#080d0a] text-white/50"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (error || !feed) {
    const missing = /could not find the function|skor_point_feed/i.test(error?.message || "");
    return <div className="min-h-screen bg-[#080d0a] p-8 text-white"><Link to={backTo} className="inline-flex items-center gap-2 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />Back</Link><p className="mt-6 max-w-xl text-white/70">{missing ? "The stat console is not installed on the database yet. Run SKOR-run-in-supabase-sql-editor.sql in the Supabase SQL editor, then reload." : error?.message || "Match not found."}</p></div>;
  }
  if (canScore === false) return <div className="min-h-screen bg-[#080d0a] p-8 text-white"><Link to={backTo} className="inline-flex items-center gap-2 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />Back</Link><p className="mt-6 text-white/70">Only the organiser or a match official can use the stat console for this match.</p></div>;
  if (m.waug) return <div className="min-h-screen bg-[#080d0a] p-8 text-white"><Link to={backTo} className="inline-flex items-center gap-2 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />Back</Link><p className="mt-6 text-white/70">This is a Games fixture. Record it through Games operations.</p></div>;

  const cur = st?.current || {};
  const curPts = (s) => (kind === "tennis" ? cur.points?.[s] ?? "0" : cur[s] ?? 0);
  const server = box?.server;

  // ---- header scoreboard
  const sideHead = (s) => (
    <div className={`flex min-w-0 flex-1 items-center gap-3 ${s === "away" ? "flex-row-reverse text-right" : ""}`}>
      <div className="min-w-0">
        <p className="truncate text-sm font-black sm:text-base">{server === s && <span className="mr-1 text-[#BFFE00]" aria-label="Serving">●</span>}{teamName(s)}</p>
        <p className="text-[11px] text-white/50">{kind === "tennis" ? `Games ${cur.games?.[s] ?? 0}` : `${st?.unit_label === "game" ? "Games" : "Sets"} ${box?.setsWon?.[s] ?? 0}`}</p>
      </div>
      <span className={`font-heading text-5xl tabular-nums sm:text-6xl ${s === "home" ? "text-[#BFFE00]" : "text-sky-300"}`}>{feed.session ? curPts(s) : 0}</span>
    </div>
  );

  // ---- volleyball court panel
  const court = (s) => {
    const six = box.onCourt[s] || [];
    const order = six.length === 6 ? [3, 2, 1, 4, 5, 0] : six.map((_, i) => i); // IV III II / V VI I
    return (
      <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[.02] p-2">
        <div className="mb-2 flex items-center justify-between gap-2"><p className={`truncate text-xs font-black uppercase tracking-widest ${s === "home" ? "text-[#BFFE00]" : "text-sky-300"}`}>{teamName(s)}</p>{!done && <button type="button" onClick={() => setLineup(s)} className="min-h-9 rounded-lg border border-white/10 px-2 text-[11px] font-bold text-white/70">Lineup</button>}</div>
        <div className={`grid gap-1.5 ${six.length === 6 ? "grid-cols-3" : "grid-cols-2"}`}>
          {order.map((i) => { const id = six[i]; if (!id) return null; const p = pById.get(id); const r = box.teams[s].rows.find((x) => x.id === id); const serving = server === s && i === 0;
            return (
              <button key={id} type="button" onClick={() => tapPlayer(id)} className={`relative min-h-16 min-w-0 rounded-xl border p-1.5 text-left ${sel?.id === id ? "border-[#BFFE00] bg-[#BFFE00]/15" : armed ? "animate-pulse border-[#BFFE00]/50 bg-white/[.05]" : "border-white/10 bg-white/[.04]"}`}>
                <span className="absolute right-1 top-1 text-[9px] font-black text-white/40">{POS[i]}</span>
                <span className={`font-heading text-2xl leading-none ${s === "home" ? "text-[#BFFE00]" : "text-sky-300"}`}>{p?.shirt ?? "–"}</span>
                <span className="block truncate text-[11px] font-bold">{p?.name || "Player"}</span>
                <span className="block text-[10px] text-white/50">{r?.points || 0} pts{serving ? " · serving" : ""}</span>
              </button>
            ); })}
        </div>
        {(box.libero[s] || []).length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5">{box.libero[s].map((id) => <button key={id} type="button" onClick={() => tapPlayer(id)} className={`min-h-10 rounded-lg border px-2 text-xs font-bold ${sel?.id === id ? "border-[#BFFE00] bg-[#BFFE00]/15" : "border-amber-300/40 bg-amber-300/10"}`}>L · {name(id)}</button>)}</div>}
        {!done && <div className="mt-2 grid grid-cols-2 gap-1.5"><button type="button" onClick={() => setFlow({ kind: "sub", side: s })} className="min-h-10 rounded-xl border border-white/10 text-[11px] font-black uppercase tracking-wider text-white/70">Sub</button><button type="button" onClick={() => action({ kind: "timeout", side: s }, `Timeout · ${teamName(s)}`)} className="min-h-10 rounded-xl border border-white/10 text-[11px] font-black uppercase tracking-wider text-white/70">Timeout</button></div>}
      </div>
    );
  };

  function tapPlayer(id) { if (done) return; if (armed) { runAction(armed, id); return; } setSel((c) => (c?.id === id ? null : { side: sideOfPlayer(id), id })); }
  // Volleyball actions
  const VB = [
    { k: "kill", label: "Kill", tone: "good", needs: true }, { k: "block", label: "Block", tone: "good", needs: true }, { k: "ace", label: "Ace", tone: "good", server: true },
    { k: "attack_error", label: "Attack error", tone: "bad", needs: true }, { k: "service_error", label: "Serve error", tone: "bad", server: true }, { k: "fault", label: "Net / fault", tone: "bad" },
    { k: "reception", label: "Reception", tone: "info", needs: true, touch: true }, { k: "dig", label: "Dig", tone: "info", needs: true, touch: true }, { k: "attack", label: "Attack in play", tone: "info", needs: true, touch: true },
    { k: "set", label: "Set (assist)", tone: "info", needs: true, touch: true }, { k: "point", label: "Point (no detail)", tone: "warn" },
  ];
  function runAction(a, pid) {
    const s = pid ? sideOfPlayer(pid) : null;
    if (a.server) { if (!server) { toast.error("Serving side unknown"); return; } rally({ by_side: server, type: a.k }); return; }
    if (a.k === "point") { setFlow({ kind: "pointSide" }); return; }
    if (a.k === "fault") { setFlow({ kind: "fault", pid, side: s }); return; }
    if (!pid) { setArmed(a); setSel(null); return; }
    if (a.k === "kill") { setFlow({ kind: "assist", pid, side: s }); return; }
    if (a.k === "block") { setFlow({ kind: "block", side: s, ids: [pid] }); return; }
    if (a.k === "attack_error") { rally({ by_side: s, type: "attack_error", player_id: pid }); return; }
    if (a.k === "reception") { setFlow({ kind: "reception", pid, side: s }); return; }
    if (a.k === "attack") { setFlow({ kind: "attackTouch", pid, side: s }); return; }
    action({ kind: "touch", side: s, player_id: pid, meta: { skill: a.k } }, `${a.label} · ${name(pid)}`);
  }

  // Tennis / racket pads
  const cat = st?.catalog || { win: [], error: [] };
  const racketPad = (s) => {
    const serving = server === s;
    return (
      <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[.02] p-3">
        <div className="mb-2 flex items-center justify-between gap-2"><p className={`truncate font-black ${s === "home" ? "text-[#BFFE00]" : "text-sky-300"}`}>{teamName(s)}</p>{serving && <span className="rounded-full bg-[#BFFE00] px-2 py-0.5 text-[10px] font-black text-black">SERVING{kind === "tennis" && serveNo === 2 ? " · 2ND" : ""}</span>}</div>
        <button type="button" disabled={busy || done} onClick={() => rally({ by_side: s, type: "point", serve_no: kind === "tennis" ? serveNo : null })} className={`flex min-h-20 w-full flex-col items-center justify-center rounded-2xl font-black text-black shadow-lg disabled:opacity-40 ${s === "home" ? "bg-[linear-gradient(140deg,#D8FF4D,#9BD400)]" : "bg-[linear-gradient(140deg,#7DD3FC,#0EA5E9)]"}`}><span className="font-heading text-4xl leading-none">{curPts(s)}</span><span className="text-[11px] uppercase tracking-[.2em]">+ point</span></button>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {cat.win.filter((t) => !(["ace", "service_ace"].includes(t)) || serving).map((t) => <button key={t} type="button" disabled={busy || done} onClick={() => rally({ by_side: s, type: t, serve_no: kind === "tennis" ? serveNo : null })} className={`min-h-12 rounded-xl border text-sm font-bold disabled:opacity-40 ${TONE.good}`}>{rallyLabel(t)}</button>)}
        </div>
        <p className="mb-1 mt-3 text-[10px] font-bold uppercase tracking-wider text-white/40">{teamName(s).split(" ")[0]} error (point to opponent)</p>
        <div className="grid grid-cols-2 gap-1.5">
          {cat.error.filter((t) => !(["double_fault", "service_fault"].includes(t)) || serving).map((t) => <button key={t} type="button" disabled={busy || done} onClick={() => rally({ by_side: s, type: t, serve_no: kind === "tennis" ? (t === "double_fault" ? 2 : serveNo) : null })} className={`min-h-12 rounded-xl border text-sm font-bold disabled:opacity-40 ${TONE.bad}`}>{rallyLabel(t)}</button>)}
        </div>
        {kind === "tennis" && serving && !done && (
          <button type="button" onClick={() => { if (serveNo === 1) { setServeNo(2); toast.message("Fault: second serve"); } else rally({ by_side: s, type: "double_fault", serve_no: 2 }); }} className={`mt-2 min-h-12 w-full rounded-xl border text-sm font-black ${TONE.warn}`}>{serveNo === 1 ? "Fault (1st serve)" : "Fault again = double fault"}</button>
        )}
      </div>
    );
  };

  const onCourtOf = (s) => [...(box?.onCourt[s] || []), ...(box?.libero[s] || [])];
  const benchOf = (s) => feed.players.filter((p) => p.team_id === (s === "home" ? m.home_team_id : m.away_team_id) && !onCourtOf(s).includes(p.id));
  const log = [...(feed.points || []).map((p) => ({ ...p, _k: "point" })), ...(feed.actions || []).map((a) => ({ ...a, _k: "action" }))].sort((a, b) => String(b.at).localeCompare(String(a.at)));

  return (
    <div className="min-h-screen bg-[#080d0a] pb-24 text-white">
      <div className="sticky top-0 z-40 border-b border-white/10 bg-[#080d0a]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2">
          <Link to={backTo} className="inline-flex min-h-10 items-center gap-1 text-sm text-white/60"><ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Match Desk</span></Link>
          <p className="hidden truncate text-[10px] font-black tracking-[.25em] md:block" style={{ color: LIME }}>SKOR MATCH DESK · {String(m.sport).toUpperCase()} STATS</p>
          <div className="flex gap-1">{feed.session && <button type="button" onClick={() => setShowInfo(true)} className="min-h-9 whitespace-nowrap rounded-lg border border-white/15 px-2.5 text-xs font-bold text-white/80">Details</button>}{[["console", "Console"], ["box", "Box score"], ["log", "Log"]].map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-9 whitespace-nowrap rounded-lg px-2.5 text-xs font-bold ${tab === k ? "bg-white text-black" : "text-white/60"}`}>{l}</button>)}</div>
        </div>
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 pb-3">
          {sideHead("home")}
          <div className="flex shrink-0 flex-col items-center px-1">
            <span className="text-[10px] font-black uppercase tracking-widest text-white/50">{done ? "Final" : feed.session ? (kind === "tennis" ? (cur.match_tiebreak ? "Match tiebreak" : cur.tiebreak ? "Tiebreak" : cur.deuce ? "Deuce" : `Set ${unit}`) : `${st?.unit_label === "game" ? "Game" : "Set"} ${unit}`) : "Not started"}</span>
            <span className="font-heading text-2xl tabular-nums">{box?.setsWon?.home ?? 0} – {box?.setsWon?.away ?? 0}</span>
            <span className="text-[10px] text-white/40">{box?.sets?.filter((x) => x.done).map((x) => `${x.home}-${x.away}`).join(" · ")}</span>
          </div>
          {sideHead("away")}
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-3 pt-3">
        {!feed.session ? <StartMatch feed={feed} onDone={() => refetch()} /> : tab === "box" ? (
          <div className="rounded-2xl border border-white/10 bg-white/[.02] p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">Box score</h2><Link to={`/sport/report?id=${encodeURIComponent(matchId)}`} target="_blank" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/15 px-3 text-sm font-bold"><Printer className="h-4 w-4" />Report / PDF</Link></div>
            <SetSportBoxScore box={box} />
          </div>
        ) : tab === "log" ? (
          <ol className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10">
            {log.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                <span className="w-12 shrink-0 text-[11px] text-white/40">{kind === "tennis" ? "Set" : st?.unit_label === "game" ? "G" : "S"}{e.unit}</span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${(e._k === "point" ? e.won : e.side) === "home" ? "bg-[#BFFE00]" : "bg-sky-400"}`} />
                <span className="min-w-0 flex-1 truncate text-sm">{e._k === "point"
                  ? `${teamName(e.won)} point · ${rallyLabel(e.type)}${e.by !== e.won ? ` by ${teamName(e.by)}` : ""}${e.player_id ? ` · ${name(e.player_id)}` : ""}${e.assist_id ? ` (assist ${name(e.assist_id)})` : ""}${(e.block_ids || []).length ? ` (${e.block_ids.map(name).join(", ")})` : ""}${e.serve_no === 2 ? " · 2nd serve" : ""}${e.ctx?.break_point ? " · break point" : ""}`
                  : e.kind === "lineup" ? `Lineup set ${e.unit}: ${(e.meta?.positions || []).map(name).join(", ")}` : e.kind === "sub" ? `Sub · in ${name(e.player_id)} · out ${name(e.player2_id)}` : e.kind === "timeout" ? `Timeout · ${teamName(e.side)}` : `${e.meta?.skill || e.kind}${e.meta?.grade ? ` (${e.meta.grade})` : ""} · ${name(e.player_id)}`}</span>
                {e._k === "action" && !done && <button type="button" onClick={() => delAction(e)} aria-label="Delete" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-white/50 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>}
              </li>
            ))}
            {!log.length && <li className="p-4 text-sm text-white/50">Nothing recorded yet.</li>}
          </ol>
        ) : kind === "volleyball" ? (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)]">
            {needLineup && <button type="button" onClick={() => setDismissed(null)} className="rounded-2xl border border-amber-300/40 bg-amber-300/10 p-3 text-left text-sm font-bold text-amber-100 lg:col-span-3">Enter the starting lineup of {teamName(needLineup)} for set {unit} to continue scoring →</button>}
            <div className="grid grid-cols-2 gap-2 lg:hidden">{court("home")}{court("away")}</div>
            <div className="hidden lg:block">{court("home")}</div>
            <div className="space-y-3">
              <div className="rounded-2xl border border-white/10 bg-white/[.02] p-3">
                <p className="mb-2 min-h-5 text-center text-xs text-white/60">{armed ? <>Tap the player for <b className="text-white">{armed.label}</b> · <button type="button" className="underline" onClick={() => setArmed(null)}>cancel</button></> : sel ? <>Selected <b className="text-white">{name(sel.id)}</b> · choose the action</> : server ? <>Serving: <b className="text-white">{box.serverPlayer ? name(box.serverPlayer) : teamName(server)}</b></> : "Tap a player, then the action"}</p>
                <div className="grid grid-cols-3 gap-2">
                  {VB.map((a) => <button key={a.k} type="button" disabled={done || busy || !!needLineup} onClick={() => runAction(a, sel?.id)} className={`flex min-h-14 flex-col items-center justify-center rounded-2xl border px-1 text-center text-sm font-black leading-tight transition active:scale-[.97] disabled:opacity-40 ${TONE[a.tone]} ${armed?.k === a.k ? "ring-2 ring-[#BFFE00]" : ""}`}>{a.label}{a.server && box.serverPlayer ? <span className="mt-0.5 text-[10px] font-bold opacity-70">{name(box.serverPlayer)}</span> : null}</button>)}
                </div>
              </div>
              <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || (!feed.points.length && !feed.actions.length)} onClick={undo} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold disabled:opacity-40"><Undo2 className="h-4 w-4" />Undo last</button>{busy && <Loader2 className="h-5 w-5 animate-spin self-center text-[#BFFE00]" />}</div>
              <SetMini box={box} />
            </div>
            <div className="hidden lg:block">{court("away")}</div>
          </div>
        ) : (
          <div className="space-y-3">
            {kind !== "volleyball" && !(feed.actions || []).some((a) => a.kind === "lineup") && ["home", "away"].some((s) => feed.players.filter((p) => p.team_id === (s === "home" ? m.home_team_id : m.away_team_id)).length > 1) && <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 p-3 text-sm text-white/60">Name the players for the report:{["home", "away"].map((s) => <Chip key={s} onClick={() => setLineup(s)}>{teamName(s)}</Chip>)}</div>}
            <div className="grid gap-3 sm:grid-cols-2">{racketPad("home")}{racketPad("away")}</div>
            <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !feed.points.length} onClick={undo} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold disabled:opacity-40"><Undo2 className="h-4 w-4" />Undo last</button>{String(m.sport).toLowerCase() === "table tennis" && ["home", "away"].map((s) => <Chip key={s} onClick={() => action({ kind: "timeout", side: s }, `Timeout · ${teamName(s)}`)}>Timeout {teamName(s).split(" ")[0]}</Chip>)}{busy && <Loader2 className="h-5 w-5 animate-spin self-center text-[#BFFE00]" />}</div>
            <SetMini box={box} />
          </div>
        )}
      </div>

      {feed.session && needLineup && tab === "console" && dismissed !== `${needLineup}-${unit}` && <Lineup key={`${needLineup}-${unit}`} feed={feed} box={box} side={needLineup} unit={unit} onSaved={apply} onClose={() => setDismissed(`${needLineup}-${unit}`)} />}
      {lineup && <Lineup feed={feed} box={box} side={lineup} unit={unit} onSaved={apply} onClose={() => setLineup(null)} />}
      {showInfo && <Details feed={feed} kind={kind} onSaved={apply} onClose={() => setShowInfo(false)} />}

      {flow?.kind === "assist" && (
        <Sheet title={`Kill · ${name(flow.pid)} · set by?`} onClose={() => setFlow(null)}>
          <div className="flex flex-wrap gap-2">{onCourtOf(flow.side).filter((id) => id !== flow.pid).map((id) => <Chip key={id} onClick={() => rally({ by_side: flow.side, type: "kill", player_id: flow.pid, assist_id: id })}>{name(id)}</Chip>)}<Chip onClick={() => rally({ by_side: flow.side, type: "kill", player_id: flow.pid })} tone="border-white/30">No assist</Chip></div>
        </Sheet>
      )}
      {flow?.kind === "block" && (
        <Sheet title="Block point · who blocked?" onClose={() => setFlow(null)}>
          <div className="flex flex-wrap gap-2">{onCourtOf(flow.side).map((id) => <Chip key={id} active={flow.ids.includes(id)} onClick={() => setFlow((f) => ({ ...f, ids: f.ids.includes(id) ? f.ids.filter((x) => x !== id) : f.ids.length >= 3 ? f.ids : [...f.ids, id] }))}>{name(id)}</Chip>)}</div>
          <button type="button" disabled={!flow.ids.length} onClick={() => rally({ by_side: flow.side, type: "block", player_id: flow.ids[0], block_ids: flow.ids })} className="mt-4 min-h-12 w-full rounded-xl bg-[#BFFE00] font-black text-black disabled:opacity-40">Save block point</button>
        </Sheet>
      )}
      {flow?.kind === "reception" && (
        <Sheet title={`Reception · ${name(flow.pid)}`} onClose={() => setFlow(null)}>
          <div className="grid grid-cols-2 gap-2">
            {[["perfect", "Perfect (#)"], ["positive", "Positive (+)"], ["negative", "Negative (−)"]].map(([g, l]) => <Chip key={g} onClick={() => action({ kind: "touch", side: flow.side, player_id: flow.pid, meta: { skill: "reception", grade: g } }, `Reception ${l}`)}>{l}</Chip>)}
            <Chip tone="border-rose-400/50 text-rose-100" onClick={async () => { await action({ kind: "touch", side: flow.side, player_id: flow.pid, meta: { skill: "reception", grade: "error" } }); rally({ by_side: OTHER(flow.side), type: "ace" }); }}>Error (opponent ace)</Chip>
          </div>
        </Sheet>
      )}
      {flow?.kind === "attackTouch" && (
        <Sheet title={`Attack · ${name(flow.pid)}`} onClose={() => setFlow(null)}>
          <div className="grid grid-cols-2 gap-2"><Chip onClick={() => action({ kind: "touch", side: flow.side, player_id: flow.pid, meta: { skill: "attack", grade: "in_play" } }, "Attack kept in play")}>Kept in play (dug)</Chip><Chip onClick={() => setFlow({ kind: "blockedBy", pid: flow.pid, side: flow.side, ids: [] })}>Blocked (opponent point)</Chip></div>
        </Sheet>
      )}
      {flow?.kind === "blockedBy" && (
        <Sheet title={`Blocked attack by ${name(flow.pid)} · blockers?`} onClose={() => setFlow(null)}>
          <div className="flex flex-wrap gap-2">{onCourtOf(OTHER(flow.side)).map((id) => <Chip key={id} active={flow.ids.includes(id)} onClick={() => setFlow((f) => ({ ...f, ids: f.ids.includes(id) ? f.ids.filter((x) => x !== id) : [...f.ids, id].slice(0, 3) }))}>{name(id)}</Chip>)}</div>
          <button type="button" onClick={async () => { await action({ kind: "touch", side: flow.side, player_id: flow.pid, meta: { skill: "attack", grade: "blocked" } }); rally({ by_side: OTHER(flow.side), type: "block", player_id: flow.ids[0] || null, block_ids: flow.ids }); }} className="mt-4 min-h-12 w-full rounded-xl bg-[#BFFE00] font-black text-black">Save</button>
        </Sheet>
      )}
      {flow?.kind === "fault" && (
        <Sheet title={`Fault${flow.pid ? ` · ${name(flow.pid)}` : ""}`} onClose={() => setFlow(null)}>
          {!flow.side && <div className="mb-3 grid grid-cols-2 gap-2">{["home", "away"].map((s) => <Chip key={s} active={flow.teamSide === s} onClick={() => setFlow((f) => ({ ...f, teamSide: s }))}>{teamName(s)}</Chip>)}</div>}
          <div className="grid grid-cols-2 gap-2">{[["net_fault", "Net fault"], ["ball_handling", "Ball handling"], ["rotation_fault", "Rotation fault"], ["other_fault", "Other fault"]].map(([t, l]) => <Chip key={t} disabled={!flow.side && !flow.teamSide} onClick={() => rally({ by_side: flow.side || flow.teamSide, type: t, player_id: flow.pid || null })}>{l}</Chip>)}</div>
        </Sheet>
      )}
      {flow?.kind === "pointSide" && (
        <Sheet title="Point to which team?" onClose={() => setFlow(null)}>
          <div className="grid grid-cols-2 gap-2">{["home", "away"].map((s) => <Chip key={s} onClick={() => rally({ by_side: s, type: "point" })}>{teamName(s)}</Chip>)}</div>
        </Sheet>
      )}
      {flow?.kind === "sub" && (
        <Sheet title={`Substitution · ${teamName(flow.side)}`} onClose={() => setFlow(null)}>
          <p className="mb-2 text-xs font-black uppercase tracking-widest text-white/50">Going out</p>
          <div className="flex flex-wrap gap-2">{(box.onCourt[flow.side] || []).map((id) => <Chip key={id} active={flow.out === id} onClick={() => setFlow((f) => ({ ...f, out: id }))}>{name(id)}</Chip>)}</div>
          <p className="mb-2 mt-4 text-xs font-black uppercase tracking-widest text-white/50">Coming in</p>
          <div className="flex flex-wrap gap-2">{benchOf(flow.side).map((p) => <Chip key={p.id} active={flow.in === p.id} onClick={() => setFlow((f) => ({ ...f, in: p.id }))}>{name(p.id)}</Chip>)}</div>
          <button type="button" disabled={!flow.out || !flow.in} onClick={() => action({ kind: "sub", side: flow.side, player_id: flow.in, player2_id: flow.out }, "Substitution saved")} className="mt-4 min-h-12 w-full rounded-xl bg-[#BFFE00] font-black text-black disabled:opacity-40">Save substitution</button>
        </Sheet>
      )}
    </div>
  );
}

const OTHER = (s) => (s === "home" ? "away" : "home");

function SetMini({ box }) {
  if (!box?.sets?.length) return null;
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10 p-3">
      <table className="w-full text-center text-sm tabular-nums">
        <thead><tr className="text-[10px] uppercase tracking-widest text-white/40"><th className="text-left">Team</th>{box.sets.map((x) => <th key={x.n}>{x.label.replace(/^(Set|Game) /, x.label.startsWith("Game") ? "G" : "S")}</th>)}</tr></thead>
        <tbody>{["home", "away"].map((s) => <tr key={s}><td className="max-w-[120px] truncate text-left text-xs font-bold">{box.teams[s].name}</td>{box.sets.map((x) => <td key={x.n} className={x.done && x[s] > x[OTHER(s)] ? "font-black text-white" : x.done ? "text-white/50" : "text-white"}>{x[s]}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
