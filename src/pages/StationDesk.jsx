import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Radio, Undo2, UserRound, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { ASSIST_TYPES, EVENTS, GROUPS, fmtClock, recordAssist, recordCapture, undoCapture } from "@/lib/matchDesk";
import { playsWithoutKeeper, useFormatRules } from "@/lib/footballFormats";

const rpc = async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw new Error(error.message); return data; };
const LIVE = ["live", "half time", "halftime"];
const tone = { good: "border-emerald-400/40 bg-emerald-400/10", bad: "border-red-400/40 bg-red-400/10", warn: "border-amber-300/40 bg-amber-300/10", info: "border-white/15 bg-white/[.05]" };
const pid = (p) => p?.tournament_player_id || p?.display_name;

function useClock(m) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!m) return 0;
  const base = m.clock_second ?? (m.minute ?? 0) * 60;
  return m.clock_running && m.clock_anchor ? Math.max(0, Math.floor(base + (now - new Date(m.clock_anchor).getTime()) / 1000)) : base;
}

/**
 * /match-desk/:matchId: one person's part of the Match Desk.
 * One-team station: tap a player, then the action (the player stays selected for passes).
 * Both-teams station (e.g. "Attack"): tap the action, pick the team, then the player who did it.
 * After a goal, the desk asks who assisted.
 */
