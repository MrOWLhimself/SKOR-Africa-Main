import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRightLeft, CalendarClock, CheckCircle2, ClipboardList, Clock3, Hash, Loader2, ShieldAlert, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import GuardianConsentTask from "@/components/organizer/GuardianConsentTask";
import CoachRequestsTask from "@/components/organizer/CoachRequestsTask";

const LINEUP = {
  MISSING: ["No lineup", "bg-red-500/15 text-red-300"],
  DRAFT: ["Draft only", "bg-amber-500/15 text-amber-300"],
  SUBMITTED: ["Waiting for you", "bg-primary/20 text-primary"],
  CHANGES_REQUESTED: ["Changes asked", "bg-amber-500/15 text-amber-300"],
  APPROVED: ["Approved", "bg-emerald-500/15 text-emerald-300"],
  LOCKED: ["Locked", "bg-emerald-500/15 text-emerald-300"],
  FINALIZED: ["Locked", "bg-emerald-500/15 text-emerald-300"],
  MATCH_STARTED: ["In play", "bg-emerald-500/15 text-emerald-300"],
};
const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "");
const naira = (n) => `₦${Number(n || 0).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;

function Pill({ status }) {
  const [label, cls] = LINEUP[status] || [String(status || "").toLowerCase().replace(/_/g, " "), "bg-white/10 text-muted-foreground"];
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${cls}`}>{label}</span>;
}

