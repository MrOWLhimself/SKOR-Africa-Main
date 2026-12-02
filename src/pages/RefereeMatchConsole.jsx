import React, { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronLeft, FileText, Loader2, Lock, Square } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { recordCoreMatchEvent } from "@/lib/coreMatchService";
import { addIncident, fmtDate, loadConsole, roleLabel } from "@/lib/refereeService";
import { OfficialCheckinCode } from "@/components/fanleague/CheckinCodes";

const DISCIPLINE = [["yellow_card", "Yellow card", "bg-yellow-400 text-black"], ["red_card", "Red card", "bg-red-600 text-white"], ["second_yellow_red", "Second yellow", "bg-orange-500 text-black"], ["injury", "Injury", "bg-white/10"]];
const FULL = [["goal", "Goal", "bg-primary text-black"], ["penalty_goal", "Penalty goal", "bg-primary text-black"], ["own_goal", "Own goal", "bg-white/10"], ["penalty_miss", "Penalty missed", "bg-white/10"], ["substitution", "Substitution", "bg-sky-500 text-black"]];
const LABEL = { goal: "Goal", penalty_goal: "Penalty goal", own_goal: "Own goal", penalty_miss: "Penalty missed", yellow_card: "Yellow card", red_card: "Red card", second_yellow_red: "Second yellow", substitution: "Substitution", injury: "Injury", incident: "Incident" };
const INCIDENTS = [["misconduct", "Misconduct"], ["crowd", "Crowd trouble"], ["protest", "Protest"], ["injury", "Serious injury"], ["delay", "Delay / stoppage"], ["facility", "Pitch or facility"], ["other", "Other"]];

