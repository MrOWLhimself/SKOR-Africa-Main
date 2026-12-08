import {footballGoalSummary} from '@/lib/footballResults';
import OrganizerNavigation from '@/components/organizer/OrganizerNavigation';
import { completedMatch, readWorkspaceRows } from "@/lib/competitionWorkspace";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import TournamentControlCard from "@/components/organizer/TournamentControlCard";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  ChevronLeft, ExternalLink, Settings, BarChart2, TrendingUp,
  Users, Shield, Trophy, CalendarClock, Radio, Camera, ListChecks, Coins, FileText, Share2, Flag,
} from "lucide-react";
import { SPORT_ICONS } from "@/lib/constants";
import TournamentClubClaimsPanel from "@/components/competition/TournamentClubClaimsPanel";
import TournamentTransferAdminPanel from "@/components/transfers/TournamentTransferAdminPanel";

const fmtNum = (v) => Number(v || 0).toLocaleString();

const TABS = [
  { id: "overview", label: "Overview", icon: BarChart2 },
  { id: "cards", label: "Share cards", icon: Share2 },
  { id: "referees", label: "Referees", icon: Flag },
  { id: "transfers", label: "Transfers", icon: Coins },
];
// Share cards load only when the tab is opened.
const CardStudioPanel = React.lazy(() => import("@/pages/CardStudio").then((m) => ({ default: m.CardStudioPanel })));
const RefereeAdminPanel = React.lazy(() => import("@/components/referees/RefereeAdminPanel"));

/**
 * Organizer-only control room for a Tournament -- mirrors
 * CompetitionDashboard's separation of concerns. TournamentView.jsx
 * (the /tournament?id= route) is the pure public page; this is where
 * the organizer actually manages things, matching the pattern already
 * established for Competitions (CompetitionSite vs CompetitionDashboard).
 */
