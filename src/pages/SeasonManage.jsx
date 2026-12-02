import ProgressionBracketModal from '@/components/knockout/ProgressionBracketModal';
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChevronLeft, Plus, Share2, LinkIcon, ChevronRight, CalendarCheck, LayoutDashboard, CalendarDays, Table2, Users, MoreHorizontal, Radio, BarChart3, FileText, ExternalLink, ArrowRightLeft } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { SPORT_ICONS, STATUS_COLORS } from "@/lib/constants";
import StandingsTab from "@/components/tournament/StandingsTab";
import FixturesTab from "@/components/tournament/FixturesTab";
import SeasonTeamsTab from "@/components/competition/SeasonTeamsTab";
import SeasonPlayersTab from "@/components/competition/SeasonPlayersTab";
import PlayerSearchPanel from "@/components/competition/PlayerSearchPanel";
import RegisterTeamDialog from "@/components/tournament/RegisterTeamDialog";
import FixtureGeneratorDialog from "@/components/fixtures/FixtureGeneratorDialog";
import ManualMatchModal from "@/components/fixtures/ManualMatchModal";
import BulkMatchCreateModal from "@/components/fixtures/BulkMatchCreateModal";
import PaymentStatusDashboard from "@/components/competition/PaymentStatusDashboard";
import CompetitionCompletionPanel from "@/components/competition/CompetitionCompletionPanel";
import { nextCompetitionStatus } from "@/lib/competitionLifecycle";
import { archiveSeasonToHistory } from "@/lib/competitionFlow";
import { normalizeOperatorError, dedupeCanonicalEntities } from "@/lib/organizerHardening";
import SeasonModeratorsPanel from "@/components/competition/SeasonModeratorsPanel";
import SeasonAnalyticsPanel from "@/components/competition/SeasonAnalyticsPanel";
import SeasonStageBuilder from "@/components/competition/SeasonStageBuilder";
import TournamentTransferAdminPanel from "@/components/transfers/TournamentTransferAdminPanel";
import SeasonIntelligenceCommercial from "@/components/competition/SeasonIntelligenceCommercial";
import SeasonCompetitionRules from "@/components/competition/SeasonCompetitionRules";