function Task({ icon: Icon, title, count, tone = "primary", children, action }) {
  const ring = tone === "red" ? "border-red-500/30" : tone === "amber" ? "border-amber-500/30" : "border-border";
  return (
    <section className={`rounded-2xl border ${ring} bg-card p-4`}>
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${tone === "red" ? "text-red-400" : tone === "amber" ? "text-amber-400" : "text-primary"}`} />
        <h3 className="font-bold">{title}</h3>
        <span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-xs font-black">{count}</span>
      </div>
      <div className="mt-3 space-y-1.5 text-sm">{children}</div>
      {action && <div className="mt-3">{action}</div>}
    </section>
  );
}

/** Organiser "Today": what needs attention in this competition right now, with a link to the screen that handles it. */
export default function OrganizerTodayPanel({ tournamentId, onOpenTab }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["org-today", tournamentId],
    enabled: !!tournamentId,
    refetchInterval: 60000,
    queryFn: async () => { const { data: d, error: e } = await supabase.rpc("skor_org_today", { p_tournament_id: tournamentId }); if (e) throw e; return d; },
  });
  // Fixture checks (undated fixtures, odd kick-off times, missing shirt numbers). Optional: hidden if not available.
  const { data: checks } = useQuery({
    queryKey: ["org-schedule-checks", tournamentId],
    enabled: !!tournamentId,
    retry: false,
    refetchInterval: 300000,
    queryFn: async () => { const { data: d, error: e } = await supabase.rpc("skor_org_schedule_checks", { p_tournament_id: tournamentId }); if (e) throw e; return d; },
  });
  if (!tournamentId) return null;
  if (isLoading) return <div className="grid place-items-center rounded-2xl border border-border bg-card py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (error) return <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">Today view could not load: {error.message}</p>;

  const today = data.today || [], lineups = data.lineups || [], squads = data.squads || [], transfers = data.transfers || [];
  const overdue = data.needs_result || { count: 0, items: [] }, cards = data.cards || { count: 0, items: [] };
  const missing = today.reduce((n, m) => n + (m.home_lineup === "MISSING" ? 1 : 0) + (m.away_lineup === "MISSING" ? 1 : 0), 0);
  const undated = checks?.undated || [], oddTimes = checks?.odd_times || [], noNumbers = checks?.no_numbers || [];
  const jobs = lineups.length + squads.length + (data.players_pending || 0) + (overdue.count || 0) + transfers.length + undated.length + oddTimes.length + noNumbers.length;
  const btn = "inline-flex min-h-10 items-center rounded-xl border border-border px-3 text-xs font-bold text-primary hover:border-primary";
  const tab = (id, label) => <button type="button" onClick={() => onOpenTab?.(id)} className={btn}>{label}</button>;
  const link = (to, label) => <Link to={to} className={btn}>{label}</Link>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-black uppercase tracking-[.2em] text-primary">Today · {day(data.date)}</p>
          <h2 className="font-heading text-2xl">{jobs ? `${jobs} thing${jobs === 1 ? "" : "s"} need you` : "You are up to date"}</h2>
        </div>
        {today.length > 0 && link(`/organizer/match-day?t=${encodeURIComponent(tournamentId)}`, "Open Match Day")}
      </div>

      <section className="rounded-2xl border border-primary/25 bg-primary/5 p-4">
        <div className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-primary" /><h3 className="font-bold">Today's matches</h3>
          {missing > 0 && <span className="ml-auto text-xs font-bold text-red-300">{missing} lineup{missing === 1 ? "" : "s"} not submitted</span>}</div>
        {today.length === 0
          ? <p className="mt-2 text-sm text-muted-foreground">No matches today.{data.upcoming?.date ? ` Next: ${day(data.upcoming.date)} (${data.upcoming.count} match${data.upcoming.count === 1 ? "" : "es"}).` : ""}</p>
          : <div className="mt-3 divide-y divide-border/60">{today.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
              <span className="w-12 shrink-0 font-black tabular-nums">{m.time || "TBC"}</span>
              <span className="min-w-0 flex-1 font-semibold">{m.home} <span className="text-muted-foreground">{/^(live|completed|finished)$/i.test(m.status) ? `${m.home_score}-${m.away_score}` : "vs"}</span> {m.away}</span>
              <span className="flex flex-wrap items-center gap-1.5 text-xs"><span className="text-muted-foreground">Lineups</span><Pill status={m.home_lineup} /><Pill status={m.away_lineup} /></span>
            </div>))}</div>}
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        {lineups.length > 0 && <Task icon={ClipboardList} title="Lineups to approve" count={lineups.length}
          action={link(`/competition-operations/lineups?match=${encodeURIComponent(lineups[0].match_id)}`, "Review lineups")}>
          {lineups.slice(0, 5).map((l, i) => <p key={i}><b>{l.team}</b> <span className="text-muted-foreground">· {l.match} · {day(l.date)}{l.time ? ` ${l.time}` : ""}</span></p>)}
        </Task>}
        {(squads.length > 0 || data.players_pending > 0) && <Task icon={Users} title="Squads and players to approve" count={squads.length + (data.players_pending || 0)} action={tab("people", "Open Teams & players")}>
          {squads.slice(0, 5).map((s, i) => <p key={i}><b>{s.team}</b> <span className="text-muted-foreground">· squad of {s.players || 0} submitted</span></p>)}
          {data.players_pending > 0 && <p>{data.players_pending} player registration{data.players_pending === 1 ? "" : "s"} waiting</p>}
        </Task>}
        {overdue.count > 0 && <Task icon={AlertTriangle} tone="red" title="Matches with no result" count={overdue.count} action={tab("fixtures", "Open Matches")}>
          {overdue.items.map((m) => <p key={m.id}><b>{m.home} vs {m.away}</b> <span className="text-muted-foreground">· {day(m.date)}</span></p>)}
          {overdue.count > overdue.items.length && <p className="text-muted-foreground">and {overdue.count - overdue.items.length} more</p>}
        </Task>}
        {transfers.length > 0 && <Task icon={ArrowRightLeft} title="Transfers to approve" count={transfers.length} action={tab("transfers", "Open Transfers")}>
          {transfers.slice(0, 5).map((t, i) => <p key={i}><b>{t.player}</b> <span className="text-muted-foreground">· {t.from} → {t.to}{t.no_account ? " · no SKOR account" : ""}</span></p>)}
        </Task>}
        {oddTimes.length > 0 && <Task icon={Clock3} tone="red" title="Check these kick-off times" count={oddTimes.length} action={tab("fixtures", "Open Matches")}>
          <p className="text-xs text-muted-foreground">These start before 6am or after 10pm. A time like 03:00 is often 3pm typed without PM.</p>
          {oddTimes.slice(0, 5).map((m) => <p key={m.id}><b>{m.time}</b> <span className="text-muted-foreground">· {day(m.date)} · {m.home} vs {m.away}</span></p>)}
        </Task>}
        {undated.length > 0 && <Task icon={CalendarClock} tone="amber" title="Fixtures with no date" count={undated.length} action={tab("fixtures", "Set dates")}>
          {undated.slice(0, 5).map((m) => <p key={m.id}><b>{m.round}</b> <span className="text-muted-foreground">· {m.home && m.away ? `${m.home} vs ${m.away}` : m.placeholder || "teams to be decided"}</span></p>)}
          {undated.length > 5 && <p className="text-muted-foreground">and {undated.length - 5} more</p>}
        </Task>}
        {noNumbers.length > 0 && <Task icon={Hash} tone="amber" title="Players without shirt numbers" count={noNumbers.reduce((n, t) => n + Number(t.count || 0), 0)} action={tab("people", "Open Teams & players")}>
          <p className="text-xs text-muted-foreground">Teams playing in the next 14 days. Numbers make lineups, match sheets and stats correct.</p>
          {noNumbers.slice(0, 5).map((t) => <p key={t.team_id}><b>{t.team}</b> <span className="text-muted-foreground">· {t.count}: {(t.players || []).slice(0, 3).join(", ")}{t.count > 3 ? "…" : ""}</span></p>)}
        </Task>}
        {cards.count > 0 && <Task icon={ShieldAlert} tone="amber" title="Unpaid cards" count={cards.count} action={tab("discipline", "Open Discipline & fines")}>
          {Number(cards.amount) > 0 && <p className="font-bold">{naira(cards.amount)} outstanding</p>}
          {(cards.items || []).slice(0, 4).map((c, i) => <p key={i}><span className={`mr-1.5 inline-block h-3.5 w-2.5 rounded-[2px] align-middle ${c.type === "red" ? "bg-red-500" : "bg-yellow-400"}`} /><b>{c.player}</b> <span className="text-muted-foreground">· {c.team}</span></p>)}
        </Task>}
        <CoachRequestsTask tournamentId={tournamentId} />
        <GuardianConsentTask tournamentId={tournamentId} />
      </div>
      {jobs === 0 && cards.count === 0 && <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-400" />No lineups, squads, results or transfers waiting.</p>}
    </div>
  );
}