/** /referee/match/:matchId: the official's match-day screen. What they can record depends on the competition's rights. */
export default function RefereeMatchConsole() {
  const { matchId } = useParams();
  const qc = useQueryClient();
  usePageMeta({ title: "Match console | SKOR Africa", description: "Referee match console.", robots: "noindex, nofollow" });
  const { data, isLoading, error } = useQuery({ queryKey: ["ref-console", matchId], queryFn: () => loadConsole(matchId), refetchInterval: 15000 });
  const [type, setType] = useState(null), [team, setTeam] = useState(""), [player, setPlayer] = useState(""), [related, setRelated] = useState(""), [minute, setMinute] = useState(""), [busy, setBusy] = useState(false);
  const [inc, setInc] = useState({ type: "misconduct", minute: "", severity: "NORMAL", description: "" });
  const m = data?.match;
  const players = useMemo(() => (data?.players || []).filter((p) => !team || p.team_id === team), [data, team]);
  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error || !m) return <div className="mx-auto max-w-xl p-10 text-center"><p className="font-bold">{error?.message || "Match not found"}</p><Link to="/referee-dashboard" className="mt-3 inline-block font-bold text-primary">Referee dashboard</Link></div>;
  const live = ["live", "half time", "halftime"].includes(String(m.status || "").toLowerCase());
  const actions = data.rights === "full" ? [...FULL, ...DISCIPLINE] : DISCIPLINE;
  const refresh = () => qc.invalidateQueries({ queryKey: ["ref-console", matchId] });
  const teamName = (id) => (id === m.home_id ? m.home : id === m.away_id ? m.away : "");
  const record = async () => {
    if (!type || !team) return toast.error("Choose the event and the team.");
    if (type !== "injury" && !player) return toast.error("Choose the player.");
    setBusy(true);
    try {
      const p = data.players.find((x) => x.id === player), r = data.players.find((x) => x.id === related);
      await recordCoreMatchEvent({ match_id: matchId, team_id: team, tournament_player_id: player || null, player_name: p?.name || null, related_tournament_player_id: related || null, related_player_name: r?.name || null,
        event_type: type, minute: Number(minute) || 0, metadata: { recorded_by_role: data.assignment?.role || "organiser", source: "referee_console" } });
      toast.success(`${LABEL[type]} recorded`); setType(null); setPlayer(""); setRelated(""); setMinute(""); refresh();
    } catch (e) { toast.error(e.message || "Could not record"); } finally { setBusy(false); }
  };
  const saveIncident = async () => {
    setBusy(true);
    try { await addIncident(matchId, { type: inc.type, description: inc.description, minute: Number(inc.minute) || null, severity: inc.severity }); toast.success("Incident logged for the organiser"); setInc({ type: "misconduct", minute: "", severity: "NORMAL", description: "" }); refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const lineup = (id) => (data.players || []).filter((p) => p.team_id === id);
  const centre = ["referee", "centre_referee"].includes(data.assignment?.role);
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      <Link to="/referee-dashboard" className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground"><ChevronLeft className="h-4 w-4" />Referee dashboard</Link>
      <header className="rounded-3xl border border-border bg-card p-5 text-center">
        <p className="text-[11px] font-black uppercase tracking-[.2em] text-primary">{data.assignment ? roleLabel(data.assignment.role) : "Organiser view"} · {m.status || "Scheduled"}</p>
        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3"><p className="text-right font-heading text-2xl sm:text-3xl">{m.home}</p><p className="font-heading text-4xl text-primary sm:text-5xl">{m.home_score ?? 0}–{m.away_score ?? 0}</p><p className="text-left font-heading text-2xl sm:text-3xl">{m.away}</p></div>
        <p className="mt-1 text-xs text-muted-foreground">{fmtDate(m.date, m.time)} · {m.venue || "Venue TBC"}{m.round ? ` · ${m.round}` : ""}</p>
      </header>
      {m?.tournament_id && <OfficialCheckinCode tournamentId={m.tournament_id} matchId={m.id} />}

      {data.can_record ? (
        <section className="space-y-3 rounded-2xl border border-primary/30 bg-primary/[.04] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-heading text-2xl">Record</h2><span className="text-xs text-muted-foreground">{data.rights === "full" ? "Full match recording" : "Cards and incidents"} · goes straight to the official match record</span></div>
          {!live && <p className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200"><Lock className="h-4 w-4" />Recording opens when the organiser starts the match.</p>}
          <div className="flex flex-wrap gap-2">{actions.map(([k, l, c]) => <button key={k} type="button" disabled={!live} onClick={() => setType(k)} className={`min-h-11 rounded-xl px-4 text-sm font-black disabled:opacity-40 ${c} ${type === k ? "ring-2 ring-white" : ""}`}>{l}</button>)}</div>
          {type && (
            <div className="grid gap-2 sm:grid-cols-4">
              <select value={team} onChange={(e) => { setTeam(e.target.value); setPlayer(""); setRelated(""); }} className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm"><option value="">Team…</option><option value={m.home_id}>{m.home}</option><option value={m.away_id}>{m.away}</option></select>
              <select value={player} onChange={(e) => setPlayer(e.target.value)} className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm"><option value="">{type === "substitution" ? "Player off…" : "Player…"}</option>{players.map((p) => <option key={p.id} value={p.id}>{p.number ? `${p.number} · ` : ""}{p.name}</option>)}</select>
              {["goal", "penalty_goal", "substitution"].includes(type) ? <select value={related} onChange={(e) => setRelated(e.target.value)} className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm"><option value="">{type === "substitution" ? "Player on…" : "Assist (optional)"}</option>{players.filter((p) => p.id !== player).map((p) => <option key={p.id} value={p.id}>{p.number ? `${p.number} · ` : ""}{p.name}</option>)}</select> : <span />}
              <input type="number" min={0} max={130} value={minute} onChange={(e) => setMinute(e.target.value)} placeholder="Minute" className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm" />
              <button type="button" disabled={busy} onClick={record} className="min-h-11 rounded-xl bg-primary font-black text-black sm:col-span-4">{busy ? "Saving…" : `Record ${LABEL[type].toLowerCase()}`}</button>
            </div>
          )}
        </section>
      ) : (
        <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">{data.rights === "view" ? "This competition records the match on the organiser's Match Desk. You can follow the events here, log incidents and file your report after full time." : data.assignment?.status === "pending" ? "Accept the assignment on your dashboard to record during the match." : "Only the referee or match commissioner records during the match."}</p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-heading text-2xl">Events</h2>
          {(data.events || []).length ? <ol className="mt-2 divide-y divide-border/50 text-sm">{data.events.map((e) => <li key={e.id} className="flex items-center gap-3 py-2"><span className="w-10 text-right font-black tabular-nums text-primary">{e.minute ?? ""}'</span>{["yellow_card", "red_card", "second_yellow_red"].includes(String(e.type).toLowerCase()) && <Square className={`h-4 w-4 ${String(e.type).toLowerCase() === "yellow_card" ? "fill-yellow-400 text-yellow-400" : "fill-red-600 text-red-600"}`} />}<span className="flex-1"><b>{LABEL[String(e.type).toLowerCase()] || e.type}</b> · {e.player || ""}{e.related ? ` (${e.related})` : ""} <span className="text-muted-foreground">· {teamName(e.team_id)}</span></span></li>)}</ol> : <p className="mt-2 text-sm text-muted-foreground">No events yet.</p>}
        </section>
        <section className="space-y-2 rounded-2xl border border-border bg-card p-4">
          <h2 className="flex items-center gap-2 font-heading text-2xl"><AlertTriangle className="h-5 w-5 text-amber-300" />Incidents</h2>
          {(data.incidents || []).map((i) => <p key={i.id} className="rounded-xl border border-border/60 p-2 text-xs"><b className="uppercase">{i.type}</b>{i.minute ? ` · ${i.minute}'` : ""} · {i.severity} — {i.description}</p>)}
          {data.assignment && data.assignment.status !== "pending" && (
            <div className="grid gap-2 sm:grid-cols-3">
              <select value={inc.type} onChange={(e) => setInc({ ...inc, type: e.target.value })} className="min-h-10 rounded-xl border border-border bg-background px-2 text-sm">{INCIDENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input type="number" value={inc.minute} onChange={(e) => setInc({ ...inc, minute: e.target.value })} placeholder="Minute" className="min-h-10 rounded-xl border border-border bg-background px-2 text-sm" />
              <select value={inc.severity} onChange={(e) => setInc({ ...inc, severity: e.target.value })} className="min-h-10 rounded-xl border border-border bg-background px-2 text-sm">{["LOW", "NORMAL", "HIGH", "CRITICAL"].map((s) => <option key={s}>{s}</option>)}</select>
              <textarea rows={2} value={inc.description} onChange={(e) => setInc({ ...inc, description: e.target.value })} placeholder="What happened (shared with the organiser only)" className="rounded-xl border border-border bg-background p-2 text-sm sm:col-span-3" />
              <button type="button" disabled={busy || inc.description.trim().length < 3} onClick={saveIncident} className="min-h-10 rounded-xl border border-border text-sm font-bold sm:col-span-3">Log incident</button>
            </div>
          )}
        </section>
      </div>

      <section className="grid gap-4 md:grid-cols-2">{[[m.home_id, m.home], [m.away_id, m.away]].map(([id, name]) => (
        <div key={id} className="rounded-2xl border border-border bg-card p-4"><h3 className="font-heading text-xl">{name}</h3><ol className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">{lineup(id).map((p) => <li key={p.id} className="truncate"><span className="inline-block w-7 font-black text-primary">{p.number ?? ""}</span>{p.name}</li>)}</ol>{!lineup(id).length && <p className="text-sm text-muted-foreground">No registered players.</p>}</div>
      ))}</section>

      {centre && String(m.status || "").toLowerCase() === "completed" && <Link to={`/referee/report/${encodeURIComponent(matchId)}`} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-5 font-black text-black"><FileText className="h-4 w-4" />Write the referee report</Link>}
    </div>
  );
}