export default function SeasonManage() {
  const urlParams = new URLSearchParams(window.location.search);
  const seasonId = urlParams.get("id");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showRegister, setShowRegister] = useState(false);
  const [showFixtureGen, setShowFixtureGen] = useState(false);
  const [championForm, setChampionForm] = useState({ champion_team_name: "", top_scorer_name: "", top_scorer_goals: "", runner_up_team: "" });
  const [championSaved, setChampionSaved] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [calExporting, setCalExporting] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [startingCompetition, setStartingCompetition] = useState(false);
  const [showManualMatch, setShowManualMatch] = useState(false);
  const [showBulkCreate, setShowBulkCreate] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState("overview");
  const { toast } = useToast();

  const { data: season } = useQuery({
    queryKey: ["season", seasonId],
    queryFn: () => skor.entities.Season.filter({ id: seasonId }),
    select: d => d?.[0],
    enabled: !!seasonId,
  });

  const { data: competition } = useQuery({
    queryKey: ["competition", season?.competition_id],
    queryFn: () => skor.entities.Competition.filter({ id: season?.competition_id }),
    select: d => d?.[0],
    enabled: !!season?.competition_id,
  });

  // For backwards compat — seasons may link to a legacy tournament
  const tournamentId = season?.tournament_id;

  const { data: tournament } = useQuery({
    queryKey: ["season-tournament", tournamentId],
    queryFn: () => skor.entities.Tournament.filter({ id: tournamentId }),
    select: d => d?.[0],
    enabled: !!tournamentId,
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["season-teams", seasonId, tournamentId],
    queryFn: async () => {
      // Season membership is authoritative. Never fall back to competition-wide
      // registrations, because that leaks clubs from older editions.
      const memberships = await skor.entities.SeasonClub.filter({ season_id: seasonId });
      if (!memberships.length) return [];

      const direct = tournamentId
        ? await skor.entities.Team.filter({ tournament_id: tournamentId })
        : await skor.entities.Team.filter({ season_id: seasonId });
      const byId = new Map(direct.map(t => [t.id, t]));

      return dedupeCanonicalEntities(memberships.map(m => {
        const team = m.team_id ? byId.get(m.team_id) : null;
        return {
          ...(team || {}),
          id: team?.id || m.team_id || m.id,
          club_id: m.club_id || team?.club_id || null,
          season_membership_id: m.id,
          name: team?.name || "Registered team",
          logo_url: team?.logo_url || null,
          registration_status: m.registration_status || team?.registration_status || "Pending",
        };
      }));
    },
    enabled: !!seasonId,
  });

  const { data: matches = [] } = useQuery({
    queryKey: ["season-matches", tournamentId],
    queryFn: () => skor.entities.Match.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const { data: standings = [] } = useQuery({
    queryKey: ["season-standings", tournamentId],
    queryFn: () => skor.entities.Standing.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const { data: seasonPlayers = [] } = useQuery({
    queryKey: ["season-players", seasonId, tournamentId],
    queryFn: async () => {
      const [legacy, squad] = await Promise.all([
        skor.entities.SeasonPlayer.filter({ season_id: seasonId }),
        tournamentId ? skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId }, "display_name", 2000) : Promise.resolve([]),
      ]);
      const identityKey = p => p.profile_id ? `${p.club_id || p.team_id}:${p.profile_id}` : `registration:${p.id}`;
      const players = new Map(legacy.map(p => [identityKey(p), p]));
      squad.forEach(p => players.set(identityKey(p), { ...p, club_id: p.team_id }));
      return [...players.values()];
    },
    enabled: !!seasonId,
  });

  const { data: stages = [] } = useQuery({
    queryKey: ["season-stages", seasonId],
    queryFn: () => seasonId ? skor.entities.CompetitionStage.filter({ season_id: seasonId }) : Promise.resolve([]),
    enabled: !!seasonId,
  });

  const isOrganizer = !!(user && competition && (
    user.id === competition.created_by ||
    user.email === competition.created_by ||
    user.email === competition.owner_email ||
    user.id === competition.created_by_id ||
    user.role === "admin" ||
    user.role === "super_admin"
  ));

  const { data: seasonDocuments = [] } = useQuery({
    queryKey: ["season-match-documents", tournamentId],
    queryFn: async () => {
      if (!tournamentId) return [];
      const [officialRes, submittedRes] = await Promise.all([
        skor.supabase.rpc("list_official_documents", { p_tournament_id: tournamentId, p_match_id: null, p_document_type: null }),
        skor.supabase.from("match_document_submissions").select("*").eq("tournament_id", tournamentId).order("submitted_at", { ascending: false }),
      ]);
      if (officialRes.error) throw officialRes.error;
      if (submittedRes.error) throw submittedRes.error;
      const official = (officialRes.data || []).filter(d => d.match_id).map(d => ({ ...d, source_kind: "official", document_date: d.created_at || d.updated_at }));
      const submitted = (submittedRes.data || []).filter(d => d.match_id).map(d => ({ ...d, source_kind: "submitted", document_date: d.submitted_at || d.created_at }));
      return [...official, ...submitted].sort((a,b) => new Date(b.document_date || 0) - new Date(a.document_date || 0));
    },
    enabled: !!tournamentId && isOrganizer,
  });

  const documentedMatchIds = new Set(seasonDocuments.map(d => d.match_id).filter(Boolean));
  const matchesWithDocuments = matches.filter(m => documentedMatchIds.has(m.id)).length;

  const approvedTeams = teams.filter(t => ["approved", "confirmed"].includes(String(t.registration_status || t.status || "").toLowerCase()));
  const terminalStatuses = new Set(["completed", "finished", "full time", "full-time", "ft"]);
  const preKnockoutMatches = matches.filter(m => String(m.stage || m.stage_type || "").toLowerCase() !== "knockout");
  const knockoutMatches = matches.filter(m => String(m.stage || m.stage_type || "").toLowerCase() === "knockout");
  const firstStageComplete = preKnockoutMatches.length > 0 && preKnockoutMatches.every(m => terminalStatuses.has(String(m.status || "").toLowerCase()));
  const formatKey = String(tournament?.qualification_rules?.format || tournament?.tournament_type || season?.tournament_type || "").toLowerCase();
  const hasNextStage = ["league", "round_robin", "group_knockout", "group + knockout", "groups + knockout", "league_knockout", "league + knockout", "league_playoff", "league + playoff"].includes(formatKey);
  const canStartCompetition = !!(isOrganizer && tournamentId && approvedTeams.length >= 2 && matches.length === 0);
  const canStartNextStage = !!(isOrganizer && tournamentId && hasNextStage && knockoutMatches.length === 0);

  const startCompetition = async () => {
    if (!canStartCompetition || startingCompetition) return;
    setStartingCompetition(true);
    try {
      const qr = tournament?.qualification_rules || {};
      const groupFormat = formatKey.includes("group");
      const { data, error } = await skor.supabase.rpc("skor_generate_fixtures", {
        p_tournament: tournamentId,
        p_options: { format: groupFormat ? "groups" : "league", legs: Number(qr.legs) === 2 ? 2 : 1, group_count: Number(qr.group_count || qr.num_groups) || 2, draw: "random", seed: String(Date.now()) },
        p_commit: true,
      });
      if (error) throw error;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["season-matches", tournamentId] }),
        queryClient.invalidateQueries({ queryKey: ["season-stages", tournamentId] }),
        queryClient.invalidateQueries({ queryKey: ["season-teams", seasonId, tournamentId] }),
        queryClient.invalidateQueries({ queryKey: ["standings", tournamentId] }),
      ]);
      toast({ title: "Competition ready", description: data?.message || `${data?.fixtures_count || 0} fixtures created from the saved format.` });
      setWorkspaceTab("matches");
    } catch (e) {
      toast({ title: "Could not start competition", description: normalizeOperatorError(e, "Could not start the competition."), variant: "destructive" });
    } finally {
      setStartingCompetition(false);
    }
  };

  const [showProgressionBuilder,setShowProgressionBuilder]=useState(false);
  if (!season) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const nextLifecycleStatus = nextCompetitionStatus(season.status);
  const nextStatus = nextLifecycleStatus === "Completed" ? "Ended" : nextLifecycleStatus;

  const advanceStatus = async () => {
    if (!nextStatus) return;
    setAdvancing(true);
    try {
      const { error } = await skor.supabase.rpc("advance_competition_season_v1", {
        p_season_id: season.id,
        p_expected_status: season.status,
        p_next_status: nextStatus,
      });
      if (error) throw error;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["season", seasonId] }),
        queryClient.invalidateQueries({ queryKey: ["season-tournament", tournamentId] }),
        queryClient.invalidateQueries({ queryKey: ["competition", season.competition_id] }),
        queryClient.invalidateQueries({ queryKey: ["competition-site-canonical"] }),
        queryClient.invalidateQueries({ queryKey: ["comp-site-seasons"] }),
      ]);
      toast({ title: `Season moved to ${nextStatus}!` });
    } catch (err) {
      console.error("Advance status failed:", err);
      toast({ title: "Failed to update status", description: err.message, variant: "destructive" });
    } finally {
      setAdvancing(false);
    }
  };

  const saveChampion = async () => {
    setArchiving(true);
    try {
      await archiveSeasonToHistory({
        season,
        competition,
        championForm,
        teams,
        standings,
        matches,
        user,
      });
      setChampionSaved(true);
      queryClient.invalidateQueries({ queryKey: ["season", seasonId] });
      queryClient.invalidateQueries({ queryKey: ["historicalSeasons"] });
      queryClient.invalidateQueries({ queryKey: ["comp-hof", competition?.id] });
      toast({ title: "Season Archived!", description: "Champion, top scorer and Hall of Fame records saved." });
    } catch (err) {
      console.error("Archive season failed:", err);
      toast({ title: "Archive failed", description: err?.message || "Could not archive season.", variant: "destructive" });
    } finally {
      setArchiving(false);
    }
  };

  const exportCalendar = async () => {
    if (!tournamentId) return;
    setCalExporting(true);
    try {
      const escapeIcs = (value = "") => String(value).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
      const events = matches.filter(match => match.match_date).map(match => {
        const date = String(match.match_date).replaceAll("-", "");
        const time = String(match.match_time || "00:00").replace(":", "").padEnd(6, "0");
        return ["BEGIN:VEVENT", `UID:${match.id}@skor.africa`, `DTSTART:${date}T${time}`, `SUMMARY:${escapeIcs(`${match.home_team_name} vs ${match.away_team_name}`)}`, `LOCATION:${escapeIcs(match.venue)}`, "END:VEVENT"].join("\r\n");
      });
      const calendar = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SKOR Africa//Fixtures//EN", ...events, "END:VCALENDAR"].join("\r\n");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
      link.download = `${season?.name || "fixtures"}.ics`;
      link.click();
      URL.revokeObjectURL(link.href);
      toast({ title: "Calendar exported", description: `${events.length} fixtures are ready to import into Google, Apple, or Outlook Calendar.` });
    } catch (e) {
      console.error("Calendar export failed:", e);
      toast({ title: "Export failed", description: e?.message || "Could not sync.", variant: "destructive" });
    } finally {
      setCalExporting(false);
    }
  };

  const copyRegLink = () => {
    const slug = competition?.slug || competition?.subdomain || competition?.id || "competition";
    const url = `${window.location.origin}/competition/${slug}/register?season_id=${seasonId}`;
    navigator.clipboard.writeText(url);
    toast({ title: "Link copied!", description: "Share this with team captains to register." });
  };

  const bootstrapStandings = async () => {
    if (!tournamentId) return;
    setBootstrapping(true);
    try {
      const res = await skor.functions.invoke('createTournamentStandings', { tournament_id: tournamentId });
      queryClient.invalidateQueries({ queryKey: ["season-standings", tournamentId] });
      toast({ title: "Standings bootstrapped!", description: res.data?.message || "All teams added to the standings table." });
    } catch (e) {
      toast({ title: "Failed", description: e?.message || "Could not bootstrap standings.", variant: "destructive" });
    } finally {
      setBootstrapping(false);
    }
  };

  const shareWhatsApp = () => {
    const slug = competition?.slug || competition?.subdomain || competition?.id || "competition";
    const url = `${window.location.origin}/competition/${slug}?season=${encodeURIComponent(seasonId)}`;
    const text = `Check out ${season.name} — ${competition?.name} on Skôr Africa! ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  };

  // Use tournamentId as the key for fixtures/standings (legacy bridge)
  const fixturesTournamentId = tournamentId || seasonId;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <button onClick={() => window.history.back()} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="w-5 h-5" />
        <span className="text-sm">Back to {competition?.name || "Competition"}</span>
      </button>

      <div className="mb-8">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs text-muted-foreground">{competition?.name}</span>
              <span className="text-muted-foreground">/</span>
              <Badge className={`${STATUS_COLORS[season.status] || ""} text-xs`}>{season.status}</Badge>
            </div>
            <h1 className="font-heading text-4xl sm:text-5xl">{season.name}</h1>
            <p className="text-muted-foreground text-sm mt-1">
              {SPORT_ICONS[competition?.sport] || "🏆"} {competition?.sport} • {season.tournament_type}
              {season.start_date && ` • ${season.start_date}`}
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" size="sm" onClick={copyRegLink} className="gap-1 border-border">
              <LinkIcon className="w-4 h-4" /> Reg Link
            </Button>
            <Button variant="outline" size="sm" onClick={shareWhatsApp} className="gap-1 border-border">
              <Share2 className="w-4 h-4" /> Share
            </Button>
            {tournamentId && (
              <Button variant="outline" size="sm" onClick={exportCalendar} disabled={calExporting} className="gap-1 border-border">
                <CalendarCheck className="w-4 h-4" /> {calExporting ? "Exporting..." : "Export Calendar"}
              </Button>
            )}
            {isOrganizer && nextStatus && (
              <Button size="sm" onClick={advanceStatus} disabled={advancing} className="bg-primary text-primary-foreground gap-1">
                {advancing ? "Updating..." : `Move to ${nextStatus}`} <ChevronRight className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        <WorkspaceStat label="Teams" value={teams.length} />
        <WorkspaceStat label="Matches" value={matches.length} />
        <WorkspaceStat label="Played" value={matches.filter(m => m.status === "Completed").length} />
        <WorkspaceStat label="Live" value={matches.filter(m => m.status === "Live").length} live />
        <WorkspaceStat label="Docs" value={`${matchesWithDocuments}/${matches.length}`} />
      </div>

      <div className="flex gap-1 mb-6 overflow-x-auto border-b border-border/60">
        {[
          ["overview", "Overview", LayoutDashboard],
          ["matches", "Matches", CalendarDays],
          ["standings", season.tournament_type?.toLowerCase().includes("knockout") ? "Bracket & stages" : "Standings & stages", Table2],
          ["squads", "Teams & players", Users],
          ["documents", "Documents", FileText],
          ["intelligence", "Stats, reports & sponsors", BarChart3],
          ...(isOrganizer ? [["transfers", "Transfers", ArrowRightLeft]] : []),
          ["settings", "More", MoreHorizontal],
        ].map(([id, label, Icon]) => (
          <button key={id} onClick={() => setWorkspaceTab(id)} className={`flex items-center gap-2 px-3 sm:px-4 py-3 text-sm whitespace-nowrap border-b-2 transition-colors ${workspaceTab === id ? "border-primary text-foreground font-semibold" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {workspaceTab === "overview" && (
        <div className="space-y-6">
          {canStartCompetition && (
            <div className="rounded-2xl border border-primary/30 bg-primary/[.05] p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Ready to begin</p>
                  <h2 className="mt-1 font-heading text-2xl">Start competition</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{approvedTeams.length} approved teams are ready. SKOR will use the format you already chose, prepare groups when needed and generate the opening fixtures.</p>
                </div>
                <Button onClick={startCompetition} disabled={startingCompetition} className="shrink-0 bg-primary text-primary-foreground">
                  {startingCompetition ? "Preparing…" : "Start competition"}
                </Button>
              </div>
            </div>
          )}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <WorkspaceAction icon={Radio} title="Open match" desc="Run the next live or scheduled fixture in Match Centre" onClick={() => { const m = matches.find(x => x.status === "Live") || matches.find(x => ["Scheduled","Pending"].includes(x.status)); if (m) window.location.href = `/matches/${encodeURIComponent(m.id)}`; else setWorkspaceTab("matches"); }} />
            <WorkspaceAction icon={Plus} title="Add match" desc="Create one fixture without leaving this season" onClick={() => setShowManualMatch(true)} />
            <WorkspaceAction icon={CalendarDays} title={matches.length ? "Fixture tools" : "Generate fixtures"} desc={matches.length ? "Add or manage additional fixture stages" : "Build the schedule from registered teams"} onClick={() => setShowFixtureGen(true)} disabled={!tournamentId || teams.length < 2} />
            <WorkspaceAction icon={Users} title="Manage squads" desc="Teams, players and registrations in one place" onClick={() => setWorkspaceTab("squads")} />
          </div>
          {matches.filter(m => m.status === "Live").length > 0 && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-4">
              <p className="text-xs font-black uppercase tracking-widest text-red-500">Live now</p>
              <div className="mt-2 space-y-2">{matches.filter(m => m.status === "Live").map(m => <a key={m.id} href={`/matches/${encodeURIComponent(m.id)}`} className="block text-sm font-semibold text-foreground hover:text-primary">{m.home_team_name} vs {m.away_team_name} → Match Centre</a>)}</div>
            </div>
          )}
          {canStartNextStage && (
            <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 sm:flex sm:items-center sm:justify-between sm:gap-5">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-primary">{firstStageComplete ? "Stage complete" : "Plan the next stage"}</p>
                <h2 className="mt-1 font-heading text-2xl">Start knockout stage</h2>
                {showProgressionBuilder&&<ProgressionBracketModal tournamentId={tournamentId} onClose={()=>setShowProgressionBuilder(false)}/>}
                <p className="mt-1 text-sm text-muted-foreground">SKOR will use the saved qualification rules and the final table to select the qualified teams. The completed stage, fixtures and table stay in history.</p>
              </div>
              <Button className="mt-4 shrink-0 sm:mt-0" onClick={()=>setShowProgressionBuilder(true)}>
                Configure playoff and knockout
              </Button>
            </div>
          )}
          {tournamentId && matches.length > 0 && (
            <CompetitionCompletionPanel
              competition={competition}
              season={season}
              matches={matches}
              teams={teams}
              standings={standings}
              players={seasonPlayers}
              onCompleted={() => {
                queryClient.invalidateQueries({ queryKey: ["season", seasonId] });
                queryClient.invalidateQueries({ queryKey: ["competition", season?.competition_id] });
                queryClient.invalidateQueries({ queryKey: ["seasons", season?.competition_id] });
                queryClient.invalidateQueries({ queryKey: ["historicalSeasons"] });
                queryClient.invalidateQueries({ queryKey: ["comp-hof", season?.competition_id] });
              }}
            />
          )}
          <div className="rounded-2xl border border-border bg-card p-5">
            <h2 className="font-heading text-xl">Season progress</h2>
            <p className="text-sm text-muted-foreground mt-1">{stages.length ? `${stages.length} stages configured` : "Stage structure follows the competition format"}. Completed stages stay available as the competition progresses.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {stages.length ? stages.map((stage, i) => <Badge key={stage.id || i} variant="outline">{stage.name || stage.stage_name || stage.stage_type || `Stage ${i+1}`}</Badge>) : <Badge variant="outline">{season.tournament_type || "Competition"}</Badge>}
            </div>
          </div>
        </div>
      )}

      {workspaceTab === "matches" && (
        <div className="space-y-4">
          {isOrganizer && <div className="flex flex-wrap gap-2"><Button onClick={() => setShowManualMatch(true)} className="gap-1"><Plus className="w-4 h-4" /> Add match</Button><Button variant="outline" onClick={() => setShowBulkCreate(true)}>Bulk create</Button>{teams.length >= 2 && <Button variant="outline" onClick={() => setShowFixtureGen(true)}>Generate fixtures</Button>}</div>}
          <FixturesTab matches={matches} isOrganizer={isOrganizer} tournamentId={fixturesTournamentId} teams={teams} tournament={season} />
        </div>
      )}

      {workspaceTab === "standings" && (
        <div className="space-y-5">
          <SeasonStageBuilder season={season} competition={competition} tournamentId={tournamentId} stages={stages} onChanged={() => queryClient.invalidateQueries({ queryKey: ["season-stages", seasonId] })} />
          {tournamentId && standings.length < teams.length && teams.length > 0 && <div className="flex items-center justify-between p-4 rounded-xl border border-amber-500/30 bg-amber-500/5"><div><p className="text-sm font-semibold text-amber-400">Standings incomplete</p><p className="text-xs text-muted-foreground">{teams.length} teams registered, {standings.length} currently in the table</p></div><Button size="sm" onClick={bootstrapStandings} disabled={bootstrapping}>{bootstrapping ? "Adding..." : "Add missing teams"}</Button></div>}
          <StandingsTab standings={standings} tournamentId={tournamentId} tournamentType={season.tournament_type} />
        </div>
      )}

      {workspaceTab === "squads" && (
        <Tabs defaultValue="teams"><TabsList className="bg-secondary mb-5"><TabsTrigger value="teams">Teams ({teams.length})</TabsTrigger><TabsTrigger value="players">Players ({seasonPlayers.length})</TabsTrigger><TabsTrigger value="search">Find player</TabsTrigger></TabsList><TabsContent value="teams"><SeasonTeamsTab teams={teams} seasonId={seasonId} registrationFee={season.registration_fee} tournamentId={tournamentId} /></TabsContent><TabsContent value="players"><SeasonPlayersTab seasonPlayers={seasonPlayers} seasonId={seasonId} teams={teams} isOrganizer={isOrganizer} /></TabsContent><TabsContent value="search"><PlayerSearchPanel tournamentId={tournamentId} teams={teams} /></TabsContent></Tabs>
      )}

      {workspaceTab === "documents" && (
        <div className="space-y-5">
          <div className="grid sm:grid-cols-3 gap-3">
            <WorkspaceStat label="Matches" value={matches.length} />
            <WorkspaceStat label="With documents" value={matchesWithDocuments} />
            <WorkspaceStat label="Missing" value={Math.max(0, matches.length - matchesWithDocuments)} />
          </div>
          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="p-5 border-b border-border">
              <h2 className="font-heading text-xl">Season match documents</h2>
              <p className="mt-1 text-sm text-muted-foreground">Every official or completed document attached to a match in this season appears here. Match Centre and the Season Dashboard use the same document record.</p>
            </div>
            <div className="divide-y divide-border">
              {matches.length === 0 ? <div className="p-6 text-sm text-muted-foreground">No fixtures exist for this season yet.</div> : matches.map(match => {
                const docs = seasonDocuments.filter(d => d.match_id === match.id);
                return <div key={match.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap"><span className="font-semibold">{match.home_team_name} vs {match.away_team_name}</span>{match.group_name && <Badge variant="outline">{match.group_name}</Badge>}</div>
                    <p className="mt-1 text-xs text-muted-foreground">{match.match_date ? new Date(match.match_date).toLocaleDateString() : "Date TBC"} • {docs.length ? `${docs.length} document${docs.length === 1 ? "" : "s"}` : "No documents submitted"}</p>
                    {docs.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{docs.slice(0,5).map((doc,i)=><Badge key={doc.id || `${match.id}-${i}`} variant="secondary" className="text-[10px]">{String(doc.document_type || "Document").replaceAll("_"," ")}</Badge>)}</div>}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button variant="outline" size="sm" onClick={()=>window.location.href=`/matches/${encodeURIComponent(match.id)}`}><ExternalLink className="w-3.5 h-3.5 mr-1"/>Match</Button>
                    <Button size="sm" onClick={()=>window.location.href=`/match-documents?match=${encodeURIComponent(match.id)}`}><FileText className="w-3.5 h-3.5 mr-1"/>Documents</Button>
                  </div>
                </div>;
              })}
            </div>
          </div>
        </div>
      )}

      {workspaceTab === "intelligence" && (
        <SeasonIntelligenceCommercial season={season} competition={competition} tournamentId={tournamentId} matches={matches} teams={teams} isOrganizer={isOrganizer} />
      )}

      {workspaceTab === "transfers" && isOrganizer && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5">
            <p className="text-xs font-black uppercase tracking-[.16em] text-primary">Season eligibility authority</p>
            <h2 className="mt-1 font-heading text-2xl">Transfers</h2>
            <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Review transfers for this season. Club approval and player consent happen first. Your approval is the final decision that makes the player eligible for the receiving club in this season.</p>
          </div>
          {tournamentId ? <TournamentTransferAdminPanel tournamentId={tournamentId} teams={teams} contextLabel={season?.name || "This season"} /> : <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">This season has no canonical sports-engine tournament yet. Finish Season setup before enabling transfers.</div>}
        </div>
      )}

      {workspaceTab === "settings" && (
        <Tabs defaultValue="setup"><TabsList className="bg-secondary mb-5 flex-wrap h-auto"><TabsTrigger value="setup">Season setup</TabsTrigger><TabsTrigger value="analytics">Analytics</TabsTrigger><TabsTrigger value="moderators">Moderators</TabsTrigger><TabsTrigger value="payments">Payments</TabsTrigger><TabsTrigger value="share">Share & status</TabsTrigger></TabsList><TabsContent value="setup">
        <div className="space-y-4"><SeasonSetupChecklist teams={teams} stages={stages} matches={matches} season={season} onTeams={()=>setShowRegister(true)} onStages={()=>setWorkspaceTab("standings")} onFixtures={()=>setShowFixtureGen(true)} /><SeasonStageBuilder season={season} competition={competition} tournamentId={tournamentId} stages={stages} onChanged={() => queryClient.invalidateQueries({ queryKey: ["season-stages", seasonId] })} /><SeasonCompetitionRules season={season} tournament={tournament} stages={stages} onChanged={() => { queryClient.invalidateQueries({ queryKey: ["season", seasonId] }); queryClient.invalidateQueries({ queryKey: ["season-tournament", tournamentId] }); queryClient.invalidateQueries({ queryKey: ["season-stages", seasonId] }); }} /><div className="grid sm:grid-cols-2 gap-4">
          <WorkspaceAction icon={Users} title="Register team" desc="Add a team to this season" onClick={() => setShowRegister(true)} />
          <WorkspaceAction icon={CalendarDays} title="Fixture setup" desc="Generate or add fixtures" onClick={() => setShowFixtureGen(true)} disabled={!tournamentId || teams.length < 2} />
          <WorkspaceAction icon={LinkIcon} title="Registration link" desc="Copy the public team registration link" onClick={copyRegLink} />
          <WorkspaceAction icon={CalendarCheck} title="Export calendar" desc="Download fixtures as an ICS calendar" onClick={exportCalendar} disabled={!tournamentId || calExporting} />
        </div></div></TabsContent><TabsContent value="analytics"><SeasonAnalyticsPanel seasonId={seasonId} /></TabsContent><TabsContent value="moderators"><SeasonModeratorsPanel seasonId={seasonId} isOwner={isOrganizer} /></TabsContent><TabsContent value="payments"><PaymentStatusDashboard tournamentId={tournamentId} registrationFee={season.registration_fee} /></TabsContent><TabsContent value="share"><div className="grid sm:grid-cols-2 gap-4"><WorkspaceAction icon={Share2} title="Share season" desc="Share the public competition page with this season selected" onClick={shareWhatsApp} />{nextStatus && isOrganizer && <WorkspaceAction icon={ChevronRight} title={`Move to ${nextStatus}`} desc="Advance the season lifecycle when ready" onClick={advanceStatus} disabled={advancing} />}</div></TabsContent></Tabs>
      )}

      {season.status === "Ended" && (
        <div className="mt-6 rounded-2xl border border-primary/30 bg-card p-5">
          <p className="text-xs font-black uppercase tracking-widest text-primary">Competition completed</p>
          <h2 className="mt-1 font-heading text-xl">Champion and history are managed automatically</h2>
          <p className="mt-1 text-sm text-muted-foreground">The completed edition remains available with its stages, results, standings and champion while the competition can move to a new current season.</p>
        </div>
      )}

      {tournamentId && (
        <>
          <RegisterTeamDialog
            open={showRegister}
            onClose={() => {
              setShowRegister(false);
              queryClient.invalidateQueries({ queryKey: ["season-teams", seasonId, tournamentId] });
            }}
            tournament={{ ...season, id: tournamentId, name: `${competition?.name} — ${season.name}` }}
            organizerMode
          />
          <FixtureGeneratorDialog
            open={showFixtureGen}
            onClose={() => setShowFixtureGen(false)}
            onDone={() => queryClient.invalidateQueries({ queryKey: ["season-matches", tournamentId] })}
            tournamentId={tournamentId}
            tournamentType={season?.tournament_type || season?.qualification_rules?.format}
          />
          <ManualMatchModal
            open={showManualMatch}
            onClose={() => {
              setShowManualMatch(false);
              queryClient.invalidateQueries({ queryKey: ["season-matches", tournamentId] });
            }}
            tournamentId={tournamentId}
            competitionId={competition?.id}
            seasonId={seasonId}
            teams={teams}
          />
          <BulkMatchCreateModal
            open={showBulkCreate}
            onClose={() => {
              setShowBulkCreate(false);
              queryClient.invalidateQueries({ queryKey: ["season-matches", tournamentId] });
            }}
            tournamentId={tournamentId}
            competitionId={competition?.id}
            seasonId={seasonId}
            teams={teams}
            existingMatches={matches}
          />
        </>
      )}
    </div>
  );
}


