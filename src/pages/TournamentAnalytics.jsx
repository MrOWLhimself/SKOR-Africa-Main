import {footballGoalSummary} from '@/lib/footballResults';
import { completedMatch, readWorkspaceRows } from "@/lib/competitionWorkspace";
import { getTournamentPlayerLedger } from "@/lib/tournamentPlayerLedger";
import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import TournamentInsightsDashboard from "@/components/tournament/TournamentInsightsDashboard";

export default function TournamentAnalytics() {
  const [params] = useSearchParams();
  const tournamentId = params.get("id") || params.get("tournament");
  const { user } = useAuth();
  const { data: tournament, isLoading } = useQuery({ queryKey: ["analytics-tournament", tournamentId], queryFn: () => skor.entities.Tournament.get(tournamentId), enabled: !!tournamentId });
  const { data: workspaceAccess, isLoading: accessLoading } = useQuery({
    queryKey: ["tournament-workspace-access", tournament?.competition_id, user?.id],
    enabled: !!tournament?.competition_id && !!user?.id,
    queryFn: async () => { const { data, error } = await skor.supabase.rpc("plugin_competition_access", { p_competition_id: tournament.competition_id }); if (error) throw error; return data; },
  });

  const { data: matches = [], error: matchesError } = useQuery({ queryKey: ["analytics-matches", tournamentId], queryFn: () => readWorkspaceRows(() => skor.supabase.from("matches").select("*").eq("tournament_id", tournamentId).order("id")), enabled: !!tournamentId });
  const { data: teams = [], error: teamsError } = useQuery({ queryKey: ["analytics-teams", tournamentId], queryFn: () => readWorkspaceRows(() => skor.supabase.from("teams").select("*").eq("tournament_id", tournamentId).order("id")), enabled: !!tournamentId });
  const { data: players = [], error: playersError } = useQuery({ queryKey: ["analytics-players", tournamentId], queryFn: () => readWorkspaceRows(() => skor.supabase.from("tournament_players").select("*").eq("tournament_id", tournamentId).order("id")), enabled: !!tournamentId });
  const { data: standings = [], error: standingsError } = useQuery({ queryKey: ["analytics-standings", tournamentId], queryFn: () => readWorkspaceRows(() => skor.supabase.from("standings").select("*").eq("tournament_id", tournamentId).order("id")), enabled: !!tournamentId });

  const { data: playerStatistics = [], error: statisticsError } = useQuery({ queryKey: ["analytics-player-ledger", tournamentId], queryFn: () => getTournamentPlayerLedger(tournamentId), enabled: !!tournamentId });

  if (!tournamentId) return <div className="p-8">Select a tournament to see its analytics.</div>;
  if (isLoading || accessLoading) return <div className="p-8 text-muted-foreground">Loading tournament analytics...</div>;
  if (!tournament) return <div className="p-8">Tournament not found.</div>;
  const canManage = user && (user.id === tournament.created_by || user.id === tournament.created_by_id || user.email === tournament.created_by || (["admin", "super_admin"].includes(user.role) || workspaceAccess?.allowed_actions?.includes("competition.manage")));
  if (!canManage) return <div className="p-8">Tournament organizer access is required.</div>;
  const finished = matches.filter(completedMatch);
  const live = matches.filter(m => String(m.status || "").toLowerCase() === "live");
  const goals = footballGoalSummary(matches).playedGoals;
  const goalSport = ["football","futsal"].includes(String(tournament.sport||"").toLowerCase());
  const cards = [...(goalSport ? [["Walkover awards", footballGoalSummary(matches).awardedMatches], ["Awarded goals", footballGoalSummary(matches).awardedGoals]] : []), ["Fixtures", matches.length], ["Completed", finished.length], ["Live", live.length], [goalSport ? "Played goals" : "Combined match score", goals], ["Teams", teams.length], ["Players", players.length]];

  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
    {[teamsError,playersError,matchesError,standingsError,statisticsError].some(Boolean) && <p role="alert" className="rounded-xl border border-red-500/30 p-4 text-sm">Some tournament data could not load. These statistics may be incomplete. Refresh to retry.</p>}
    <Link to={`/organizer/tournament?id=${encodeURIComponent(tournamentId)}`} className="text-sm text-primary">Back to tournament</Link>
    <div><p className="text-xs font-black uppercase tracking-widest text-primary">Organizer analytics</p><h1 className="mt-1 font-heading text-4xl">{tournament.name}</h1><p className="mt-2 text-sm text-muted-foreground">Fixture, result and player data for this tournament.</p></div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{cards.map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-card p-4"><p className="font-heading text-3xl">{Number(value).toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">{label}</p></div>)}</div>
    {goalSport && <TournamentInsightsDashboard standings={standings} players={playerStatistics} matches={matches} />}
    <section className="rounded-xl border border-border bg-card p-5"><h2 className="font-heading text-xl">Fixture operations</h2><div className="mt-4 space-y-2">{matches.map(m => <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 text-sm"><span>{m.home_team_name} vs {m.away_team_name} · {m.status || "Scheduled"}</span><span className="flex gap-3"><Link to={`/matches/${encodeURIComponent(m.id)}`} className="text-primary">Match Centre</Link><Link to={`/match-documents?match=${encodeURIComponent(m.id)}`} className="text-primary">Documents</Link></span></div>)}</div></section>
  </main>;
}
