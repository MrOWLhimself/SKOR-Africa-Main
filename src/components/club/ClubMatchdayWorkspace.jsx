import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CalendarDays, CheckCircle2, Clock3, ExternalLink, ListChecks, ShieldAlert, Users } from "lucide-react";

const safe = (promise, fallback = []) => promise.catch(() => fallback);
const FINAL = new Set(["completed", "finished", "full_time", "fulltime", "ft", "ended", "cancelled", "abandoned"]);
const LIVE = new Set(["live", "in_progress", "first_half", "second_half", "half_time", "extra_time", "penalties"]);
const LINEUP_STYLES = {
  DRAFT: "border-slate-500/30 bg-slate-500/10 text-slate-300",
  SUBMITTED: "border-blue-500/30 bg-blue-500/10 text-blue-300",
  CHANGES_REQUESTED: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  REJECTED: "border-red-500/30 bg-red-500/10 text-red-300",
  APPROVED: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  LOCKED: "border-primary/30 bg-primary/10 text-primary",
  MATCH_STARTED: "border-primary/30 bg-primary/10 text-primary",
  FINALIZED: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
};

function matchTimestamp(match) {
  if (!match.match_date) return Number.MAX_SAFE_INTEGER;
  const value = new Date(`${match.match_date}T${match.match_time || "23:59"}`);
  return Number.isNaN(value.getTime()) ? Number.MAX_SAFE_INTEGER : value.getTime();
}

function matchState(match) {
  const status = String(match.status || "").trim().toLowerCase().replaceAll(" ", "_");
  if (LIVE.has(status)) return "live";
  if (FINAL.has(status)) return "past";
  if (!match.match_date) return "upcoming";
  const today = new Date();
  const day = new Date(`${match.match_date}T00:00:00`);
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (day.getTime() === todayDay.getTime()) return "today";
  return day < todayDay ? "past" : "upcoming";
}

function formatDate(match) {
  if (!match.match_date) return "Date to be announced";
  const date = new Date(`${match.match_date}T00:00:00`);
  return `${date.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" })}${match.match_time ? `, ${match.match_time}` : ""}`;
}

export default function ClubMatchdayWorkspace({ club, matches = [], managedTeamIds = [] }) {
  const [filter, setFilter] = useState("next");
  const matchIds = matches.map(match => match.id);
  const { data: submissions = [] } = useQuery({
    queryKey: ["club-matchday-submissions", club?.id, matchIds.join(",")],
    queryFn: async () => {
      if (!matchIds.length) return [];
      const rows = await Promise.all(matchIds.map(matchId => safe(skor.entities.MatchLineupSubmission.filter({ match_id: matchId }, "-updated_at", 10), [])));
      return rows.flat().filter(row => managedTeamIds.includes(row.team_id));
    },
    enabled: Boolean(club?.id && matchIds.length),
  });

  const rows = useMemo(() => [...matches].sort((a, b) => matchTimestamp(a) - matchTimestamp(b)), [matches]);
  const groups = useMemo(() => ({
    today: rows.filter(row => ["today", "live"].includes(matchState(row))),
    upcoming: rows.filter(row => matchState(row) === "upcoming"),
    past: rows.filter(row => matchState(row) === "past").reverse(),
  }), [rows]);
  const displayed = filter === "today" ? groups.today : filter === "past" ? groups.past : [...groups.today, ...groups.upcoming];

  return <div className="space-y-5">
    <section className="overflow-hidden rounded-3xl border border-primary/20 bg-card">
      <div className="grid gap-6 p-6 lg:grid-cols-[1fr_auto] lg:items-end">
        <div><p className="text-xs font-black uppercase tracking-[.18em] text-primary">Club matchday control</p><h2 className="mt-2 font-heading text-4xl">Prepare every fixture in one place</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Only approved competition players can enter a matchday squad. Save a draft, select the Starting XI, assign the captain and goalkeeper, then submit it for organizer approval.</p></div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[[groups.today.length, "Today"], [groups.upcoming.length, "Upcoming"], [submissions.filter(row => ["SUBMITTED", "CHANGES_REQUESTED"].includes(String(row.status).toUpperCase())).length, "Attention"]].map(([value, label]) => <div key={label} className="min-w-20 rounded-2xl border border-border/60 bg-secondary/50 p-3"><p className="font-heading text-2xl text-primary">{value}</p><p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p></div>)}
        </div>
      </div>
      <div className="flex gap-2 overflow-x-auto border-t border-border/50 p-3">
        {[["next", "Next fixtures"], ["today", "Today and live"], ["past", "Recent results"]].map(([value, label]) => <Button key={value} size="sm" variant={filter === value ? "default" : "ghost"} onClick={() => setFilter(value)}>{label}</Button>)}
      </div>
    </section>

    {displayed.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-10 text-center"><CalendarDays className="mx-auto mb-3 h-9 w-9 text-primary/50" /><p className="font-semibold">No fixtures in this view</p><p className="mt-1 text-sm text-muted-foreground">Fixtures published by the organizer will appear here automatically.</p></div> : <div className="space-y-3">{displayed.slice(0, 30).map(match => {
      const teamId = managedTeamIds.includes(match.home_team_id) ? match.home_team_id : managedTeamIds.includes(match.away_team_id) ? match.away_team_id : null;

      const submission = submissions.find(row => row.match_id === match.id && row.team_id === teamId);

      
      const state = matchState(match);
      const lineupStatus = String(submission?.status || "NOT STARTED").toUpperCase();
      const canPrepare = Boolean(teamId && state !== "past");
      return <article key={match.id} className="rounded-2xl border border-border/60 bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3"><div className={`mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl ${state === "live" ? "bg-red-500/15 text-red-300" : "bg-primary/10 text-primary"}`}>{state === "live" ? <Clock3 className="h-5 w-5" /> : <CalendarDays className="h-5 w-5" />}</div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-heading text-xl sm:text-2xl">{match.home_team_name} <span className="text-muted-foreground">vs</span> {match.away_team_name}</p>{state === "live" && <Badge className="bg-red-500 text-white">LIVE</Badge>}</div><p className="mt-1 text-xs text-muted-foreground">{formatDate(match)}{match.venue ? ` · ${match.venue}` : ""}{match.round_name ? ` · ${match.round_name}` : ""}</p></div></div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={LINEUP_STYLES[lineupStatus] || "border-border text-muted-foreground"}>Lineup: {lineupStatus.replaceAll("_", " ")}</Badge>
            {canPrepare ? <Button asChild size="sm"><Link to={`/squad?match=${match.id}&team=${teamId}&tournament=${match.tournament_id}`}><ListChecks className="mr-1.5 h-4 w-4" />{submission ? "Open lineup" : "Prepare lineup"}</Link></Button> : state === "past" ? <Button asChild size="sm" variant="outline"><Link to={`/matches/${match.id}`}><ExternalLink className="mr-1.5 h-4 w-4" />Match report</Link></Button> : <Badge variant="outline" className="border-amber-500/30 text-amber-300"><ShieldAlert className="mr-1 h-3 w-3" />Competition squad required</Badge>}
          </div>
        </div>
        {submission?.change_request_notes && <div className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-200">Organizer requested changes: {submission.change_request_notes}</div>}
        {submission && <div className="mt-3 flex flex-wrap gap-4 border-t border-border/40 pt-3 text-[11px] text-muted-foreground"><span className="flex items-center gap-1"><Users className="h-3 w-3" />Team lineup record connected</span>{submission.submitted_at && <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />Submitted {new Date(submission.submitted_at).toLocaleString("en-NG")}</span>}</div>}
      </article>;
    })}</div>}
  </div>;
}