function SeasonSetupChecklist({ teams, stages, matches, season, onTeams, onStages, onFixtures }) {
  const items = [
    { label: "Season created", done: !!season?.id },
    { label: "Add teams", done: teams.length >= 2, action: onTeams },
    { label: "Set stages & format", done: stages.length > 0, action: onStages },
    { label: "Create fixtures", done: matches.length > 0, action: onFixtures },
  ];
  return <div className="rounded-2xl border border-border bg-card p-5"><div className="flex items-center justify-between"><div><h2 className="font-heading text-xl">Season setup</h2><p className="mt-1 text-sm text-muted-foreground">Finish these four steps to get the season ready.</p></div><Badge variant="outline">{items.filter(x=>x.done).length}/{items.length}</Badge></div><div className="mt-4 divide-y divide-border">{items.map((item,i)=><button key={item.label} type="button" disabled={item.done || !item.action} onClick={item.action} className="w-full flex items-center gap-3 py-3 text-left disabled:cursor-default"><div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${item.done ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>{item.done ? "✓" : i+1}</div><span className={`text-sm ${item.done ? "text-muted-foreground" : "font-semibold"}`}>{item.label}</span>{!item.done && item.action && <ChevronRight className="ml-auto w-4 h-4 text-muted-foreground"/>}</button>)}</div></div>;
}

function WorkspaceStat({ label, value, live = false }) {
  return <div className="rounded-xl border border-border bg-card p-4"><p className={`font-heading text-2xl ${live && Number(value) > 0 ? "text-red-500" : ""}`}>{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>;
}

function WorkspaceAction({ icon: Icon, title, desc, onClick, disabled = false }) {
  return <button type="button" disabled={disabled} onClick={onClick} className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"><Icon className="w-5 h-5 text-primary mb-2"/><p className="font-semibold text-sm">{title}</p><p className="text-xs text-muted-foreground mt-1">{desc}</p></button>;
}
