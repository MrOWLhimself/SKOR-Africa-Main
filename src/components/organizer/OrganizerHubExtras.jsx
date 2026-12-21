import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Award, CalendarCheck, Check, ImagePlus, Link2, Plus, Share2, TrendingUp, Zap } from "lucide-react";
import { skor } from "@/api/skorClient";
import { completedMatch } from "@/lib/competitionWorkspace";
import { competitionWorkspaceLink, isCancelledMatch, isLiveMatch } from "@/lib/organizerWorkspace";
import { setupSteps } from "@/lib/organizerSetup";

/** The tools organisers reach for most, one tap from the organiser home. */
export function OrganizerQuickActions({ matchDayTournament }) {
  const actions = [
    { to: "/create/competition", icon: Plus, label: "New competition", primary: true },
    { to: "/match/create", icon: Zap, label: "Single match" },
    { to: matchDayTournament ? `/organizer/match-day?t=${encodeURIComponent(matchDayTournament)}` : "/organizer/match-day", icon: CalendarCheck, label: "Match day" },
    { to: "/organizer/cards", icon: Share2, label: "Share cards" },
    { to: "/graphics", icon: ImagePlus, label: "Graphics" },
    { to: "/certificates", icon: Award, label: "Certificates" },
    { to: "/earnings", icon: TrendingUp, label: "Earnings" },
    { to: "/organizer/referrals", icon: Link2, label: "Campaign links" },
  ];
  return (
    <nav aria-label="Organiser quick actions" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
      {actions.map(({ to, icon: Icon, label, primary }) => (
        <Link key={label} to={to} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-bold transition ${primary ? "bg-primary text-primary-foreground hover:bg-primary/90" : "border border-border bg-card hover:border-primary/50"}`}>
          <Icon className="h-4 w-4" />{label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * One card per competition that is not running yet: what is done, and a button for the next step.
 * Competitions already playing (or finished) are left out, so the list stays short.
 */
export function OrganizerSetupChecklist({ competitions, matches, tournamentIds, pickSeason }) {
  const { data: teamCounts = {} } = useQuery({
    queryKey: ["organizer-home-team-counts", tournamentIds.join(",")],
    enabled: tournamentIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await skor.supabase.from("teams").select("tournament_id").in("tournament_id", tournamentIds);
      if (error) throw error;
      return (data || []).reduce((acc, r) => ({ ...acc, [r.tournament_id]: (acc[r.tournament_id] || 0) + 1 }), {});
    },
  });

  const rows = competitions.map((c) => {
    const season = pickSeason(c);
    const tid = season?.tournament_id;
    const ms = tid ? matches.filter((m) => m.tournament_id === tid && !isCancelledMatch(m)) : [];
    const steps = setupSteps({
      hasSeason: !!season,
      teams: tid ? teamCounts[tid] || 0 : 0,
      fixtures: ms.length,
      played: ms.some((m) => completedMatch(m) || isLiveMatch(m)),
      ended: ["ended", "completed", "finished", "archived"].includes(String(season?.status || c.status || "").toLowerCase()),
    });
    return { c, season, tid, steps };
  }).filter((r) => r.steps && !r.steps.done);

  if (!rows.length) return null;
  const linkFor = (r, step) => step.key === "season" ? competitionWorkspaceLink(r.c.id, "seasons")
    : step.key === "play" && r.tid ? `/organizer/match-day?t=${encodeURIComponent(r.tid)}`
    : competitionWorkspaceLink(r.c.id, step.section, r.season?.id);

  return (
    <section>
      <h2 className="mb-1 font-heading text-2xl">Get ready to play</h2>
      <p className="mb-3 text-sm text-muted-foreground">Finish these steps and your competition is live on SKOR.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {rows.slice(0, 4).map((r) => {
          const next = r.steps.list.find((s) => !s.done);
          const doneCount = r.steps.list.filter((s) => s.done).length;
          return (
            <article key={r.c.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><h3 className="truncate font-heading text-xl">{r.c.name}</h3><p className="text-xs text-muted-foreground">{r.season?.name || "No season yet"}</p></div>
                <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-bold">{doneCount}/{r.steps.list.length}</span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${(doneCount / r.steps.list.length) * 100}%` }} /></div>
              <ol className="mt-3 space-y-1.5">
                {r.steps.list.map((s) => (
                  <li key={s.key} className={`flex items-center gap-2 text-sm ${s.done ? "text-muted-foreground" : s === next ? "font-semibold" : "text-muted-foreground"}`}>
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${s.done ? "border-primary bg-primary text-primary-foreground" : s === next ? "border-primary" : "border-border"}`}>{s.done && <Check className="h-3 w-3" />}</span>
                    <span className={s.done ? "line-through decoration-muted-foreground/40" : ""}>{s.label}</span>
                    {s.hint && !s.done && <span className="text-xs font-normal text-muted-foreground">· {s.hint}</span>}
                  </li>
                ))}
              </ol>
              {next && <Link to={linkFor(r, next)} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">{next.action}<ArrowRight className="h-4 w-4" /></Link>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** Single matches the organiser runs: they are not part of any competition, so they need their own list. */
export function OrganizerSingleMatches({ user, limit = 6 }) {
  const { data: rows = [] } = useQuery({
    queryKey: ["organizer-single-matches", user?.id],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const lists = await Promise.all([
        skor.entities.SingleMatchEvent.filter({ organizer_id: user.id }, "-kickoff_datetime", 30).catch(() => []),
        skor.entities.SingleMatchEvent.filter({ created_by: user.id }, "-kickoff_datetime", 30).catch(() => []),
        user.email ? skor.entities.SingleMatchEvent.filter({ organizer_email: user.email }, "-kickoff_datetime", 30).catch(() => []) : [],
      ]);
      const byId = new Map();
      lists.flat().forEach((m) => byId.set(m.id, m));
      return [...byId.values()].sort((a, b) => String(b.kickoff_datetime || "").localeCompare(String(a.kickoff_datetime || "")));
    },
  });
  if (!rows.length) return null;
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-heading text-2xl">Single matches</h2><Link to="/match/create" className="text-sm font-semibold text-primary">New single match</Link></div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.slice(0, limit).map((m) => (
          <Link key={m.id} to={`/match/manage?id=${encodeURIComponent(m.id)}`} className="rounded-xl border border-border bg-card p-4 hover:border-primary/50">
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary">{[m.sport, m.status].filter(Boolean).join(" · ")}</p>
            <p className="mt-1 truncate font-semibold">{m.home_team_name || "Home"} vs {m.away_team_name || "Away"}</p>
            <p className="text-xs text-muted-foreground">{m.kickoff_datetime ? new Date(m.kickoff_datetime).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "Kick-off not set"}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