export default function TournamentDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const tournamentId = params.get("id") || params.get("tournament");
  const [activeTab, setActiveTab] = useState("overview");

  const { data: tournament, isLoading } = useQuery({
    queryKey: ["tournament-dashboard", tournamentId],
    queryFn: () => skor.entities.Tournament.filter({ id: tournamentId }).then(r => r[0]),
    enabled: !!tournamentId,
  });

  const { data: workspaceAccess, isLoading: accessLoading } = useQuery({
    queryKey: ["tournament-workspace-access", tournament?.competition_id, user?.id],
    enabled: !!tournament?.competition_id && !!user?.id,
    queryFn: async () => { const { data, error } = await skor.supabase.rpc("plugin_competition_access", { p_competition_id: tournament.competition_id }); if (error) throw error; return data; },
  });

  const { data: teams = [], error: teamsError } = useQuery({
    queryKey: ["td-teams", tournamentId],
    queryFn: () => readWorkspaceRows(() => skor.supabase.from("teams").select("*").eq("tournament_id", tournamentId).order("id")),
    enabled: !!tournamentId,
  });

  const { data: players = [], error: playersError } = useQuery({
    queryKey: ["td-players", tournamentId],
    queryFn: () => readWorkspaceRows(() => skor.supabase.from("tournament_players").select("*").eq("tournament_id", tournamentId).order("id")),
    enabled: !!tournamentId,
  });

  const { data: matches = [], error: matchesError } = useQuery({
    queryKey: ["td-matches", tournamentId],
    queryFn: () => readWorkspaceRows(() => skor.supabase.from("matches").select("*").eq("tournament_id", tournamentId).order("id")),
    enabled: !!tournamentId,
  });

  const isOrganizer = user && tournament && (
    user.id === tournament.created_by ||
    user.id === tournament.created_by_id ||
    (user.email && tournament.created_by && user.email.toLowerCase() === tournament.created_by.toLowerCase()) ||
    (["admin", "super_admin"].includes(user.role) || workspaceAccess?.allowed_actions?.includes("competition.manage"))
  );

  if (isLoading || accessLoading) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Loading…</div>;
  }

  if (!tournament) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Tournament not found.</div>;
  }

  // One organiser workspace: a tournament that belongs to a competition is managed in the competition workspace.
  if (tournament.competition_id) {
    const tab = params.get("tab") === "transfers" || params.get("section") === "transfers" ? "transfers" : "overview";
    return <Navigate replace to={`/organizer/competition?id=${encodeURIComponent(tournament.competition_id)}&tournament=${encodeURIComponent(tournament.id)}${tournament.season_id ? `&season=${encodeURIComponent(tournament.season_id)}` : ""}&section=${tab}`} />;
  }

  if (!isOrganizer) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center px-4">
        <p className="text-muted-foreground">You don't have organizer access to this tournament.</p>
        <Link to={`/tournament?id=${tournamentId}`} className="text-primary font-bold hover:underline">
          View the public page instead →
        </Link>
      </div>
    );
  }

  const completedMatches = matches.filter(completedMatch);
  const totalGoals = footballGoalSummary(matches).playedGoals;
  const liveMatches = matches.filter(m => String(m.status || "").toLowerCase() === "live").length;
  const actionableMatch = matches.find(m => String(m.status || "").toLowerCase() === "live" && m.home_team_id && m.away_team_id)
    || matches.find(m => ["scheduled", "pending", "upcoming"].includes(String(m.status || "").toLowerCase()) && m.home_team_id && m.away_team_id);
  const matchDayUrl = actionableMatch
    ? `/matches/${encodeURIComponent(actionableMatch.id)}`
    : `/settings?tournament=${encodeURIComponent(tournamentId)}#tournament-setup`;
  const publicUrl = `${window.location.origin}/tournament?id=${tournamentId}`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <OrganizerNavigation/>
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="w-5 h-5" />
        <span className="text-sm">Back</span>
      </button>

      {tournament.competition_id && <Link to={`/organizer/competition?id=${encodeURIComponent(tournament.competition_id)}&tournament=${encodeURIComponent(tournamentId)}`} className="mb-4 inline-block text-sm text-primary">Competition workspace</Link>}
      <div className="mb-6 flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          {tournament.logo_url ? (
            <img src={tournament.logo_url} alt={tournament.name} className="w-16 h-16 rounded-xl object-cover border border-border/50" />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-primary/10 flex items-center justify-center text-3xl">
              {SPORT_ICONS[tournament.sport] || "🏆"}
            </div>
          )}
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">Organizer Control Room</p>
            <h1 className="font-heading text-3xl sm:text-4xl">{tournament.name}</h1>
            <p className="text-muted-foreground text-sm mt-1">
              {tournament.sport} · {teams.length} teams · {tournament.status || "—"}
              {liveMatches > 0 && <span className="text-red-500 font-bold"> · {liveMatches} LIVE</span>}
            </p>
          </div>
        </div>
        <a href={publicUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-xs font-bold border border-border rounded-lg px-3 py-2 hover:bg-secondary transition-colors no-underline text-foreground">
          <ExternalLink className="w-3.5 h-3.5" /> Public Site
        </a>
      </div>

      <div className="mb-6"><TournamentControlCard tournament={tournament} teams={teams} /></div>
      <div className="flex gap-1 mb-8 overflow-x-auto border-b border-border/50 pb-0">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
              activeTab === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div className="space-y-6">
          {[teamsError,playersError,matchesError].some(Boolean) && <p role="alert" className="rounded-xl border border-red-500/30 p-4 text-sm">Some workspace data could not load. Counts may be incomplete. Refresh to retry.</p>}
          <TournamentClubClaimsPanel tournamentId={tournamentId} competitionId={tournament.competition_id} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <StatCard icon={Shield} label="Teams" value={fmtNum(teams.length)} />
            <StatCard icon={Users} label="Players" value={fmtNum(players.length)} />
            <StatCard icon={CalendarClock} label="Matches Played" value={fmtNum(footballGoalSummary(matches).playedMatches)} />
            <StatCard icon={Trophy} label={["football","futsal"].includes(String(tournament.sport||"").toLowerCase()) ? "Goals" : "Combined match score"} value={fmtNum(totalGoals)} />
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3">Quick Actions</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <ActionCard icon={Settings} title="Setup" desc="Identity, format, dates and rules" to={`/settings?tournament=${tournamentId}#identity`} />
              <ActionCard icon={Shield} title="Teams & Players" desc="Approve teams and manage squads" to={`/settings?tournament=${tournamentId}#registration`} />
              <ActionCard icon={ListChecks} title="Fixtures" desc="Groups, rounds, matchdays and schedule" to={`/settings?tournament=${tournamentId}#tournament-setup`} />
              <ActionCard icon={Radio} title="Match Day" desc={actionableMatch ? `${actionableMatch.home_team_name} vs ${actionableMatch.away_team_name}` : "Create a fixture first, then open Match Centre"} to={matchDayUrl} />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => setActiveTab("cards")} className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-left"><Share2 className="h-5 w-5 text-primary" /><span><span className="block text-sm font-bold">Share cards</span><span className="block text-xs text-muted-foreground">Results, fixtures, top scorers and awards, ready to post and send</span></span></button>
              <ActionCard icon={Camera} title="Media Manager" desc="Tournament photos and galleries" to={`/media-command?source_type=tournament&source_id=${tournamentId}&tab=gallery`} compact />
              <ActionCard icon={TrendingUp} title="Tournament analytics" desc="Fixtures, results, teams and player performance" to={`/analytics?tournament=${tournamentId}`} compact />
            </div>
            {matches.length > 0 && <section className="mt-6 rounded-xl border border-border bg-card p-5"><h2 className="font-heading text-xl">Fixture documents</h2><p className="mt-1 text-xs text-muted-foreground">Open the same match documents used across the tournament and competition.</p><div className="mt-4 grid gap-2 sm:grid-cols-2">{matches.slice().sort((a,b)=>String(a.match_date||'').localeCompare(String(b.match_date||''))).map(m=><Link key={m.id} to={`/match-documents?match=${encodeURIComponent(m.id)}`} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm hover:border-primary"><span className="truncate">{m.home_team_name} vs {m.away_team_name}</span><FileText className="h-4 w-4 shrink-0 text-primary"/></Link>)}</div></section>}
          </div>
        </div>
      )}

      {activeTab === "referees" && <React.Suspense fallback={<div className="py-16 text-center text-sm text-muted-foreground">Loading…</div>}><RefereeAdminPanel tournamentId={tournamentId} /></React.Suspense>}
      {activeTab === "cards" && <React.Suspense fallback={<div className="py-16 text-center text-sm text-muted-foreground">Loading cards…</div>}><CardStudioPanel tournamentId={tournamentId} embedded /></React.Suspense>}

      {activeTab === "transfers" && (
        <TournamentTransferAdminPanel tournamentId={tournamentId} teams={teams} />
      )}

    </div>
  );
}

function StatCard({ icon: Icon, label, value }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <Icon className="w-4 h-4 text-primary mb-2" />
      <p className="font-heading text-2xl">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function ActionCard({ icon: Icon, title, desc, to, compact = false }) {
  return (
    <Link to={to} className={`block bg-card border border-border rounded-xl hover:border-primary/50 transition-colors no-underline ${compact ? "p-3 min-w-[210px]" : "p-4"}`}>
      <Icon className="w-5 h-5 text-primary mb-2" />
      <p className="font-bold text-sm text-foreground">{title}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
    </Link>
  );
}