export default function StationDesk() {
  const { matchId } = useParams();
  usePageMeta({ title: "Match Desk station | SKOR Africa", description: "Record your part of the match.", robots: "noindex, nofollow" });
  const [claimed, setClaimed] = useState(false);
  useEffect(() => { rpc("skor_desk_station_claim", { p_match: matchId }).catch(() => null).finally(() => setClaimed(true)); }, [matchId]);
  const { data, isLoading, error } = useQuery({ queryKey: ["station", matchId], queryFn: () => rpc("skor_desk_station_context", { p_match: matchId }), enabled: claimed, refetchInterval: 10000 });
  const [stationId, setStationId] = useState(null), [team, setTeam] = useState(null), [player, setPlayer] = useState(null);
  const [sheet, setSheet] = useState(null);   // { event, step: 'team' | 'player' | 'off' | 'assist', team, player, entry }
  const [busy, setBusy] = useState(false), [log, setLog] = useState([]);
  const m = data?.match;
  const clock = useClock(m);
  const stations = data?.stations || [];
  const st = stations.find((s) => s.id === stationId) || stations[0] || (data ? { id: "org", label: "Full desk (organiser)", team_side: "both", groups: GROUPS } : null);
  const sides = !m || !st ? [] : st.team_side === "home" ? [m.home_id] : st.team_side === "away" ? [m.away_id] : [m.home_id, m.away_id];
  const both = sides.length > 1;
  useEffect(() => { if (m && (!team || !sides.includes(team))) { setTeam(sides[0]); setPlayer(null); } }, [m?.id, st?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: formatRules } = useFormatRules(m?.tournament_id);
  const noKeeper = playsWithoutKeeper(formatRules);
  const events = useMemo(() => EVENTS.filter((e) => st?.groups?.includes(e.group) && !(noKeeper && e.group === "Goalkeeping")), [st, noKeeper]);

  if (isLoading || !claimed) return <div className="grid min-h-screen place-items-center bg-[#070B08]"><Loader2 className="h-7 w-7 animate-spin text-[#BFFE00]" /></div>;
  if (error || !m) return <div className="grid min-h-screen place-items-center bg-[#070B08] px-4 text-center text-white"><div><p className="font-black">{error?.message || "Match not found"}</p><Link to="/dashboard" className="mt-3 inline-block text-sm font-bold text-[#BFFE00]">Dashboard</Link></div></div>;
  const live = LIVE.includes(String(m.status || "").toLowerCase());
  const teamName = (id) => (id === m.home_id ? m.home : m.away);
  const teamColor = (id) => (id === m.home_id ? m.home_color : m.away_color) || (id === m.home_id ? "#BFFE00" : "#5BC0FF");
  const playersOf = (id) => (data?.players || []).filter((p) => p.team_id === id).sort((a, b) => Number(b.on_pitch) - Number(a.on_pitch) || (a.jersey_number ?? 99) - (b.jersey_number ?? 99));

  const save = async ({ event, team: t, player: p, other }) => {
    setBusy(true);
    try {
      const entry = await recordCapture({ match: { id: m.id, match_period: m.match_period }, event, team: t, player: event.team ? null : p, second: other, clock, zone: null });
      setLog((x) => [{ ...entry, who: event.team ? teamName(t) : p?.display_name, at: fmtClock(clock) }, ...x].slice(0, 30));
      if (ASSIST_TYPES.includes(event.type)) { setSheet({ event, step: "assist", team: t, player: p, entry }); return; }
      if (!event.sticky || both) setPlayer(null);
      setSheet(null);
    } catch (e) { toast.error(e.message); setSheet(null); } finally { setBusy(false); }
  };
  const saveAssist = async (assister) => {
    const s = sheet; setSheet(null);
    if (!assister) return;
    setBusy(true);
    try { const a = await recordAssist({ match: m, team: s.team, assister, scorer: s.player, clock, goalEventId: s.entry?.id }); setLog((x) => [{ ...a, who: assister.display_name, at: fmtClock(clock) }, ...x].slice(0, 30)); }
    catch (e) { toast.error(`Goal saved, but the assist failed: ${e.message}`); } finally { setBusy(false); }
  };
  // Tap an action button.
  const onAction = (event) => {
    if (!live) { toast.error("Recording opens when the match is live"); return; }
    if (both) { setSheet({ event, step: "team" }); return; }
    if (event.team) { save({ event, team }); return; }
    if (player && !event.pair) { save({ event, team, player }); return; }
    setSheet({ event, step: "player", team, player: event.pair ? player : null });
  };
  const pickTeam = (t) => (sheet.event.team ? save({ event: sheet.event, team: t }) : setSheet({ ...sheet, step: "player", team: t }));
  const pickPlayer = (p) => {
    if (sheet.event.pair) { if (!sheet.player) { setSheet({ ...sheet, player: p, step: "off" }); return; } }
    if (sheet.step === "off") { save({ event: sheet.event, team: sheet.team, player: sheet.player, other: p }); return; }
    save({ event: sheet.event, team: sheet.team, player: p });
  };
  const undo = async () => {
    const last = log[0]; if (!last) return;
    setBusy(true);
    try { await undoCapture(last); setLog((x) => x.slice(1)); toast.success(`Undone: ${last.label}`); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const chip = (p, onClick, on, t) => (
    <button key={pid(p)} type="button" disabled={busy} onClick={onClick} className={`min-h-14 rounded-xl border px-2 text-left text-xs font-bold ${on ? "text-black" : p.on_pitch ? "border-white/15 bg-white/[.05]" : "border-white/5 bg-white/[.02] text-white/40"}`} style={on ? { background: teamColor(t), borderColor: teamColor(t) } : undefined}>
      <span className="block font-heading text-lg leading-none">{p.jersey_number ?? "–"}</span><span className="block truncate">{p.display_name}</span></button>);

  return (
    <div className="min-h-screen bg-[#070B08] pb-10 text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#070B08]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Match Desk station · {st?.label}</p>
            <p className="truncate font-heading text-2xl leading-none">{m.home} <span className="text-[#BFFE00]">{m.home_score ?? 0}–{m.away_score ?? 0}</span> {m.away}</p>
          </div>
          <div className="text-right"><p className={`flex items-center justify-end gap-1 text-[10px] font-black ${live ? "text-red-300" : "text-white/45"}`}><Radio className="h-3 w-3" />{live ? "LIVE" : String(m.status || "").toUpperCase()}</p><p className="font-heading text-2xl tabular-nums">{fmtClock(clock)}</p></div>
        </div>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        {stations.length > 1 && <div className="flex gap-2 overflow-x-auto">{stations.map((s) => <button key={s.id} type="button" onClick={() => setStationId(s.id)} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-black ${st?.id === s.id ? "bg-[#BFFE00] text-black" : "bg-white/[.06]"}`}>{s.label}</button>)}</div>}
        {!live && <p className="rounded-2xl border border-amber-300/30 bg-amber-300/10 p-3 text-sm text-amber-100">You can record once the organiser sets the match live. This page updates by itself.</p>}
        {both ? <p className="text-xs font-bold text-white/55">Both teams: tap the action, then pick the team and the player who did it.</p> : (
          <section>
            <p className="text-sm font-black" style={{ color: teamColor(team) }}>Recording for {teamName(team)}</p>
            <p className="mb-2 mt-1 flex items-center gap-1.5 text-xs font-bold text-white/55"><UserRound className="h-3.5 w-3.5" />{player ? <>Selected: <b className="text-white">{player.display_name}</b>{events.some((e) => e.sticky) ? " (stays selected for passes)" : ""}</> : "Tap a player, then the action (or the action first)"}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{playersOf(team).map((p) => chip(p, () => setPlayer(pid(player) === pid(p) ? null : p), pid(player) === pid(p), team))}{playersOf(team).length === 0 && <p className="col-span-3 text-sm text-white/45">No players found for this team yet.</p>}</div>
          </section>
        )}

        {GROUPS.filter((g) => st?.groups?.includes(g) && !(noKeeper && g === "Goalkeeping")).map((g) => (
          <section key={g}>
            <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-white/45">{g}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{events.filter((e) => e.group === g).map((e) => (
              <button key={e.key} type="button" disabled={busy} onClick={() => onAction(e)} className={`min-h-14 rounded-2xl border px-3 text-sm font-black disabled:opacity-50 ${tone[e.tone] || tone.info}`}>{e.label}</button>))}</div>
          </section>
        ))}

        <section className="rounded-2xl border border-white/10 bg-white/[.03] p-3">
          <div className="flex items-center justify-between"><p className="text-sm font-black">My recent entries</p><button type="button" disabled={busy || !log.length} onClick={undo} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-white/15 px-3 text-xs font-bold disabled:opacity-40"><Undo2 className="h-4 w-4" />Undo last</button></div>
          {log.length === 0 ? <p className="mt-2 text-xs text-white/45">Nothing yet.</p> : <div className="mt-2 divide-y divide-white/[.06] text-sm">{log.map((x, i) => <div key={`${x.id}-${i}`} className="flex gap-2 py-1.5"><span className="w-12 text-white/45 tabular-nums">{x.at}</span><span className="font-bold">{x.label}</span><span className="truncate text-white/60">{x.who}</span></div>)}</div>}
        </section>
        <p className="text-center text-[11px] text-white/35">Everything you record goes into the official match record and stats, checked by the same rules as the organiser's Match Desk.</p>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={sheet.event.label}>
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/10 bg-[#0D1310] p-4">
            <div className="flex items-start justify-between gap-2">
              <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">{fmtClock(clock)} · {sheet.step === "assist" ? `${sheet.event.label} saved · ${sheet.player?.display_name || ""}` : sheet.event.label}</p>
                <h3 className="mt-1 text-lg font-black">{sheet.step === "team" ? "Which team?" : sheet.step === "assist" ? "Who assisted?" : sheet.step === "off" ? "Player coming off" : sheet.event.pair ? "Player coming on" : "Which player?"}</h3></div>
              {sheet.step !== "assist" && <button type="button" aria-label="Cancel" onClick={() => setSheet(null)} className="grid h-10 w-10 place-items-center rounded-xl border border-white/15"><X className="h-5 w-5" /></button>}
            </div>
            {sheet.step === "team" && <div className="mt-3 grid grid-cols-2 gap-2">{sides.map((t) => <button key={t} type="button" disabled={busy} onClick={() => pickTeam(t)} className="min-h-20 rounded-2xl border-2 text-base font-black" style={{ borderColor: teamColor(t), background: `${teamColor(t)}22` }}>{teamName(t)}</button>)}</div>}
            {(sheet.step === "player" || sheet.step === "off") && <>
              <p className="mt-1 text-xs font-bold" style={{ color: teamColor(sheet.team) }}>{teamName(sheet.team)}</p>
              <div className="mt-2 grid grid-cols-3 gap-2">{playersOf(sheet.team).filter((p) => sheet.step !== "off" || pid(p) !== pid(sheet.player)).map((p) => chip(p, () => pickPlayer(p), false, sheet.team))}</div>
            </>}
            {sheet.step === "assist" && <>
              <div className="mt-3 grid grid-cols-3 gap-2">{playersOf(sheet.team).filter((p) => pid(p) !== pid(sheet.player)).map((p) => chip(p, () => saveAssist(p), false, sheet.team))}</div>
              <button type="button" onClick={() => saveAssist(null)} className="mt-3 min-h-12 w-full rounded-2xl border border-white/15 text-sm font-black">No assist</button>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
