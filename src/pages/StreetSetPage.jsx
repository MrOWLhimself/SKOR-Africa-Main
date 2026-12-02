import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Copy, Crown, Flag, Loader2, Play, RotateCcw, Shield, Shuffle, Square, Trash2, Undo2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import {
  addGuest, AWARDS, closeSession, correctMatch, createMatch, endMatch, getSession, getSet, getStats, joinSet, leaveSet, manageMember,
  openSession, recordEvent, saveTeam, setAttendance, shuffleTeams, SIDE_COLORS, TEAM_AWARDS, updateSet, voidEvent,
} from "@/lib/streetSet";
import { renderLeadersCard } from "@/lib/shareCards";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import { supabase } from "@/lib/supabase";
import { TIERS, TierBadge } from "@/components/ballers/TierBadge";
import { AboutTab, ColorPick, ProfileEditor, scheduleText } from "@/components/ballers/BallersProfile";

// SKOR Ballers group page: Today (pitchside game builder + live recorder), Rankings, Players, History, Settings.
const card = "rounded-3xl border border-white/10 bg-[#0D1310] p-4";
const chip = "min-h-11 rounded-xl px-3 text-sm font-bold";
const fmtDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "");
const mmss = (s) => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, "0")}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
const errToast = (e) => toast.error(e.message || "Something went wrong");

function useTick(active) {
  const [, set] = useState(0);
  useEffect(() => { if (!active) return undefined; const t = setInterval(() => set((n) => n + 1), 1000); return () => clearInterval(t); }, [active]);
}

// ---------- Live game ----------
function LiveGame({ match, onChanged }) {
  useTick(true);
  const [goalFor, setGoalFor] = useState(null); // { side, member }
  const [goalType, setGoalType] = useState("open_play");
  const [more, setMore] = useState(null); // { side, type }
  const [busy, setBusy] = useState(false);
  const sides = match.sides || [];
  const A = sides.find((s) => s.side === "A") || {}, B = sides.find((s) => s.side === "B") || {};
  const elapsed = match.started_at ? Math.floor((Date.now() - new Date(match.started_at).getTime()) / 1000) : 0;
  const dur = match.duration_seconds || 0;
  const over = dur > 0 && elapsed >= dur;
  const run = async (fn, ok) => { setBusy(true); try { await fn(); if (ok) toast.success(ok); onChanged(); } catch (e) { errToast(e); } finally { setBusy(false); } };
  const saveGoal = (assist) => run(() => recordEvent(match.id, { side: goalFor.side, event_type: "goal", member_id: goalFor.member.member_id, assist_member_id: assist || null, goal_type: goalType }), `⚽ ${goalFor.member.name}`).then(() => { setGoalFor(null); setGoalType("open_play"); });
  const lastEvent = (match.events || []).slice(-1)[0];
  const scorers = (s) => (match.events || []).filter((e) => (e.type === "goal" && e.side === s) || (e.type === "own_goal" && e.side !== s));

  const SideBox = ({ s }) => (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-2.5">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-black uppercase" style={{ color: s.color }}><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.name}</p>
      <div className="grid grid-cols-2 gap-1.5">
        {(s.players || []).map((p) => (
          <button key={p.member_id} type="button" disabled={busy} onClick={() => setGoalFor({ side: s.side, member: p })} className="min-h-12 rounded-xl bg-white/[.07] px-2 text-xs font-black leading-tight active:scale-95 disabled:opacity-50">
            {p.name.split(" ")[0]}{p.keeper ? " 🧤" : ""}{p.captain ? " ©" : ""}
          </button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5 text-[11px] font-bold">
        <button type="button" disabled={busy} onClick={() => { const k = (s.players || []).find((p) => p.keeper); if (!k) return toast("Set a keeper first (More → Keeper change)"); run(() => recordEvent(match.id, { side: s.side, event_type: "save", member_id: k.member_id }), `🧤 Save · ${k.name.split(" ")[0]}`); }} className="min-h-10 rounded-lg bg-white/[.05]">Save</button>
        <button type="button" disabled={busy} onClick={() => setMore({ side: s.side, type: "own_goal" })} className="min-h-10 rounded-lg bg-white/[.05]">Own goal</button>
        <button type="button" disabled={busy} onClick={() => setMore({ side: s.side, type: "menu" })} className="min-h-10 rounded-lg bg-white/[.05]">More</button>
      </div>
    </div>
  );

  return (
    <section className="space-y-3">
      <div className="rounded-3xl border border-[#BFFE00]/25 bg-[radial-gradient(circle_at_50%_0%,rgba(191,254,0,.2),transparent_60%),#0D1310] p-4 text-center">
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-white/50">Game {match.seq}</p>
        <span className={`mt-1 inline-flex rounded-full px-3 py-1 text-xs font-black ${over ? "bg-amber-400 text-black" : "bg-red-500/15 text-red-200"}`}>{over ? "TIME! End the game" : `● ${mmss(elapsed)}${dur ? ` of ${mmss(dur)}` : ""}`}</span>
        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <p className="truncate text-sm font-black" style={{ color: A.color }}>{A.name}</p>
          <p className="font-heading text-6xl leading-none">{match.score?.A ?? 0}<span className="mx-1 text-white/25">:</span>{match.score?.B ?? 0}</p>
          <p className="truncate text-sm font-black" style={{ color: B.color }}>{B.name}</p>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-2 text-[11px] text-white/60">
          <p className="truncate text-left">{scorers("A").map((e) => `${e.type === "own_goal" ? "OG " : ""}${(e.name || "").split(" ")[0]}`).join(", ")}</p>
          <p className="truncate text-right">{scorers("B").map((e) => `${e.type === "own_goal" ? "OG " : ""}${(e.name || "").split(" ")[0]}`).join(", ")}</p>
        </div>
      </div>
      <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Tap the scorer</p>
      <div className="grid grid-cols-2 gap-2"><SideBox s={A} /><SideBox s={B} /></div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={busy || !lastEvent} onClick={() => run(() => voidEvent(lastEvent.id), "Last event undone")} className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-white/[.08] text-sm font-black disabled:opacity-40"><Undo2 className="h-4 w-4" />Undo last</button>
        <button type="button" disabled={busy} onClick={() => run(() => endMatch(match.id), "Game over")} className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-60"><Square className="h-4 w-4" />End game</button>
      </div>

      {goalFor && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-3 sm:items-center" onClick={() => setGoalFor(null)}>
          <div className="w-full max-w-md rounded-3xl border border-[#BFFE00]/30 bg-[#101812] p-4" onClick={(e) => e.stopPropagation()}>
            <p className="text-[10px] font-black uppercase tracking-[.16em] text-[#BFFE00]">Goal · {goalFor.member.name}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{[["open_play", "Open play"], ["penalty", "Penalty"], ["free_kick", "Free kick"], ["header", "Header"]].map(([k, l]) => <button key={k} type="button" onClick={() => setGoalType(k)} className={`min-h-9 rounded-lg px-3 text-xs font-black ${goalType === k ? "bg-[#BFFE00] text-black" : "bg-white/[.07]"}`}>{l}</button>)}</div>
            <h3 className="mt-3 text-lg font-black">Who assisted?</h3>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(sides.find((s) => s.side === goalFor.side)?.players || []).filter((p) => p.member_id !== goalFor.member.member_id).map((p) => (
                <button key={p.member_id} type="button" disabled={busy} onClick={() => saveGoal(p.member_id)} className="min-h-12 rounded-xl bg-white/[.07] px-2 text-xs font-black hover:bg-[#BFFE00] hover:text-black">{p.name.split(" ")[0]}</button>
              ))}
            </div>
            <button type="button" disabled={busy} onClick={() => saveGoal(null)} className="mt-3 min-h-12 w-full rounded-xl bg-[#BFFE00] text-sm font-black text-black">Save goal (no assist)</button>
          </div>
        </div>
      )}
      {more && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-3 sm:items-center" onClick={() => setMore(null)}>
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#101812] p-4" onClick={(e) => e.stopPropagation()}>
            {more.type === "menu" ? (
              <>
                <h3 className="text-lg font-black">More for {sides.find((s) => s.side === more.side)?.name}</h3>
                <div className="mt-3 grid grid-cols-3 gap-2">{[["yellow_card", "🟨 Yellow"], ["red_card", "🟥 Red"], ["keeper_change", "🧤 Keeper"]].map(([k, l]) => <button key={k} type="button" onClick={() => setMore({ side: more.side, type: k })} className="min-h-12 rounded-xl bg-white/[.07] text-sm font-black">{l}</button>)}</div>
              </>
            ) : (
              <>
                <h3 className="text-lg font-black">{more.type === "own_goal" ? "Who scored the own goal?" : more.type === "keeper_change" ? "New keeper" : more.type === "yellow_card" ? "Yellow card for" : "Red card for"}</h3>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {(sides.find((s) => s.side === more.side)?.players || []).map((p) => (
                    <button key={p.member_id} type="button" disabled={busy} onClick={() => run(() => recordEvent(match.id, { side: more.side, event_type: more.type, member_id: p.member_id }), more.type === "keeper_change" ? `🧤 ${p.name.split(" ")[0]} in goal` : "Saved").then(() => setMore(null))} className="min-h-12 rounded-xl bg-white/[.07] px-2 text-xs font-black">{p.name.split(" ")[0]}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

// ---------- Game builder ----------
function GameBuilder({ detail, session, onCreated }) {
  const members = detail.members.filter((m) => m.status === "active");
  const inIds = new Set((session.attendance || []).filter((a) => a.status === "in").map((a) => a.member_id));
  const pool = inIds.size ? members.filter((m) => inIds.has(m.id)) : members;
  const kits = detail.set.kit_colors || [];
  const blank = (i) => ({ name: kits[i]?.name || SIDE_COLORS[i][0], color: kits[i]?.color || SIDE_COLORS[i][1], team_id: null, players: [] });
  const [sides, setSides] = useState([blank(0), blank(1)]);
  const [busy, setBusy] = useState(false);
  const last = (session.matches || []).find((m) => m.status === "finalized");
  const playing = new Set(sides.flatMap((s) => s.players.map((p) => p.member_id)));
  const toPlayer = (m) => ({ member_id: m.id, name: m.name, captain: false, keeper: false });
  const tap = (m) => setSides((prev) => {
    const where = prev.findIndex((s) => s.players.some((p) => p.member_id === m.id));
    const next = prev.map((s) => ({ ...s, players: s.players.filter((p) => p.member_id !== m.id) }));
    if (where === -1) next[0].players.push(toPlayer(m)); else if (where === 0) next[1].players.push(toPlayer(m));
    return next;
  });
  const toggle = (i, id, key) => setSides((prev) => prev.map((s, j) => j !== i ? s : { ...s, players: s.players.map((p) => p.member_id === id ? { ...p, [key]: !p[key] } : key === "captain" || key === "keeper" ? { ...p, [key]: false } : p) }));
  const fromSides = (src) => src.map((s) => ({ name: s.name, color: s.color, team_id: s.team_id || null, players: (s.players || []).map((p) => ({ member_id: p.member_id, name: p.name, captain: !!p.captain, keeper: !!p.keeper })) }));
  const rematch = () => last && setSides(fromSides(last.sides));
  const winnerStays = () => {
    if (!last) return;
    const a = last.score?.A ?? 0, b = last.score?.B ?? 0;
    if (a === b) { toast("Last game was a draw: pick who stays"); setSides(fromSides(last.sides)); return; }
    const win = last.sides.find((s) => s.side === (a > b ? "A" : "B"));
    setSides([fromSides([win])[0], { ...blank(2), players: [] }]);
    toast(`${win.name} stay on. Pick the next team.`);
  };
  const shuffle = () => {
    const chosen = playing.size >= 2 ? sides.flatMap((s) => s.players) : pool.map(toPlayer);
    const [x, y] = shuffleTeams(chosen, 2);
    setSides([{ ...sides[0], team_id: null, players: x.map((p) => ({ ...p, captain: false })) }, { ...sides[1], team_id: null, players: y.map((p) => ({ ...p, captain: false })) }]);
  };
  const pickTeam = (i, teamId) => {
    const t = detail.teams.find((x) => x.id === teamId);
    setSides((prev) => prev.map((s, j) => {
      if (j !== i) return { ...s, players: s.players.filter((p) => !(t?.members || []).includes(p.member_id)) };
      if (!t) return { ...s, team_id: null };
      return { ...s, team_id: t.id, name: t.name, color: t.color, players: members.filter((m) => t.members.includes(m.id)).map((m) => ({ ...toPlayer(m), captain: m.id === t.captain_member_id })) };
    }));
  };
  const start = async () => {
    if (sides.some((s) => s.players.length < 1)) return toast.error("Each side needs at least one player");
    setBusy(true);
    try { await createMatch(session.session.id, sides.map((s) => ({ name: s.name, color: s.color, team_id: s.team_id, players: s.players.map(({ member_id, captain, keeper }) => ({ member_id, captain, keeper })) })), null, true); toast.success("Game on!"); setSides([blank(0), blank(1)]); onCreated(); }
    catch (e) { errToast(e); } finally { setBusy(false); }
  };

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-black">Next game</h3>
        <div className="flex flex-wrap gap-1.5">
          {last && <button type="button" onClick={winnerStays} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white/[.07] px-2.5 text-xs font-black"><Crown className="h-3.5 w-3.5" />Winner stays</button>}
          {last && <button type="button" onClick={rematch} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white/[.07] px-2.5 text-xs font-black"><RotateCcw className="h-3.5 w-3.5" />Rematch</button>}
          <button type="button" onClick={shuffle} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white/[.07] px-2.5 text-xs font-black"><Shuffle className="h-3.5 w-3.5" />Shuffle</button>
        </div>
      </div>
      <p className="mt-1 text-xs text-white/50">Tap a player once for {sides[0].name}, twice for {sides[1].name}, three times to remove. {inIds.size ? `${inIds.size} players are in today.` : "Nobody has tapped “I'm in” yet, so everyone is listed."}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {pool.map((m) => {
          const i = sides.findIndex((s) => s.players.some((p) => p.member_id === m.id));
          return <button key={m.id} type="button" onClick={() => tap(m)} className={`${chip} border`} style={i >= 0 ? { background: `${sides[i].color}26`, borderColor: sides[i].color, color: "#fff" } : { borderColor: "rgba(255,255,255,.1)", color: "rgba(255,255,255,.75)" }}>{m.name.split(" ")[0]}{i >= 0 ? <span className="ml-1 text-[10px] opacity-70">{sides[i].name}</span> : null}</button>;
        })}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {sides.map((s, i) => (
          <div key={i} className="rounded-2xl border p-3" style={{ borderColor: `${s.color}66` }}>
            <div className="flex items-center gap-2">
              <ColorPick label="Side colour" kits={kits} value={s.color} onChange={(c, n) => setSides((prev) => prev.map((x, j) => j === i ? { ...x, color: c, name: x.team_id ? x.name : (n || x.name) } : x))} />
              {detail.teams.length > 0 && detail.set.team_mode !== "fresh" && (
                <select aria-label="Permanent team" value={s.team_id || ""} onChange={(e) => pickTeam(i, e.target.value || null)} className="min-h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-2 text-xs font-bold">
                  <option value="">Fresh team</option>{detail.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
            </div>
            <div className="mt-2 space-y-1">
              {s.players.length === 0 ? <p className="py-2 text-xs text-white/40">No players yet</p> : s.players.map((p) => (
                <div key={p.member_id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <button type="button" onClick={() => toggle(i, p.member_id, "captain")} className={`h-8 w-9 rounded-lg text-[11px] font-black ${p.captain ? "bg-[#BFFE00] text-black" : "bg-white/[.06] text-white/50"}`}>C</button>
                  <button type="button" onClick={() => toggle(i, p.member_id, "keeper")} className={`h-8 w-9 rounded-lg text-[11px] font-black ${p.keeper ? "bg-sky-400 text-black" : "bg-white/[.06] text-white/50"}`}>GK</button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={start} disabled={busy || playing.size < 2} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Start game ({sides[0].players.length}v{sides[1].players.length})</button>
    </section>
  );
}

// ---------- Today ----------
function TodayTab({ detail, refreshSet }) {
  const qc = useQueryClient();
  const sessionId = detail.session?.id;
  const { data: sess, refetch } = useQuery({ queryKey: ["street-session", sessionId], queryFn: () => getSession(sessionId), enabled: !!sessionId, refetchInterval: 10000 });
  const reload = () => { refetch(); qc.invalidateQueries({ queryKey: ["street-stats"] }); };
  const open = useMutation({ mutationFn: () => openSession(detail.set.id), onSuccess: () => { toast.success("Playing day is open"); refreshSet(); }, onError: errToast });
  const att = useMutation({ mutationFn: (status) => setAttendance(sessionId, status), onSuccess: () => refetch(), onError: errToast });
  const close = useMutation({ mutationFn: () => closeSession(sessionId), onSuccess: () => { toast.success("Day closed. Awards are ready in Rankings."); refreshSet(); reload(); }, onError: errToast });
  const fix = useMutation({ mutationFn: ({ id, action }) => correctMatch(id, action), onSuccess: () => { toast.success("Updated"); reload(); }, onError: errToast });

  if (!detail.session) return (
    <section className={`${card} text-center`}>
      <p className="font-heading text-3xl">{detail.set.day || "Match day"} · {detail.set.time}</p>
      <p className="mt-1 text-sm text-white/55">{detail.set.location || ""}</p>
      {detail.can_run ? <button type="button" onClick={() => open.mutate()} disabled={open.isPending} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[#BFFE00] px-5 text-sm font-black text-black">{open.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Open today's playing day</button>
        : <p className="mt-3 text-sm text-white/55">The organiser hasn't opened today's playing day yet.</p>}
    </section>
  );
  if (!sess) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-[#BFFE00]" />;
  const live = (sess.matches || []).find((m) => m.status === "live" || m.status === "ready");
  const closed = sess.session.status === "closed";
  const inList = (sess.attendance || []).filter((a) => a.status === "in");

  return (
    <div className="space-y-3">
      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">{closed ? "Closed" : "Today"} · {fmtDate(sess.session.date)}</p><p className="text-sm font-black">{inList.length} in · {(sess.matches || []).filter((m) => m.status === "finalized").length} games played</p></div>
          {detail.me?.member_id && !closed && (sess.my_attendance === "in"
            ? <button type="button" onClick={() => att.mutate("out")} className="min-h-11 rounded-xl bg-white/[.08] px-4 text-sm font-black">✓ You're in</button>
            : <button type="button" onClick={() => att.mutate("in")} className="min-h-11 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black">✋ I'm in</button>)}
        </div>
        {inList.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{inList.map((a) => <span key={a.member_id} className="rounded-full bg-white/[.06] px-2.5 py-1 text-xs">{a.name.split(" ")[0]}</span>)}</div>}
      </section>

      {detail.can_run && !closed && (live ? <LiveGame match={live} onChanged={reload} /> : <GameBuilder detail={detail} session={sess} onCreated={reload} />)}
      {!detail.can_run && live && (
        <section className={`${card} text-center`}><p className="text-xs font-black text-red-200">● LIVE · Game {live.seq}</p><p className="mt-1 font-heading text-4xl">{live.sides?.[0]?.name} {live.score?.A ?? 0} : {live.score?.B ?? 0} {live.sides?.[1]?.name}</p></section>
      )}

      {(sess.matches || []).filter((m) => m.status === "finalized").length > 0 && (
        <section className={card}>
          <h3 className="text-sm font-black">Games today</h3>
          <div className="mt-2 divide-y divide-white/[.06]">
            {(sess.matches || []).filter((m) => m.status === "finalized").map((m) => (
              <div key={m.id} className="flex items-center gap-2 py-2.5 text-sm">
                <span className="w-7 text-xs font-black text-white/40">#{m.seq}</span>
                <span className="min-w-0 flex-1 truncate"><b style={{ color: m.sides?.[0]?.color }}>{m.sides?.[0]?.name}</b> <b className="px-1">{m.score?.A ?? 0}-{m.score?.B ?? 0}</b> <b style={{ color: m.sides?.[1]?.color }}>{m.sides?.[1]?.name}</b></span>
                {detail.can_admin && !closed && <button type="button" onClick={() => fix.mutate({ id: m.id, action: "reopen" })} className="text-[11px] font-bold text-white/50 hover:text-white">Reopen</button>}
                {detail.can_admin && !closed && <button type="button" aria-label="Void game" onClick={() => { if (window.confirm("Void this game? It will not count in any stats.")) fix.mutate({ id: m.id, action: "void" }); }} className="grid h-8 w-8 place-items-center rounded-lg text-white/40 hover:text-red-300"><Trash2 className="h-4 w-4" /></button>}
              </div>
            ))}
          </div>
        </section>
      )}

      {detail.can_run && !closed && !live && (sess.matches || []).some((m) => m.status === "finalized") && (
        <button type="button" onClick={() => { if (window.confirm("Close today? Awards and the day report will be generated.")) close.mutate(); }} disabled={close.isPending} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#BFFE00]/40 text-sm font-black text-[#BFFE00]"><Flag className="h-4 w-4" />Close the day and give awards</button>
      )}
    </div>
  );
}

// ---------- Rankings ----------
function RankingsTab({ detail, sessionId: forced }) {
  const [scope, setScope] = useState(forced ? "session" : detail.session ? "session" : "all");
  const sessionId = forced || detail.session?.id || null;
  const effScope = scope === "session" && !sessionId ? "all" : scope;
  const { data: st, isLoading } = useQuery({ queryKey: ["street-stats", detail.set.id, effScope, sessionId], queryFn: () => getStats(detail.set.id, effScope, effScope === "session" ? sessionId : null, null), staleTime: 15000 });
  const label = effScope === "session" ? "Day" : effScope === "month" ? "Month" : "All-time";
  const awardRows = st ? AWARDS.map(([k, , title, line]) => st.awards?.[k] && { name: `${title}: ${st.awards[k].name}`, team: line(st.awards[k]), value: "" }).filter(Boolean) : [];
  const shareAwards = () => renderLeadersCard({ competition: `${detail.set.name} · ${label}`, title: "SKOR Ballers awards", unit: "", rows: awardRows.slice(0, 8) });
  const shareTable = () => renderLeadersCard({ competition: `${detail.set.name} · ${label}`, title: "Top players", unit: "goals", rows: (st?.players || []).slice().sort((a, b) => b.g - a.g || b.a - a.a).slice(0, 8).map((p) => ({ name: p.name, team: `${p.mp} games · ${p.w} wins · ${p.a} assists`, value: p.g })) });

  return (
    <div className="space-y-3">
      {!forced && <div className="flex gap-1 rounded-2xl border border-white/10 bg-[#0D1310] p-1">{[["session", "Today", !!sessionId], ["month", "This month", true], ["all", "All time", true]].map(([k, l, ok]) => ok && <button key={k} type="button" onClick={() => setScope(k)} className={`min-h-10 flex-1 rounded-xl text-xs font-black ${effScope === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}>{l}</button>)}</div>}
      {isLoading || !st ? <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-[#BFFE00]" /> : st.matches === 0 ? <p className={`${card} text-center text-sm text-white/55`}>No finished games yet. Stats appear after the first game ends.</p> : (
        <>
          <section className="grid grid-cols-3 gap-2 text-center">
            {[["Games", st.matches], ["Goals", st.goals], ["Players", st.players_count], ["Goals/game", st.goals_per_game ?? "–"], ["Assists", st.assists], ["Clean sheets", st.clean_sheets]].map(([l, v]) => <div key={l} className="rounded-2xl border border-white/10 bg-[#0D1310] p-3"><p className="font-heading text-3xl leading-none">{v}</p><p className="mt-1 text-[10px] text-white/50">{l}</p></div>)}
          </section>
          <section className="space-y-2">
            {AWARDS.map(([k, icon, title, line]) => st.awards?.[k] && (
              <div key={k} className="flex items-center gap-3 rounded-2xl border border-[#BFFE00]/25 bg-[linear-gradient(135deg,rgba(191,254,0,.12),rgba(191,254,0,.02))] p-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#BFFE00] text-xl">{icon}</span>
                <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[.16em] text-[#BFFE00]">{title}</p><p className="truncate font-black">{st.awards[k].name}</p><p className="text-xs text-white/55">{line(st.awards[k])}</p></div>
              </div>
            ))}
            {!st.awards?.king && <p className="text-[11px] text-white/45">King of the Pitch and Winning Machine need at least {st.min_matches_for_rate_awards} games.</p>}
            {TEAM_AWARDS.some(([k]) => st.awards?.[k]) && <div className="grid grid-cols-2 gap-2">{TEAM_AWARDS.map(([k, icon, title, line]) => st.awards?.[k] && <div key={k} className="rounded-2xl border border-white/10 bg-[#0D1310] p-3"><p className="text-[10px] font-black uppercase tracking-wider text-white/50">{icon} {title}</p><p className="mt-1 truncate text-sm font-black" style={{ color: st.awards[k].color }}>{st.awards[k].name}</p><p className="text-[11px] text-white/50">{line(st.awards[k])}</p></div>)}</div>}
          </section>
          <div className="flex flex-wrap justify-end gap-2">
            {awardRows.length > 0 && <ShareImageButton render={shareAwards} title={`${detail.set.name} awards`} url={window.location.href} filename="street-set-awards.png" label="Share awards" />}
            <ShareImageButton render={shareTable} title={`${detail.set.name} top players`} url={window.location.href} filename="street-set-table.png" label="Share table" />
          </div>
          <section className={`${card} overflow-x-auto p-0`}>
            <table className="w-full min-w-[480px] text-sm">
              <thead><tr className="text-[10px] uppercase tracking-wider text-white/45">{["#", "Player", "MP", "W", "D", "L", "G", "A", "CS", "Rtg"].map((h) => <th key={h} className={`px-2 py-2.5 ${h === "Player" ? "text-left" : "text-center"}`}>{h}</th>)}</tr></thead>
              <tbody>{st.players.map((p, i) => <tr key={p.member_id} className="border-t border-white/[.05]"><td className="px-2 py-2 text-center text-white/45">{i + 1}</td><td className="max-w-[140px] truncate px-2 py-2 font-bold">{p.name}</td>{[p.mp, p.w, p.d, p.l, p.g, p.a, p.clean_sheets].map((v, j) => <td key={j} className="px-2 py-2 text-center">{v}</td>)}<td className="px-2 py-2 text-center font-black text-[#BFFE00]">{Number(p.rating).toFixed(1)}</td></tr>)}</tbody>
            </table>
            <p className="px-3 pb-3 text-[10px] text-white/40">{st.rating_note}</p>
          </section>
          {st.teams.length > 0 && (
            <section className={`${card} overflow-x-auto p-0`}>
              <p className="px-3 pt-3 text-sm font-black">{effScope === "session" ? "Teams today (by exact lineup)" : "Permanent teams"}</p>
              <table className="w-full min-w-[420px] text-sm"><thead><tr className="text-[10px] uppercase tracking-wider text-white/45">{["Team", "MP", "W", "D", "L", "GF", "GA", "Pts"].map((h) => <th key={h} className={`px-2 py-2.5 ${h === "Team" ? "text-left" : "text-center"}`}>{h}</th>)}</tr></thead>
                <tbody>{st.teams.map((t) => <tr key={t.key} className="border-t border-white/[.05]"><td className="max-w-[180px] truncate px-2 py-2 font-bold" style={{ color: t.color }}>{t.name}</td>{[t.mp, t.w, t.d, t.l, t.gf, t.ga].map((v, j) => <td key={j} className="px-2 py-2 text-center">{v}</td>)}<td className="px-2 py-2 text-center font-black">{t.pts}</td></tr>)}</tbody></table>
            </section>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Players ----------
function PlayersTab({ detail, refreshSet }) {
  const [name, setName] = useState("");
  const [teamDraft, setTeamDraft] = useState(null);
  const add = useMutation({ mutationFn: () => addGuest(detail.set.id, name), onSuccess: () => { setName(""); toast.success("Player added"); refreshSet(); }, onError: errToast });
  const act = useMutation({ mutationFn: ({ id, action, value }) => manageMember(id, action, value), onSuccess: () => refreshSet(), onError: errToast });
  const team = useMutation({ mutationFn: (t) => saveTeam(detail.set.id, t), onSuccess: () => { setTeamDraft(null); toast.success("Team saved"); refreshSet(); }, onError: errToast });
  const link = `${window.location.origin}/ballers/${detail.set.slug}${detail.set.invite_code ? `?code=${detail.set.invite_code}` : ""}`;
  const active = detail.members.filter((m) => m.status === "active");
  const pending = detail.members.filter((m) => m.status === "pending");
  return (
    <div className="space-y-3">
      {detail.can_run && (
        <section className={card}>
          <h3 className="text-sm font-black">Invite players</h3>
          <p className="text-xs text-white/55">Players open the link, sign in and join. Their stats follow their SKOR profile.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(`Join ${detail.set.name} on SKOR Ballers: ${link}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#25D366] text-sm font-black text-[#04210F]">WhatsApp</a>
            <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(link); toast.success("Invite link copied"); } catch { toast.error("Could not copy"); } }} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-white/[.08] text-sm font-black"><Copy className="h-4 w-4" />Copy link</button>
          </div>
          <div className="mt-3 flex gap-2"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a player who isn't on SKOR yet" className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-black/30 px-3 text-sm" maxLength={40} /><button type="button" onClick={() => add.mutate()} disabled={name.trim().length < 2 || add.isPending} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black disabled:opacity-50"><UserPlus className="h-4 w-4" />Add</button></div>
        </section>
      )}
      {detail.can_admin && pending.length > 0 && (
        <section className={card}><h3 className="text-sm font-black">Waiting for approval ({pending.length})</h3>
          {pending.map((m) => <div key={m.id} className="mt-2 flex items-center gap-2 text-sm"><span className="flex-1">{m.name}</span><button type="button" onClick={() => act.mutate({ id: m.id, action: "approve" })} className="min-h-9 rounded-lg bg-[#BFFE00] px-3 text-xs font-black text-black">Approve</button><button type="button" onClick={() => act.mutate({ id: m.id, action: "remove" })} className="min-h-9 rounded-lg bg-white/[.07] px-3 text-xs font-black">Decline</button></div>)}
        </section>
      )}
      <section className={card}>
        <h3 className="flex items-center gap-1.5 text-sm font-black"><Users className="h-4 w-4" />Players ({active.length})</h3>
        <div className="mt-2 divide-y divide-white/[.06]">
          {active.map((m) => (
            <div key={m.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{m.name}{!m.is_user && <span className="ml-1.5 text-[10px] text-white/40">guest</span>}</span>
              {detail.can_admin && m.role !== "owner" ? (
                <>
                  <select aria-label={`Role for ${m.name}`} value={m.role} onChange={(e) => act.mutate({ id: m.id, action: "role", value: e.target.value })} className="min-h-9 rounded-lg border border-white/10 bg-black/30 px-2 text-xs"><option value="member">Player</option><option value="scorekeeper">Scorekeeper</option><option value="admin">Admin</option></select>
                  <button type="button" aria-label={`Remove ${m.name}`} onClick={() => { if (window.confirm(`Remove ${m.name}? Their past stats stay.`)) act.mutate({ id: m.id, action: "remove" }); }} className="grid h-9 w-9 place-items-center rounded-lg text-white/40 hover:text-red-300"><Trash2 className="h-4 w-4" /></button>
                </>
              ) : <span className="rounded-full bg-white/[.06] px-2 py-0.5 text-[10px] font-black uppercase text-white/60">{m.role === "member" ? "player" : m.role}</span>}
            </div>
          ))}
        </div>
      </section>
      {detail.set.team_mode !== "fresh" && (
        <section className={card}>
          <div className="flex items-center justify-between"><h3 className="flex items-center gap-1.5 text-sm font-black"><Shield className="h-4 w-4" />Permanent teams</h3>{detail.can_admin && <button type="button" onClick={() => setTeamDraft({ name: "", color: SIDE_COLORS[0][1], members: [], captain_member_id: "" })} className="text-xs font-black text-[#BFFE00]">+ New team</button>}</div>
          {detail.teams.length === 0 && !teamDraft && <p className="mt-2 text-xs text-white/50">No permanent teams yet. Teams keep their name, results and table across playing days.</p>}
          {detail.teams.map((t) => <button key={t.id} type="button" disabled={!detail.can_admin} onClick={() => setTeamDraft({ ...t })} className="mt-2 flex w-full items-center gap-2 rounded-xl bg-white/[.04] p-3 text-left text-sm"><span className="h-3 w-3 rounded-full" style={{ background: t.color }} /><b className="flex-1">{t.name}</b><span className="text-xs text-white/50">{t.members.length} players</span></button>)}
          {teamDraft && (
            <div className="mt-3 rounded-2xl border border-white/15 p-3">
              <div className="flex gap-2"><input value={teamDraft.name} onChange={(e) => setTeamDraft({ ...teamDraft, name: e.target.value })} placeholder="Team name" className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 px-3 text-sm" /></div><div className="mt-2"><ColorPick label="Team colour" kits={detail.set.kit_colors || []} value={teamDraft.color} onChange={(c) => setTeamDraft({ ...teamDraft, color: c })} /></div>
              <div className="mt-2 flex flex-wrap gap-1.5">{active.map((m) => { const on = teamDraft.members.includes(m.id); return <button key={m.id} type="button" onClick={() => setTeamDraft({ ...teamDraft, members: on ? teamDraft.members.filter((x) => x !== m.id) : [...teamDraft.members, m.id] })} className={`min-h-9 rounded-lg px-2.5 text-xs font-bold ${on ? "bg-[#BFFE00] text-black" : "bg-white/[.06]"}`}>{m.name.split(" ")[0]}</button>; })}</div>
              <select value={teamDraft.captain_member_id || ""} onChange={(e) => setTeamDraft({ ...teamDraft, captain_member_id: e.target.value })} className="mt-2 min-h-10 w-full rounded-lg border border-white/15 bg-black/30 px-2 text-xs"><option value="">No captain</option>{active.filter((m) => teamDraft.members.includes(m.id)).map((m) => <option key={m.id} value={m.id}>Captain: {m.name}</option>)}</select>
              <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => setTeamDraft(null)} className="min-h-10 rounded-lg bg-white/[.07] text-xs font-black">Cancel</button><button type="button" onClick={() => team.mutate({ id: teamDraft.id, name: teamDraft.name, color: teamDraft.color, members: teamDraft.members, captain_member_id: teamDraft.captain_member_id || "" })} disabled={!teamDraft.name.trim()} className="min-h-10 rounded-lg bg-[#BFFE00] text-xs font-black text-black disabled:opacity-50">Save team</button></div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// ---------- Settings ----------
function SettingsTab({ detail, refreshSet }) {
  const s = detail.set;
  const [f, setF] = useState({ name: s.name, location_name: s.location || "", team_size: s.team_size, match_minutes: s.match_minutes, team_mode: s.team_mode, visibility: s.visibility, membership_policy: s.membership_policy });
  const save = useMutation({ mutationFn: () => updateSet(s.id, f), onSuccess: () => { toast.success("Settings saved"); refreshSet(); }, onError: errToast });
  const leave = useMutation({ mutationFn: () => leaveSet(s.id), onSuccess: () => { toast.success("You left the group"); refreshSet(); }, onError: errToast });
  const input = "mt-1 w-full rounded-xl border border-white/15 bg-black/30 p-3 text-sm";
  if (!detail.can_admin) return detail.me?.member_id ? <button type="button" onClick={() => { if (window.confirm("Leave this group? Your stats stay in its history.")) leave.mutate(); }} className="min-h-11 w-full rounded-xl border border-red-400/30 text-sm font-black text-red-300">Leave Set</button> : null;
  return (
    <div className="space-y-3">
    <ProfileEditor detail={detail} refreshSet={refreshSet} />
    <section className={`${card} space-y-3`}>
      <label className="block text-xs font-bold">Name<input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="block text-xs font-bold">Location<input className={input} value={f.location_name} onChange={(e) => setF({ ...f, location_name: e.target.value })} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-bold">Format<select className={input} value={f.team_size} onChange={(e) => setF({ ...f, team_size: Number(e.target.value) })}>{[4, 5, 6, 7, 8, 11].map((n) => <option key={n} value={n}>{n}v{n}</option>)}</select></label>
        <label className="block text-xs font-bold">Game length<select className={input} value={f.match_minutes} onChange={(e) => setF({ ...f, match_minutes: Number(e.target.value) })}>{[5, 7, 10, 12, 15, 20].map((n) => <option key={n} value={n}>{n} min</option>)}<option value={0}>Unlimited</option></select></label>
      </div>
      <label className="block text-xs font-bold">Teams<select className={input} value={f.team_mode} onChange={(e) => setF({ ...f, team_mode: e.target.value })}><option value="mixed">Both</option><option value="fresh">Fresh every game</option><option value="permanent">Permanent</option></select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-bold">Visibility<select className={input} value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="public">Public</option><option value="private">Private</option></select></label>
        <label className="block text-xs font-bold">Joining<select className={input} value={f.membership_policy} onChange={(e) => setF({ ...f, membership_policy: e.target.value })}><option value="open">Open</option><option value="approval">Approval</option><option value="invite">Invite code</option></select></label>
      </div>
      {s.invite_code && <p className="text-xs text-white/55">Invite code: <b className="text-white">{s.invite_code}</b></p>}
      <button type="button" onClick={() => save.mutate()} disabled={save.isPending} className="min-h-12 w-full rounded-2xl bg-[#BFFE00] text-sm font-black text-black">Save settings</button>
    </section>
    </div>
  );
}

// ---------- Page ----------
export default function StreetSetPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "today";
  const [historySession, setHistorySession] = useState(null);
  const { data: detail, isLoading, error, refetch } = useQuery({ queryKey: ["street-set", slug], queryFn: () => getSet(slug), retry: false });
  const refreshSet = () => { refetch(); qc.invalidateQueries({ queryKey: ["street-session"] }); qc.invalidateQueries({ queryKey: ["street-sets"] }); };
  const join = useMutation({ mutationFn: () => joinSet(slug, params.get("code")), onSuccess: (r) => { toast.success(r.status === "pending" ? "Request sent. The organiser will approve you." : "You're in the group!"); refreshSet(); }, onError: errToast });
  const { data: badge, refetch: refetchBadge } = useQuery({ queryKey: ["ballers-badge", slug], enabled: !!slug, queryFn: async () => { const { data } = await supabase.rpc("skor_ballers_badge", { p_slug: slug }); return data || null; } });
  usePageMeta({ title: detail?.set ? `${detail.set.name} | SKOR Ballers` : "SKOR Ballers | SKOR Africa" });
  const setTab = (t) => setParams((prev) => { const n = new URLSearchParams(prev); n.set("tab", t); return n; }, { replace: true });
  const tabs = useMemo(() => [["today", "Today"], ["about", "About"], ["rankings", "Rankings"], ["players", "Players"], ["history", "History"], ...(detail?.me?.member_id ? [["settings", "Settings"]] : [])], [detail?.me?.member_id]);

  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#070B08]"><Loader2 className="h-7 w-7 animate-spin text-[#BFFE00]" /></div>;
  if (error || !detail) return <div className="grid min-h-screen place-items-center bg-[#070B08] px-4 text-center text-white"><div><p className="text-lg font-black">Group not found</p><Link to="/ballers" className="mt-3 inline-block text-sm font-black text-[#BFFE00]">Browse SKOR Ballers</Link></div></div>;
  const s = detail.set;
  const member = !!detail.me?.member_id && detail.me?.status !== "pending";
  const pendingMe = detail.me?.status === "pending";

  return (
    <div className="min-h-screen bg-[#070B08] pb-28 text-white">
      <div className="mx-auto max-w-2xl px-4 py-4">
        <Link to="/ballers" className="mb-3 inline-flex items-center gap-1 text-xs font-bold text-white/55"><ChevronLeft className="h-4 w-4" />SKOR Ballers</Link>
        <header className="relative overflow-hidden rounded-[2rem] border border-[#BFFE00]/25 bg-[radial-gradient(circle_at_90%_0%,rgba(191,254,0,.25),transparent_55%),linear-gradient(135deg,#123A22,#0A140E)] p-5">
          {s.cover && <><img src={s.cover} alt="" className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-[#070B08] via-[#070B08]/80 to-[#070B08]/30" /></>}
          <div className="relative">
          {s.logo && <img src={s.logo} alt="" className="mb-3 h-14 w-14 rounded-2xl border-2 border-black/40 object-cover" />}
          <div className="flex flex-wrap items-center gap-2"><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#D9FF74]">{badge?.tier && badge.tier !== "open" ? TIERS[badge.tier].name : "SKOR Ballers"} · {s.team_size}v{s.team_size}</p><TierBadge tier={badge?.tier} verified={badge?.verified} /></div>
          <h1 className="mt-1 font-heading text-4xl leading-none">{s.name}</h1>
          <p className="mt-1 text-sm text-white/65">{[scheduleText(s), s.location, s.match_minutes ? `${s.match_minutes}-min games` : "Unlimited games", s.team_mode === "mixed" ? "fresh or permanent teams" : `${s.team_mode} teams`].filter(Boolean).join(" · ")}</p>
          {!member && (
            user
              ? <button type="button" onClick={() => join.mutate()} disabled={join.isPending || pendingMe} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black disabled:opacity-60">{pendingMe ? "Waiting for approval" : s.membership_policy === "invite" && !params.get("code") ? "Invite only" : "Join this group"}</button>
              : <Link to={`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black">Sign in to join</Link>
          )}
          </div>
        </header>

        {badge?.is_platform_admin && <AdminLevel badge={badge} onDone={refetchBadge} />}
        {!detail.can_view ? <p className={`${card} mt-4 text-center text-sm text-white/60`}>This group is private. Join to see games and stats.</p> : (
          <>
            <nav className="sticky top-16 z-10 -mx-4 mt-4 bg-[#070B08]/95 px-4 py-2 backdrop-blur">
              <div className="flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-[#0D1310] p-1 [scrollbar-width:none]">
                {tabs.map(([k, l]) => <button key={k} type="button" onClick={() => { setTab(k); setHistorySession(null); }} className={`min-h-10 shrink-0 flex-1 rounded-xl px-3 text-xs font-black ${tab === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}>{l}</button>)}
              </div>
            </nav>
            <div className="mt-2">
              {tab === "today" && <TodayTab detail={detail} refreshSet={refreshSet} />}
              {tab === "about" && <AboutTab detail={detail} />}
              {tab === "rankings" && <RankingsTab detail={detail} />}
              {tab === "players" && <PlayersTab detail={detail} refreshSet={refreshSet} />}
              {tab === "history" && (historySession
                ? <div className="space-y-2"><button type="button" onClick={() => setHistorySession(null)} className="inline-flex items-center gap-1 text-xs font-bold text-white/55"><ChevronLeft className="h-4 w-4" />All playing days</button><p className="font-heading text-2xl">{fmtDate(historySession.date)}</p><RankingsTab key={historySession.id} detail={detail} sessionId={historySession.id} /></div>
                : <section className={card}><h3 className="text-sm font-black">Playing days</h3>{detail.sessions.length === 0 ? <p className="mt-2 text-sm text-white/50">No playing days yet.</p> : <div className="mt-2 divide-y divide-white/[.06]">{detail.sessions.map((x) => <button key={x.id} type="button" onClick={() => setHistorySession(x)} className="flex w-full items-center justify-between py-3 text-left text-sm"><span className="font-bold">{fmtDate(x.date)}</span><span className="text-xs text-white/50">{x.matches} games · {x.status === "closed" ? "awards given" : "open"} →</span></button>)}</div>}</section>)}
              {tab === "settings" && <SettingsTab detail={detail} refreshSet={refreshSet} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** SKOR admins only: set the level (Ballers / Stars / Elite), verified badge and featured placement. */
function AdminLevel({ badge, onDone }) {
  const [busy, setBusy] = useState(false);
  const save = async (patch) => {
    setBusy(true);
    const next = { tier: badge.tier, verified: badge.verified, featured: badge.featured, ...patch };
    const { error } = await supabase.rpc("skor_ballers_set_tier", { p_set: badge.id, p_tier: next.tier, p_verified: next.verified, p_featured: next.featured });
    setBusy(false);
    if (error) toast.error(error.message); else { toast.success("Level updated"); onDone?.(); }
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-sky-400/25 bg-sky-400/5 p-3 text-xs">
      <span className="font-black uppercase tracking-widest text-sky-300">SKOR admin</span>
      {["open", "stars", "elite"].map((t) => <button key={t} type="button" disabled={busy} onClick={() => save({ tier: t })} className={`rounded-full px-3 py-1 font-black ${badge.tier === t ? "bg-[#BFFE00] text-black" : "bg-white/10"}`}>{TIERS[t].name}</button>)}
      <label className="flex items-center gap-1"><input type="checkbox" disabled={busy} checked={!!badge.verified} onChange={(e) => save({ verified: e.target.checked })} />Verified</label>
      <label className="flex items-center gap-1"><input type="checkbox" disabled={busy} checked={!!badge.featured} onChange={(e) => save({ featured: e.target.checked })} />Featured</label>
    </div>
  );
}
