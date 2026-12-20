import OrganizerNavigation from '@/components/organizer/OrganizerNavigation';
import OrganizerAreaNav from '@/components/organizer/OrganizerAreaNav';
import TournamentControlCard from '@/components/organizer/TournamentControlCard';
import { readFanFeatures, writeFanFeatures, FAN_TABS } from '@/lib/organizerAreas';
import WorkspaceMatchList from '@/components/organizer/WorkspaceMatchList';
import { organizerQueue, competitionPhase, scopeSeasonRows, teamSquad, isPendingRegistration } from '@/lib/organizerWorkspace';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { selectCompetitionSeason, tournamentWorkspaceUrl, readWorkspaceRows, readTournamentWorkspaceRows } from "@/lib/competitionWorkspace";
import React, { useMemo, useState, useEffect } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AlertsNudge from "@/components/notifications/AlertsNudge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Sparkles, Flame, Zap,
  ChevronLeft, Plus, Trophy, Calendar, Copy, ExternalLink,
  Settings, Users, BarChart2, DollarSign, Shield, Newspaper, TrendingUp,
  Edit3, Camera, Swords, Target, Shirt, MessageCircle, Star, ScanLine, Share2, Flag, Loader2 as CardsLoader,
  ShieldAlert, Award,
  ClipboardCheck,
  Tv,
} from "lucide-react";
const RefereeAdminPanel = React.lazy(() => import("@/components/referees/RefereeAdminPanel"));
const OrganizerCertificatesPanel = React.lazy(() => import("@/components/certificates/OrganizerCertificatesPanel"));
const OrganizerCardFines = React.lazy(() => import("@/components/discipline/OrganizerCardFines"));
// Share cards load only when the tab is opened.
const CardStudioPanel = React.lazy(() => import("@/pages/CardStudio").then((m) => ({ default: m.CardStudioPanel })));
import { generateSlug } from "@/lib/subdomainUtils";
import { SPORT_ICONS, STATUS_COLORS, formatNaira } from "@/lib/constants";
import { getCompetitionAccess } from "@/lib/permissionEngine";
const OrganizerTeamActions = React.lazy(() => import("@/components/tournament/OrganizerTeamActions"));
const TeamPlayerListDownload = React.lazy(() => import("@/components/tournament/TeamPlayerListDownload"));
const CommercialCampaignManager = React.lazy(() => import("@/components/sponsors/CommercialCampaignManager"));
const SettingsSponsors = React.lazy(() => import("@/components/sponsors/SettingsSponsors"));
const OfficialAwardsEditor = React.lazy(() => import("@/components/competition/OfficialAwardsEditor"));
const OrganizerFanLeaguePanel = React.lazy(() => import("@/components/fanleague/OrganizerFanLeaguePanel"));
const StandingsTab = React.lazy(() => import("@/components/tournament/StandingsTab"));
const RegisterTeamDialog = React.lazy(() => import("@/components/tournament/RegisterTeamDialog"));
const TeamListUpload = React.lazy(() => import("@/components/tournament/TeamListUpload"));
const TeamPlayerInvite = React.lazy(() => import("@/components/tournament/TeamPlayerInvite"));
const CompetitionAnalyticsV1 = React.lazy(() => import("@/components/analytics/CompetitionAnalyticsV1"));
const CreateSeasonModal = React.lazy(() => import("@/components/competition/CreateSeasonModal"));
const HistoryTab = React.lazy(() => import("@/components/competition/HistoryTab"));
const CompetitionSiteSettings = React.lazy(() => import("@/components/competition/CompetitionSiteSettings"));
const PaymentStatusDashboard = React.lazy(() => import("@/components/competition/PaymentStatusDashboard"));
const CompetitionStaffPanel = React.lazy(() => import("@/components/competition/CompetitionStaffPanel"));
const CompetitionPlayersTab = React.lazy(() => import("@/components/competition/CompetitionPlayersTab"));
const CompetitionLeaderboards = React.lazy(() => import("@/components/competition/CompetitionLeaderboards"));
const BulkMatchCreateModal = React.lazy(() => import("@/components/fixtures/BulkMatchCreateModal"));
const FixtureGeneratorDialog = React.lazy(() => import("@/components/fixtures/FixtureGeneratorDialog"));
const RegistrationStatusDashboard = React.lazy(() => import("@/components/competition/RegistrationStatusDashboard"));
const TournamentTransferAdminPanel = React.lazy(() => import("@/components/transfers/TournamentTransferAdminPanel"));
const OrganizerPollsPanel = React.lazy(() => import("@/components/competition/OrganizerPollsPanel"));
const OrganizerPredictionsPanel = React.lazy(() => import("@/components/competition/OrganizerPredictionsPanel"));
const OrganizerBanterPanel = React.lazy(() => import("@/components/competition/OrganizerFanEngagementPanels").then(m => ({ default: m.OrganizerBanterPanel })));
const OrganizerFantasyPanel = React.lazy(() => import("@/components/competition/OrganizerFanEngagementPanels").then(m => ({ default: m.OrganizerFantasyPanel })));
const OrganizerTotwPanel = React.lazy(() => import("@/components/competition/OrganizerTotwPanel"));
const MatchDataPanel = React.lazy(() => import("@/components/competition/MatchDataPanel"));
const OrganizerMatchdayPanel = React.lazy(() => import("@/components/competition/OrganizerMatchdayPanel"));
const PendingLineupsPanel = React.lazy(() => import("@/components/competition/PendingLineupsPanel"));
const OrganizerFanSponsorsPanel = React.lazy(() => import("@/components/competition/OrganizerFanSponsorsPanel"));
const CastSettingsPanel = React.lazy(() => import("@/components/competition/CastSettingsPanel"));
const CompetitionCompletionPanel = React.lazy(() => import("@/components/competition/CompetitionCompletionPanel"));
const OrganizerTodayPanel = React.lazy(() => import("@/components/organizer/OrganizerTodayPanel"));

const safe = (p, f = []) => p.catch(() => f);
const HOF_GROUPS = [["champions","Season Champions"],["players","Best Players"],["scorers","Top Scorers"],["goalkeepers","Goalkeepers"],["match_awards","Man of the Match"],["team_awards","Team Awards"],["other","Other Records"]];
function hofGroup(row){const type=`${row.record_type||""} ${row.title||""}`.toLowerCase();if(type.includes("champion")&&!type.includes("runner"))return"champions";if(type.includes("best_player")||type.includes("best player")||type.includes("mvp")||type.includes("player_of"))return"players";if(type.includes("top_scorer")||type.includes("top scorer")||type.includes("golden boot"))return"scorers";if(type.includes("goalkeeper")||type.includes("golden glove"))return"goalkeepers";if(type.includes("man_of_match")||type.includes("man of the match")||type.includes("motm"))return"match_awards";if(type.includes("runner")||type.includes("third")||type.includes("fair_play")||type.includes("fair play"))return"team_awards";return"other"}

const PRIMARY_TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart2 },
  { id: 'seasons', label: 'Tournaments & seasons', icon: Calendar },
  { id: 'people', label: 'Teams & players', icon: Users },
  { id: 'fixtures', label: 'Matches', icon: Swords },
  { id: 'standings', label: 'Standings & awards', icon: Trophy },
  { id: 'cards', label: 'Share cards', icon: Share2 },
  { id: 'referees', label: 'Referees', icon: Flag },
  { id: 'certificates', label: 'Award winners & certificates', icon: Award },
  { id: 'discipline', label: 'Discipline & fines', icon: ShieldAlert },
  { id: 'polls', label: 'Polls', icon: BarChart2 },
  { id: 'matchday', label: 'Match day', icon: ScanLine },
  { id: 'match-data', label: 'Match data', icon: ClipboardCheck },
  { id: 'totw', label: 'Team of the week', icon: Star },
  { id: 'fan-league', label: 'Fan League', icon: Flame },
  { id: 'predictions', label: 'Predictions', icon: Target },
  { id: 'fantasy', label: 'Fantasy', icon: Shirt },
  { id: 'banter', label: 'Banter', icon: MessageCircle },
  { id: 'site-settings', label: 'Settings', icon: Settings },
];
const MORE_TABS = [
  { id: 'campaigns', label: 'Sponsors & campaigns', icon: DollarSign },
  { id: 'fan-sponsors', label: 'Fan feature sponsors', icon: DollarSign },
  { id: 'cast', label: 'Skor Cast (live overlay)', icon: Tv },
  { id: 'payments', label: 'Payments', icon: DollarSign },
  { id: 'registrations', label: 'Registration reports', icon: Shield },
  { id: 'transfers', label: 'Transfers', icon: DollarSign },
  { id: 'analytics', label: 'Analytics', icon: TrendingUp },
  { id: 'media', label: 'Media', icon: Camera },
  { id: 'hof', label: 'Hall of fame', icon: Trophy },
  { id: 'history', label: 'History', icon: Newspaper },
];

// Only the creator / super-admin / explicitly granted staff may manage.
const EMERGENCY_ALLOW_LOGGED_IN_COMPETITION_MANAGE = false;

export default function CompetitionDashboard() {
  const [urlParams, setUrlParams] = useSearchParams();
  const competitionId = urlParams.get("id");
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showCreateSeason, setShowCreateSeason] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showBulkCreate, setShowBulkCreate] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);
  const requestedTab = urlParams.get('section') || 'overview';
  const activeTab = [...PRIMARY_TABS, ...MORE_TABS].some(t=>t.id===requestedTab) ? requestedTab : 'overview';
  const setActiveTab = tab => setUrlParams(previous => { const next=new URLSearchParams(previous); next.set('section',tab); next.delete('team'); return next; });
  const [showAddTeam, setShowAddTeam] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');
  const [hofFilter, setHofFilter] = useState("champions");
  const [fanFeatures, setFanFeatures] = useState(() => readFanFeatures(competitionId) || FAN_TABS.includes(requestedTab));
  const toggleFanFeatures = on => { setFanFeatures(on); writeFanFeatures(competitionId, on); };

  const { data: competition } = useQuery({
    queryKey: ["competition", competitionId],
    queryFn: () => skor.entities.Competition.filter({ id: competitionId }),
    select: d => d?.[0],
    enabled: !!competitionId,
  });

  const { data: seasons = [], error: seasonsError, isLoading: loadingSeasons } = useQuery({
    queryKey: ["seasons", competitionId],
    queryFn: () => readWorkspaceRows(() => skor.supabase.from("seasons").select("*").eq("competition_id", competitionId).order("id")),
    enabled: !!competitionId,
  });

  const { data: hallOfFame = [] } = useQuery({
    queryKey: ["comp-hof", competitionId],
    queryFn: () => safe(skor.entities.CompetitionHallOfFame.filter({ competition_id: competitionId }, "-season_year", 100), []),
    enabled: !!competitionId,
  });

  useEffect(() => {
    if (competition?.superseded_by_competition_id) navigate(`/organizer/competition?id=${encodeURIComponent(competition.superseded_by_competition_id)}`, {replace:true});
  }, [competition?.superseded_by_competition_id, navigate]);

  const defaultSeason = selectCompetitionSeason(competition, seasons);
  const latestSeason = seasons.find(s=>s.id===urlParams.get('season')) || seasons.find(s=>s.tournament_id===urlParams.get('tournament')) || defaultSeason;
  const tournamentIds = latestSeason?.tournament_id ? [latestSeason.tournament_id] : [];
  const { data: selectedTournament } = useQuery({
    queryKey: ['organizer-selected-tournament', latestSeason?.tournament_id],
    queryFn: () => skor.entities.Tournament.filter({id:latestSeason.tournament_id}).then(rows=>rows[0]),
    enabled: !!latestSeason?.tournament_id,
  });
  const { data: standings = [], error: standingsError } = useQuery({
    queryKey: ['organizer-selected-standings', latestSeason?.tournament_id],
    queryFn: () => readTournamentWorkspaceRows(skor.supabase, 'standings', tournamentIds),
    enabled: !!latestSeason?.tournament_id && activeTab==='standings',
  });

  const { data: allTeams = [], error: allTeamsError, isLoading: loadingTeams } = useQuery({
    queryKey: ["comp-dash-teams", tournamentIds.join(",")],
    queryFn: () => readTournamentWorkspaceRows(skor.supabase, "teams", tournamentIds),
    enabled: tournamentIds.length > 0,
  });

  const { data: allPlayers = [], error: allPlayersError, isLoading: loadingPlayers } = useQuery({
    queryKey: ["comp-dash-players", tournamentIds.join(",")],
    queryFn: () => readTournamentWorkspaceRows(skor.supabase, "tournament_players", tournamentIds),
    enabled: tournamentIds.length > 0,
  });

  const { data: allMatches = [], error: allMatchesError, isLoading: loadingMatches } = useQuery({
    queryKey: ["comp-dash-matches", tournamentIds.join(",")],
    queryFn: () => readTournamentWorkspaceRows(skor.supabase, "matches", tournamentIds),
    enabled: tournamentIds.length > 0,
  });

  const { data: allRegistrations = [], error: allRegistrationsError, isLoading: loadingRegistrations } = useQuery({
    queryKey: ["comp-dash-registrations", competitionId, latestSeason?.id, tournamentIds.join(",")],
    queryFn: async () => {
      const groups = [];
      if (competitionId) groups.push(await readWorkspaceRows(() => skor.supabase.from("team_registrations").select("*").eq("competition_id", competitionId).order("id")));
      const byTournament = await readTournamentWorkspaceRows(skor.supabase, "team_registrations", tournamentIds);
      groups.push(byTournament);
      const seen = new Set();
      return scopeSeasonRows(groups.flat(), latestSeason, {includeUnassigned:latestSeason?.id===defaultSeason?.id}).filter(r => {
        const key = r.id || `${r.club_id || ""}:${r.team_id || ""}:${r.tournament_id || ""}`;
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    },
    enabled: !!competitionId,
  });

  const deleteMutation = useMutation({
    mutationFn: () => skor.entities.Competition.delete(competitionId),
    onSuccess: () => { toast.success("Competition deleted!"); navigate("/dashboard"); },
    onError: (err) => toast.error(err?.message || "Failed to delete competition."),
  });


  const { data: myAccessRows = [] } = useQuery({
    queryKey: ["competition-access", competitionId, user?.email, user?.id],
    queryFn: async () => {
      const byEmail = user?.email
        ? await safe(skor.entities.CompetitionAccess?.filter?.({ competition_id: competitionId, email: user.email }, "", 20) || Promise.resolve([]), [])
        : [];
      const byUserId = user?.id
        ? await safe(skor.entities.CompetitionAccess?.filter?.({ competition_id: competitionId, user_id: user.id }, "", 20) || Promise.resolve([]), [])
        : [];
      const seen = new Set();
      return [...byEmail, ...byUserId].filter(r => { if (seen.has(r.id)) return false; seen.add(r.id); return true; });
    },
    enabled: !!competitionId && !!(user?.email || user?.id),
  });

  const { data: allAccessRows = [] } = useQuery({
    queryKey: ["competition-access-all", competitionId],
    queryFn: () => safe(skor.entities.CompetitionAccess?.filter?.({ competition_id: competitionId }, "email", 200) || Promise.resolve([]), []),
    enabled: !!competitionId,
  });

  const sub = competition?.slug || competition?.subdomain || generateSlug(competition?.name || "competition");
  const siteUrl = `https://skor.africa/competition/${sub}`;
  const clubInviteUrl = `https://skor.africa/join/competition/${sub}`;
  const competitionPermission = getCompetitionAccess({ user, competition, accessRows: myAccessRows });

  // Inline access check — belt-and-suspenders so creator is never blocked
  const userEmail = (user?.email || "").toLowerCase().trim();
  const userId = user?.id || user?._id || "";
  const createdBy = (competition?.created_by || "").toLowerCase().trim();
  const ownerEmail = (competition?.owner_email || "").toLowerCase().trim();
  const organizerEmail = (competition?.organizer_email || "").toLowerCase().trim();
  const managerEmail = (competition?.manager_email || "").toLowerCase().trim();
  const ownerId = competition?.owner_id || "";
  const createdById = competition?.created_by_id || "";

  const isCreator = userEmail && (
    userEmail === createdBy ||
    userEmail === ownerEmail ||
    userEmail === organizerEmail ||
    userEmail === managerEmail
  );
  const isOwnerById = userId && (
    userId === ownerId ||
    userId === createdById ||
    userId === competition?.created_by
  );
  const isMasterAdmin = userEmail === "toyosolaamuludun@gmail.com";
  const ACTIVE_STATUSES = new Set(["active", "approved", "", undefined, null]);
  const MANAGER_ROLES = new Set(["owner", "admin", "manager", "moderator", "organizer", "staff"]);
  const hasCompetitionAccess = myAccessRows.some(row => {
    const rowStatus = (row.status || "").toLowerCase();
    const statusOk = !row.status || ACTIVE_STATUSES.has(rowStatus);
    const roleOk = MANAGER_ROLES.has((row.role || "").toLowerCase());
    const emailMatch = userEmail && (row.user_email || row.email || "").toLowerCase().trim() === userEmail;
    const idMatch = userId && (row.user_id || row.userId || "") === userId;
    return statusOk && roleOk && (emailMatch || idMatch);
  });

  const canManageCompetition =
    isMasterAdmin ||
    user?.role === "admin" ||
    user?.role === "super_admin" ||
    !!isCreator ||
    !!isOwnerById ||
    hasCompetitionAccess ||
    competitionPermission.canManage ||
    (EMERGENCY_ALLOW_LOGGED_IN_COMPETITION_MANAGE && !!userEmail);


  const clubRows = useMemo(() => {
    const rows = [];
    const seen = new Set();
    allTeams.forEach(team => {
      const registration = allRegistrations.find(r => r.team_id === team.id || (team.club_id && r.club_id === team.club_id));
      const key = team.id || registration?.id || team.club_id;
      if (!key || seen.has(key)) return;
      seen.add(key);
      if(registration?.id)seen.add(registration.id);
      rows.push({ team, registration });
    });
    allRegistrations.forEach(registration => {
      if(seen.has(registration.id))return;
      const key = registration.team_id || registration.club_id || registration.id;
      if (!key || seen.has(key)) return;
      seen.add(key);
      rows.push({
        registration,
        team: {
          id: registration.team_id || registration.id,
          club_id: registration.club_id,
          name: registration.team_name || registration.club_name || registration.display_name || "Registered Club",
          captain_name: registration.captain_name,
          captain_whatsapp: registration.captain_whatsapp,
          registration_status: registration.registration_status || registration.status,
          amount_paid: Number(registration.amount_paid || 0),
          logo_url: registration.logo_url || "",
        }
      });
    });
    return rows;
  }, [allTeams, allRegistrations]);

  if (!competition) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
    </div>
  );

  if (!canManageCompetition) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <Shield className="w-12 h-12 text-primary mx-auto mb-4" />
        <h1 className="font-heading text-3xl mb-2">No Management Access</h1>
        <p className="text-muted-foreground mb-6">You do not have permission to manage this competition. You can still view the public microsite.</p>
        <a href={siteUrl} className="inline-flex items-center gap-2 bg-primary text-primary-foreground rounded-lg px-4 py-2 font-bold no-underline"><ExternalLink className="w-4 h-4" /> Open Public Site</a>
      </div>
    );
  }

  const queue = organizerQueue(allMatches, allRegistrations);
  const phase = competitionPhase(latestSeason, allMatches);
  const visibleClubRows = clubRows.filter(({team})=>!teamSearch || `${team.name} ${teamSquad(allPlayers,team).map(p=>p.display_name).join(' ')}`.toLowerCase().includes(teamSearch.toLowerCase()));

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:py-8">
      <div className="hidden md:block"><OrganizerNavigation/></div>
      <Link to="/organizer-hub?section=competitions" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground"><ChevronLeft className="h-4 w-4"/>Competitions</Link>
      {/* Back */}
      {/* Header */}
      <div className="mb-6 flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          {competition.logo_url ? (
            <img src={competition.logo_url} alt={competition.name} className="w-16 h-16 rounded-xl object-cover border border-border/50" />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-primary/10 flex items-center justify-center text-3xl">
              {SPORT_ICONS[competition.sport] || "🏆"}
            </div>
          )}
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">Competition workspace</p>
            <h1 className="font-heading text-3xl sm:text-4xl">{competition.name}</h1>
            <p className="text-muted-foreground text-sm mt-1">
              {competition.sport} · Est. {competition.founded_year || "—"} · {seasons.length} seasons
            </p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <a href={siteUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-xs font-bold border border-border rounded-lg px-3 py-2 hover:bg-secondary transition-colors no-underline text-foreground">
            <ExternalLink className="w-3.5 h-3.5" /> Public Site
          </a>

        </div>
      </div>

      {/* Draft + Open Registration warning */}
      {competition?.status === "Draft" && competition?.registration_open && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 px-5 py-4 rounded-xl border border-yellow-500/30 bg-yellow-500/10">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-yellow-400 mb-1">⚠️ Status Conflict</p>
            <p className="text-sm text-yellow-300">This competition is <strong>Draft</strong> but has <strong>registration open</strong>. Set status to <strong>Open</strong> to allow public registration.</p>
          </div>
          <button onClick={() => setActiveTab("overview")} className="text-xs font-bold text-yellow-400 hover:underline shrink-0">Fix</button>
        </div>
      )}

      {/* Club invitation link */}
      {activeTab==='people'&&latestSeason?.id===defaultSeason?.id&&<div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-5 py-4 rounded-xl border border-primary/30 bg-primary/5">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">Invite Clubs</p>
          <p className="text-sm text-muted-foreground">Share this link with club managers. Existing clubs request to join with their permanent SKOR profile.</p>
          <p className="mt-2 text-xs font-mono break-all">{clubInviteUrl}</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button onClick={() => { navigator.clipboard.writeText(clubInviteUrl); toast.success("Club invitation link copied!"); }} className="flex items-center gap-1.5 text-xs font-bold text-primary border border-primary/30 rounded-lg px-3 py-2 hover:bg-primary/10 transition-colors"><Copy className="w-3.5 h-3.5" /> Copy Invite</button>
          <a href={clubInviteUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-xs font-bold bg-primary text-primary-foreground rounded-lg px-3 py-2 no-underline"><ExternalLink className="w-3.5 h-3.5" /> Preview</a>
        </div>
      </div>

      }
      {/* Microsite banner */}
      {activeTab==='site-settings'&&<div className="mb-6 flex flex-wrap items-center justify-between gap-4 px-5 py-4 rounded-xl border border-primary/30 bg-primary/5">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">🌐 Competition Microsite</p>
          <p className="break-all text-sm font-mono">{siteUrl}</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button onClick={() => { navigator.clipboard.writeText(siteUrl); toast.success("Copied!"); }} className="flex items-center gap-1.5 text-xs font-bold text-primary border border-primary/30 rounded-lg px-3 py-1.5 hover:bg-primary/10 transition-colors">
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
          <a href={siteUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-xs font-bold bg-primary text-primary-foreground rounded-lg px-3 py-1.5 no-underline">
            <ExternalLink className="w-3.5 h-3.5" /> Visit
          </a>
        </div>
      </div>

      }
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3"><label htmlFor="organizer-season" className="text-xs font-semibold text-muted-foreground">Tournament or season</label><select id="organizer-season" value={latestSeason?.id||''} onChange={event=>{setShowAddTeam(false);setShowBulkCreate(false);setTeamSearch('');setUrlParams(previous=>{const next=new URLSearchParams(previous);next.set('season',event.target.value);next.delete('team');next.delete('tournament');return next;});}} className="min-h-11 min-w-0 max-w-full flex-1 rounded-lg border border-border bg-background px-3 text-sm">{!seasons.length&&<option value="">No seasons yet</option>}{seasons.map(season=><option key={season.id} value={season.id}>{season.name}{season.id===defaultSeason?.id?' (Current)':''}</option>)}</select></div>
      {[seasonsError,standingsError,allTeamsError,allPlayersError,allMatchesError,allRegistrationsError].some(Boolean) && <p role="alert" className="mb-4 rounded-xl border border-red-500/30 p-4 text-sm">Some competition data could not load. Counts may be incomplete. Refresh to retry.</p>}
      {latestSeason?.tournament_id && ['overview','fixtures','matchday'].includes(activeTab) && (
        <Link to={`/organizer/match-day?t=${encodeURIComponent(latestSeason.tournament_id)}`} className="mb-4 flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 hover:bg-primary/15">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-xl text-primary-foreground">📋</span>
          <span className="min-w-0 flex-1"><span className="block font-black">Match Day</span><span className="block text-xs text-muted-foreground">Today's fixtures, lineups, bans and kick-off on one screen</span></span>
          <span className="text-sm font-black text-primary">Open →</span>
        </Link>
      )}
      {activeTab==='overview'&&<AlertsNudge className="mb-4" reason="Get a phone alert when a team registers, submits its squad or sends a lineup." />}
      <OrganizerAreaNav activeTab={activeTab} tabs={[...PRIMARY_TABS, ...MORE_TABS]} onSelect={setActiveTab} fanFeatures={fanFeatures} onFanFeatures={toggleFanFeatures}/>
      <React.Suspense fallback={<div role="status" className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground"><CardsLoader className="h-4 w-4 animate-spin"/>Loading…</div>}>

      {(loadingSeasons||loadingTeams||loadingPlayers||loadingMatches||loadingRegistrations)&&<p role="status" className="mb-4 text-sm text-muted-foreground">Loading this season’s workspace...</p>}
      {activeTab==='overview'&&<div className="mb-6 space-y-6">{selectedTournament&&<TournamentControlCard tournament={selectedTournament} teams={allTeams.filter(t=>t.tournament_id===selectedTournament.id)} onOpenTab={setActiveTab}/>}{canManageCompetition&&latestSeason?.tournament_id&&<React.Suspense fallback={null}><OrganizerTodayPanel tournamentId={latestSeason.tournament_id} onOpenTab={setActiveTab}/></React.Suspense>}</div>}
      {activeTab==='overview'&&!(loadingSeasons||loadingTeams||loadingPlayers||loadingMatches||loadingRegistrations)&&<div className="space-y-6">{canManageCompetition&&latestSeason?.tournament_id&&<button type="button" onClick={()=>setActiveTab('cards')} className="flex w-full items-center gap-4 rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/10 to-transparent p-4 text-left"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-black"><Share2 className="h-5 w-5"/></span><span className="min-w-0 flex-1"><span className="block font-bold">Share cards</span><span className="block text-sm text-muted-foreground">Results, fixtures, player of the match, top scorers, tables and awards, ready to post or send to players, clubs and fans.</span></span><span className="shrink-0 text-sm font-bold text-primary">Open →</span></button>}
        <section className="rounded-2xl border border-primary/25 bg-primary/5 p-5"><p className="text-xs font-bold uppercase tracking-widest text-primary">{phase==='before'?'Before kickoff':phase==='during'?'Tournament in progress':'Finish this season'}</p><h2 className="mt-2 font-heading text-2xl">{phase==='before'?'Prepare teams and fixtures':phase==='during'?'Today comes first':'Confirm results and awards'}</h2><p className="mt-2 text-sm text-muted-foreground">{latestSeason?.name||'Create a season to start organizing your competition.'}</p><div className="mt-4 flex flex-wrap gap-2"><Button onClick={()=>latestSeason ? setActiveTab(phase==='before'?'people':phase==='during'?'fixtures':'standings') : setShowCreateSeason(true)}>{!latestSeason?'Create first season':phase==='before'?'Review teams':phase==='during'?'Open matches':'Review standings & awards'}</Button>{latestSeason&&<Button variant="outline" onClick={()=>setActiveTab('fixtures')}>Arrange fixtures</Button>}</div></section>
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <section><h2 className="mb-3 font-heading text-2xl">Happening today</h2>{!!queue.live.length&&<div className="mb-3"><p className="mb-2 text-xs font-bold text-red-400">Live now</p><WorkspaceMatchList matches={queue.live}/></div>}<WorkspaceMatchList matches={queue.today.filter(m=>!queue.live.some(l=>l.id===m.id))} empty="No other matches scheduled for today."/>{!queue.today.length&&!!queue.upcoming.length&&<div className="mt-4"><h3 className="mb-2 text-sm font-semibold">Next matches</h3><WorkspaceMatchList matches={queue.upcoming.slice(0,3)}/></div>}</section>
          <section><h2 className="mb-3 font-heading text-2xl">Needs attention</h2><div className="space-y-3 rounded-2xl border border-border bg-card p-4"><button onClick={()=>setActiveTab('people')} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl bg-secondary/40 p-3 text-left text-sm"><span>Registrations to review</span><Badge variant="outline">{queue.pending.length}</Badge></button>{!!queue.needsResult.length&&<><p className="text-sm font-semibold">{queue.needsResult.length} earlier matches need results</p><WorkspaceMatchList matches={queue.needsResult.slice(0,3)}/></>}{!queue.pending.length&&!queue.needsResult.length&&<p className="text-sm text-muted-foreground">No outstanding registrations or earlier results.</p>}</div></section>
        </div>
        <section className="rounded-2xl border border-border bg-card p-5"><h2 className="font-heading text-2xl">What to do next</h2><div className="mt-4 grid gap-3 sm:grid-cols-3">{[{label:'Teams & players',detail:`${allTeams.length} teams, ${allPlayers.length} players`,tab:'people'},{label:'Matches',detail:`${allMatches.length} fixtures in this season`,tab:'fixtures'},{label:phase==='after'?'Complete the season':'Standings & awards',detail:'Qualification, knockout progression and awards',tab:'standings'}].map(action=><button key={action.tab} onClick={()=>setActiveTab(action.tab)} className="min-h-24 rounded-xl border border-border p-4 text-left hover:border-primary"><p className="font-semibold">{action.label}</p><p className="mt-2 text-xs text-muted-foreground">{action.detail}</p></button>)}</div></section>
      </div>}
      {activeTab==='standings'&&<div className="space-y-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-heading text-2xl">Standings & awards</h2><p className="mt-1 text-sm text-muted-foreground">{latestSeason?.name||'Select a season first.'}</p></div>{latestSeason?.tournament_id&&<div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to={tournamentWorkspaceUrl(latestSeason,'fixtures')}>Qualification & knockout</Link></Button><Button asChild variant="outline"><Link to={`/settings?tournament=${encodeURIComponent(latestSeason.tournament_id)}#competition`}>Manage awards</Link></Button></div>}</div>{latestSeason?.tournament_id&&<StandingsTab key={latestSeason.id} standings={standings} tournamentId={latestSeason.tournament_id} tournamentType={selectedTournament?.tournament_type||latestSeason.tournament_type}/>}
          {latestSeason && phase==='after' && (
            <CompetitionCompletionPanel
              competition={competition}
              season={latestSeason}
              matches={allMatches.filter(m => m.tournament_id === latestSeason.tournament_id)}
              teams={allTeams}
              standings={standings}
              players={allPlayers.filter(p => p.tournament_id === latestSeason.tournament_id)}
              onCompleted={() => {
                queryClient.invalidateQueries({ queryKey: ["competition", competitionId] });
                queryClient.invalidateQueries({ queryKey: ["seasons", competitionId] });
                queryClient.invalidateQueries({ queryKey: ["comp-hof", competitionId] });
                queryClient.invalidateQueries({ queryKey: ["historicalSeasons", competitionId] });
              }}
            />
          )}

      </div>}

      <PendingLineupsPanel tournamentId={latestSeason?.tournament_id} />

      {/* SEASONS */}
      {activeTab === "analytics" && (
        <CompetitionAnalyticsV1 competition={competition} seasons={seasons} matches={allMatches} players={allPlayers} teams={allTeams} />
      )}

      {activeTab==='fixtures'&&<section className="space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-heading text-2xl">Matches</h2><p className="mt-1 text-sm text-muted-foreground">Open a match for its lineup, clock, events and result.</p></div>{latestSeason?.tournament_id&&<div className="flex flex-wrap gap-2"><Button onClick={()=>setShowGenerator(true)}><Sparkles className="mr-2 h-4 w-4"/>Auto-generate fixtures</Button><Button variant="outline" onClick={()=>setShowBulkCreate(true)}><Plus className="mr-2 h-4 w-4"/>Add fixtures manually</Button><Button asChild variant="outline"><Link to="/match/create"><Zap className="mr-2 h-4 w-4"/>Single match</Link></Button><Button asChild variant="outline"><Link to={tournamentWorkspaceUrl(latestSeason,'fixtures')}>Arrange groups & schedule</Link></Button></div>}</div><WorkspaceMatchList matches={latestSeason?.tournament_id?allMatches.filter(m=>m.tournament_id===latestSeason.tournament_id):allMatches} empty="No fixtures in this season yet. Tap “Auto-generate fixtures” to build the full schedule from your approved teams."/></section>}

      {activeTab === "seasons" && (
        <div>
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h2 className="font-heading text-xl">ALL SEASONS</h2>
            <div className="flex gap-2 flex-wrap">
              {canManageCompetition && (
                <Button size="sm" onClick={() => setShowCreateSeason(true)} className="gap-1 bg-primary text-primary-foreground">
                  <Plus className="w-4 h-4" /> New Season
                </Button>
              )}
            </div>
          </div>
          {seasons.length === 0 ? (
            <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
              <Calendar className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-medium">No seasons yet</p>
              <p className="text-sm text-muted-foreground mt-1">Create the first season for this competition</p>
              {canManageCompetition && <Button onClick={() => setShowCreateSeason(true)} className="mt-4 bg-primary text-primary-foreground">Create Season</Button>}
            </div>
          ) : (
            <div className="space-y-3">
              {seasons.map(season => {
                const champion = hallOfFame.find(h => h.season_id === season.id && h.record_type === "season_champion");
                return (
                  <div key={season.id} className="group flex items-center justify-between p-5 bg-card border border-border/50 rounded-xl hover:border-primary/30 transition-all flex-wrap gap-4">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center font-heading text-xl text-primary shrink-0">
                        {season.year || "—"}
                      </div>
                      <div>
                        <p className="font-semibold">{season.name}</p>
                        <p className="text-xs text-muted-foreground">{season.tournament_type} · {season.start_date || "No date"}</p>
                        {champion && <p className="text-xs text-yellow-400 mt-1">🏆 {champion.club_name}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      {season.registration_fee > 0 && <span className="text-xs text-muted-foreground">{formatNaira(season.registration_fee)}</span>}
                      <Badge className={`${STATUS_COLORS[season.status] || ""} text-xs`}>{season.status}</Badge>
                      <button onClick={()=>setUrlParams(previous=>{const next=new URLSearchParams(previous);next.set('season',season.id);next.set('section','overview');next.delete('team');next.delete('tournament');return next;})} className="min-h-11 text-sm font-bold text-primary">Open season</button>
                      {season.tournament_id && !["Football","Futsal","Basketball","Athletics","Handball"].includes(competition?.sport) && (
                        <Link to={`/sport-engine/manage?id=${season.tournament_id}`} className="text-xs text-primary font-bold hover:underline">Sport Engine →</Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CLUBS */}
      {activeTab === "clubs" && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-heading text-xl">ALL CLUBS ({clubRows.length})</h2>
          </div>
          {clubRows.length === 0 ? (
            <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
              <Shield className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-medium">No clubs registered yet</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {clubRows.map(({ team, registration }) => (
                <ClubCard competitionId={competitionId}
                  key={team.id || registration?.id}
                  team={team}
                  registration={registration}
                  onUpdated={() => {
                    queryClient.invalidateQueries({ queryKey: ["comp-dash-teams"] });
                    queryClient.invalidateQueries({ queryKey: ["comp-dash-registrations"] });
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TEAMS & PLAYERS */}
      {activeTab === "people" && (
        <div className="space-y-8">
          <section>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-2xl">Teams & players</h2>
                <p className="mt-1 text-sm text-muted-foreground">Open a team to review its registration, squad, player link and list upload.</p>
              </div>
              {latestSeason?.tournament_id&&<Button onClick={()=>setShowAddTeam(true)}><Plus className="mr-2 h-4 w-4"/>Add team</Button>}
            </div>
            <label className="mb-4 block text-sm">Find a team or player<input type="search" value={teamSearch} onChange={e=>setTeamSearch(e.target.value)} placeholder="Team or player name" className="mt-2 min-h-11 w-full rounded-xl border border-border bg-card px-4"/></label>
            {visibleClubRows.length === 0 ? (
              <div className="rounded-2xl border border-border/50 bg-card py-10 text-center text-sm text-muted-foreground">No teams match this season or search.</div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleClubRows.map(({ team, registration }) => (
                  <ClubCard players={allPlayers} initiallyOpen={urlParams.get('team')===team.id||urlParams.get('team')===registration?.id} onClosed={()=>setUrlParams(previous=>{const next=new URLSearchParams(previous);next.delete('team');return next;},{replace:true})} competitionId={competitionId} key={team.id || registration?.id} team={team} registration={registration} onUpdated={() => { queryClient.invalidateQueries({ queryKey: ["comp-dash-teams"] }); queryClient.invalidateQueries({ queryKey: ["comp-dash-registrations"] }); queryClient.invalidateQueries({queryKey:["organizer-home-registrations"]}); }} />
                ))}
              </div>
            )}
          </section>
          <details className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-sm font-semibold">All registered players ({allPlayers.length})</summary><section className="mt-4">
            <h2 className="font-heading text-xl">PLAYERS ({allPlayers.length})</h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">Players stay connected to their SKOR identity while their competition record remains season-specific.</p>
            <CompetitionPlayersTab players={allPlayers} teams={allTeams} registrations={allRegistrations} />
          </section></details>
        </div>
      )}

      {activeTab === "discipline" && (canManageCompetition
        ? <React.Suspense fallback={<div className="grid place-items-center py-16"><CardsLoader className="h-7 w-7 animate-spin text-primary" /></div>}><OrganizerCardFines key={latestSeason?.tournament_id || "none"} tournamentId={latestSeason?.tournament_id} /></React.Suspense>
        : <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Only the competition's organisers can manage cards and fines.</p>)}
      {activeTab === "certificates" && (canManageCompetition
        ? <React.Suspense fallback={<div className="grid place-items-center py-16"><CardsLoader className="h-7 w-7 animate-spin text-primary" /></div>}><div className="space-y-6">{latestSeason?.tournament_id && <OfficialAwardsEditor key={`awards-${latestSeason.tournament_id}`} tournamentId={latestSeason.tournament_id} />}<OrganizerCertificatesPanel key={latestSeason?.tournament_id || "none"} tournamentId={latestSeason?.tournament_id} /></div></React.Suspense>
        : <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Only the competition's organisers can issue certificates.</p>)}
      {activeTab === "referees" && (canManageCompetition
        ? <React.Suspense fallback={<div className="grid place-items-center py-16"><CardsLoader className="h-7 w-7 animate-spin text-primary" /></div>}><RefereeAdminPanel key={latestSeason?.tournament_id || "none"} tournamentId={latestSeason?.tournament_id} /></React.Suspense>
        : <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Only the competition's organisers can manage match officials.</p>)}
      {activeTab === "cards" && (canManageCompetition
        ? <React.Suspense fallback={<div className="grid place-items-center py-16"><CardsLoader className="h-7 w-7 animate-spin text-primary" /></div>}><CardStudioPanel key={latestSeason?.tournament_id || "none"} tournamentId={latestSeason?.tournament_id} embedded /></React.Suspense>
        : <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Only the competition's organisers can make and send share cards.</p>)}
      {activeTab === "fan-sponsors" && <OrganizerFanSponsorsPanel tournamentId={latestSeason?.tournament_id} />}
      {activeTab === "cast" && canManageCompetition && <CastSettingsPanel tournamentId={selectedTournament?.id || latestSeason?.tournament_id} onOpenSponsors={() => setActiveTab("campaigns")} />}
      {activeTab === "matchday" && <OrganizerMatchdayPanel tournamentId={latestSeason?.tournament_id} />}
      {activeTab === "totw" && <OrganizerTotwPanel tournamentId={latestSeason?.tournament_id} />}
      {activeTab === "match-data" && <MatchDataPanel tournamentId={latestSeason?.tournament_id} />}
      {activeTab === "fantasy" && <OrganizerFantasyPanel tournamentId={latestSeason?.tournament_id} tournamentName={selectedTournament?.name} />}
      {activeTab === "banter" && <OrganizerBanterPanel tournamentId={latestSeason?.tournament_id} tournamentName={selectedTournament?.name} />}
      {activeTab === "fan-league" && <OrganizerFanLeaguePanel tournamentId={latestSeason?.tournament_id} tournamentName={selectedTournament?.name || latestSeason?.name} />}
      {activeTab === "predictions" && <OrganizerPredictionsPanel tournamentId={latestSeason?.tournament_id} tournamentName={selectedTournament?.name} />}
      {activeTab === "polls" && <OrganizerPollsPanel tournamentId={latestSeason?.tournament_id} tournamentName={selectedTournament?.name} />}

      {/* TRANSFERS (moved here from the old tournament control room) */}
      {activeTab === "transfers" && (latestSeason?.tournament_id
        ? <TournamentTransferAdminPanel tournamentId={latestSeason.tournament_id} teams={allTeams} />
        : <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Choose a season with a tournament to manage transfers.</p>)}

      {/* REGISTRATIONS */}
      {activeTab === "registrations" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-heading text-xl">REGISTRATION STATUS DASHBOARD</h2>
          </div>
          {selectedTournament?.id && String(selectedTournament.sport || '').trim().toLowerCase() === 'athletics' && (
            <div className="grid gap-2 sm:grid-cols-3">
              {[[`/athletics/manage?id=${encodeURIComponent(selectedTournament.id)}`, 'Run the meet', 'Events, heats, results, relays'], [`/athletics/register?id=${encodeURIComponent(selectedTournament.id)}`, 'Athlete registration', 'Share this link with athletes'], [`/athletics/report?id=${encodeURIComponent(selectedTournament.id)}`, 'Start lists and results', 'Print or save as PDF']].map(([href, title, sub]) => (
                <a key={href} href={href} className="rounded-2xl border border-primary/40 bg-primary/10 p-4"><span className="block font-heading text-lg">{title}</span><span className="block text-xs text-muted-foreground">{sub}</span></a>
              ))}
            </div>
          )}
          {selectedTournament?.id && ['tennis','table tennis','badminton','squash','taekwondo','judo','boxing','karate','wrestling','chess','scrabble','ayo','snooker'].includes(String(selectedTournament.sport || '').trim().toLowerCase()) && (
            <a href={`/organizer/athlete-entries?tournament=${encodeURIComponent(selectedTournament.id)}`} className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-4">
              <span><span className="block text-[10px] font-black uppercase tracking-[.2em] text-primary">Individual sport</span><span className="block font-heading text-lg">Athlete entries</span><span className="block text-xs text-muted-foreground">Review singles and doubles entries, and copy the entry link for athletes.</span></span>
              <span className="text-sm font-bold text-primary">Open →</span>
            </a>
          )}
          <RegistrationStatusDashboard
            competitionId={competitionId}
            tournamentId={latestSeason?.tournament_id}
            seasons={seasons}
          />
        </div>
      )}

      {/* PLAYERS */}
      {activeTab === "players" && (
        <div className="space-y-6">
          <CompetitionLeaderboards
            tournamentIds={tournamentIds}
            competitionId={competitionId}
          />
          <div>
            <h2 className="font-heading text-xl mb-4">REGISTERED PLAYERS ({allPlayers.length})</h2>
            <CompetitionPlayersTab
              players={allPlayers}
              teams={allTeams}
              registrations={allRegistrations}
            />
          </div>
        </div>
      )}

      {activeTab === "media" && (
        <div className="rounded-2xl border border-border/50 bg-card p-6 sm:p-8">
          <Camera className="h-9 w-9 text-primary" />
          <h2 className="mt-4 font-heading text-2xl">COMPETITION MEDIA MANAGER</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Upload photos and videos, create galleries, review submissions, publish media products, and connect each asset to this competition.</p>
          <Link to={`/media-command?source_type=competition&source_id=${competitionId}&tab=gallery`} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-black text-primary-foreground no-underline">
            <Camera className="h-4 w-4" /> Open Media Manager
          </Link>
        </div>
      )}

      {/* PAYMENTS */}
      {activeTab === "payments" && (
        <div className="space-y-4">
          <h2 className="font-heading text-xl">PAYMENT DASHBOARD</h2>
          {seasons.map(season => season.tournament_id && (
            <div key={season.id} className="space-y-2">
              <div className="flex items-center gap-3">
                <p className="font-semibold">{season.name}</p>
                <Badge className={`${STATUS_COLORS[season.status] || ""} text-xs`}>{season.status}</Badge>
              </div>
              <PaymentStatusDashboard tournamentId={season.tournament_id} registrationFee={season.registration_fee} />
            </div>
          ))}
          {!seasons.some(s => s.tournament_id) && (
            <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
              <DollarSign className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-medium">No payment data yet</p>
            </div>
          )}
        </div>
      )}

      {/* HALL OF FAME */}
      {activeTab === "hof" && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-heading text-xl">HALL OF FAME</h2>
            <Link to={`/hall-of-fame?competition=${competitionId}`}>
              <Button variant="outline" size="sm" className="gap-2 border-border">
                <Trophy className="w-4 h-4" /> Full View
              </Button>
            </Link>
          </div>
          <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
            {HOF_GROUPS.map(([key,label]) => {
              const count = hallOfFame.filter(h => hofGroup(h) === key).length;
              return <button key={key} onClick={() => setHofFilter(key)} className={`whitespace-nowrap rounded-xl border px-4 py-2.5 text-xs font-bold ${hofFilter === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground"}`}>{label}{count ? ` (${count})` : ""}</button>;
            })}
          </div>
          {hallOfFame.length === 0 ? (
            <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
              <Trophy className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-medium">No Hall of Fame records yet</p>
              <p className="text-sm text-muted-foreground mt-1">Records are added when seasons are archived</p>
            </div>
          ) : (
            <div className="space-y-2">
              {hallOfFame.filter(h => hofGroup(h) === hofFilter).slice(0, 30).map((h, i) => {
                const emoji = { season_champion: "🏆", runner_up: "🥈", top_scorer: "⚽", best_goalkeeper: "🧤", mvp: "⭐", fair_play: "🤝", young_player: "🌟", coach: "📋" }[h.record_type] || "🏅";
                return (
                  <div key={h.id || i} className="flex items-center gap-4 p-4 bg-card border border-border/50 rounded-xl">
                    <span className="text-2xl">{emoji}</span>
                    <div className="flex-1">
                      <p className="font-semibold">{h.club_name || h.player_name || "—"}</p>
                      <p className="text-xs text-muted-foreground">{h.season_name || `Season ${h.season_year}`} · {h.record_type?.replace(/_/g, " ")}</p>
                    </div>
                    {h.value && <span className="font-heading text-xl text-primary">{h.value}</span>}
                  </div>
                );
              })}
              {!hallOfFame.some(h => hofGroup(h) === hofFilter) && <div className="rounded-xl border border-border/50 bg-card p-8 text-center text-sm text-muted-foreground">No records have been added to this category yet.</div>}
            </div>
          )}
        </div>
      )}

      {/* HISTORY */}
      {activeTab === "history" && <HistoryTab competition={competition} />}

      {/* STAFF / ROLES */}
      {activeTab === "staff" && (
        <CompetitionStaffPanel competition={competition} user={user} accessRows={allAccessRows} permission={competitionPermission} />
      )}

      {activeTab === "campaigns" && canManageCompetition && <div className="space-y-6">{selectedTournament?.id && <SettingsSponsors tournamentId={selectedTournament.id} tournament={selectedTournament} teams={allTeams.filter(t=>t.tournament_id===selectedTournament.id)} players={allPlayers.filter(p=>p.tournament_id===selectedTournament.id)}/>}<CommercialCampaignManager tournament={selectedTournament || {competition_id:competitionId,season_id:latestSeason?.id}}/></div>}
      {/* SITE SETTINGS */}
      {activeTab === "site-settings" && canManageCompetition && (
        <div>
          <h2 className="font-heading text-2xl mb-4">Settings</h2>
          {latestSeason?.tournament_id&&<div className="mb-6 flex flex-wrap gap-2">{[['Competition details','competition'],['Entry & fees','entry'],['Public page','public'],['Documents','reports']].map(([label,hash])=><Button key={hash} asChild variant="outline"><Link to={`/settings?tournament=${encodeURIComponent(latestSeason.tournament_id)}#${hash}`}>{label}</Link></Button>)}</div>}
          <section className="mb-6"><h3 className="mb-3 font-heading text-xl">Staff and permissions</h3><CompetitionStaffPanel competition={competition} user={user} accessRows={allAccessRows} permission={competitionPermission}/></section>
          <CompetitionSiteSettings
            competition={competition}
            onSaved={() => queryClient.invalidateQueries({ queryKey: ["competition", competitionId] })}
          />
          <details className="mt-6 rounded-xl border border-border p-4"><summary className="cursor-pointer text-sm">Advanced settings</summary><Button variant="destructive" className="mt-4" onClick={()=>setShowDeleteConfirm(true)}>Delete competition</Button></details>
        </div>
      )}

      {showAddTeam&&selectedTournament&&<RegisterTeamDialog key={latestSeason?.id} open={showAddTeam} onClose={()=>{setShowAddTeam(false);queryClient.invalidateQueries({queryKey:['comp-dash-teams']});queryClient.invalidateQueries({queryKey:['comp-dash-registrations']});}} tournament={selectedTournament} organizerMode/>}
      {/* Delete modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl p-6 max-w-sm w-full">
            <p className="font-semibold mb-4">Delete competition?</p>
            <p className="text-sm text-muted-foreground mb-6">This cannot be undone. All seasons and data will be permanently deleted.</p>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1 border-border" onClick={() => setShowDeleteConfirm(false)}>Cancel</Button>
              <Button variant="destructive" className="flex-1" onClick={() => { deleteMutation.mutate(); setShowDeleteConfirm(false); }} disabled={deleteMutation.isPending}>
                {deleteMutation.isPending ? "Deleting..." : "Delete"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {showCreateSeason&&<CreateSeasonModal
        open={showCreateSeason}
        onClose={(newTournamentId) => {
          setShowCreateSeason(false);
          queryClient.invalidateQueries({ queryKey: ["seasons", competitionId] });
          if (newTournamentId && typeof newTournamentId === "string") {
            navigate(`/settings?tournament=${encodeURIComponent(newTournamentId)}#competition`);
          }
        }}
        competition={competition}
        lastSeason={latestSeason}
      />}

      {showGenerator && latestSeason?.tournament_id && (
        <FixtureGeneratorDialog
          open={showGenerator}
          onClose={() => setShowGenerator(false)}
          onDone={() => queryClient.invalidateQueries({ queryKey: ["comp-dash-matches", tournamentIds.join(",")] })}
          tournamentId={latestSeason.tournament_id}
          tournamentType={selectedTournament?.tournament_type || latestSeason?.tournament_type}
        />
      )}

      {showBulkCreate&&<BulkMatchCreateModal
        open={showBulkCreate}
        onClose={() => {
          setShowBulkCreate(false);
          queryClient.invalidateQueries({ queryKey: ["comp-dash-matches", tournamentIds.join(",")] });
        }}
        competitionId={competitionId}
        seasonId={latestSeason?.id}
        tournamentId={latestSeason?.tournament_id}
        teams={allTeams.filter(t => !latestSeason?.tournament_id || t.tournament_id === latestSeason.tournament_id || t.season_id === latestSeason?.id)}
        existingMatches={allMatches}
      />}
      </React.Suspense>
    </div>
  );
}

const REGISTRATION_STATUSES = ["Pending", "Registered", "Confirmed", "Approved", "Rejected"];

function ClubCard({ team, registration, onUpdated, competitionId, players=[], initiallyOpen=false, onClosed }) {
  const [open, setOpen] = useState(initiallyOpen);
  useEffect(()=>{if(initiallyOpen)setOpen(true);},[initiallyOpen]);
  const squad = teamSquad(players, team, registration);
  const actualTeam = registration?.id===team.id&&!registration?.team_id ? null : team;
  const changeOpen=value=>{if(saving)return;setOpen(value);if(!value)onClosed?.();};
  const rawStatus = registration?.registration_status || registration?.status || team.registration_status || "Pending";
  const displayStatus = REGISTRATION_STATUSES.find(status=>status.toLowerCase()===String(rawStatus).toLowerCase()) || rawStatus;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: team.name, captain_name: team.captain_name || "", registration_status: displayStatus });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      let approvedTeamId = registration?.team_id || ((team?.id && team.id !== registration?.id) ? team.id : null);
      // A club invite creates only a pending TeamRegistration. The competition team is
      // materialized when the organizer approves the request, so permanent clubs are never duplicated.
      if (registration?.id && form.registration_status === "Approved" && !approvedTeamId) {
        if (!registration.tournament_id) throw new Error('Assign this registration to a tournament before approval.');
        const createdTeam = await skor.entities.Team.create({
          tournament_id: registration.tournament_id,
          competition_id: registration.competition_id || competitionId,
          season_id: registration.season_id || "",
          club_id: registration.club_id || "",
          name: form.name,
          captain_name: form.captain_name,
          manager_user_id: registration.manager_user_id || "",
          manager_email: registration.manager_email || "",
          registration_status: "Approved",
          registration_kind: "competition_invite",
          is_permanent: false,
        });
        approvedTeamId = createdTeam?.id;
        if (approvedTeamId) {
          await skor.entities.Standing.create({
            tournament_id: registration.tournament_id,
            team_id: approvedTeamId,
            team_name: form.name,
            club_id: registration.club_id || "",
            competition_id: registration.competition_id || competitionId,
            season_id: registration.season_id || "",
          });
        }
      }
      if (registration?.id) {
        await skor.entities.TeamRegistration.update(registration.id, {
          ...(approvedTeamId ? { team_id: approvedTeamId } : {}),
          display_name: form.name,
          team_name: form.name,
          captain_name: form.captain_name,
          status: form.registration_status,
          registration_status: form.registration_status,
          updated_date: new Date().toISOString(),
        });
      }
      if (approvedTeamId) {
        await skor.entities.Team.update(approvedTeamId, { name: form.name, captain_name: form.captain_name, registration_status: form.registration_status });
      }
      onUpdated?.();
      setEditing(false);
      toast.success("Club registration updated");
    } catch (err) {
      console.error("ClubCard save error:", err);
      toast.error(err.message || "Update failed");
    }
    setSaving(false);
  };

  const statusColor = { Approved: "text-green-400", Confirmed: "text-primary", Registered: "text-blue-400", Pending: "text-yellow-400", Rejected: "text-red-400" }[displayStatus] || "text-muted-foreground";

  return (
    <article className="min-w-0 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2"><h3 className="break-words font-semibold">{team.name}</h3><span className={`shrink-0 text-xs ${statusColor}`}>{displayStatus}</span></div>
      <p className="mt-2 text-sm text-muted-foreground">{squad.length} registered players</p>
      <Button variant="outline" className="mt-4 w-full" onClick={()=>changeOpen(true)}>Open team</Button>
      {(team.tournament_id || registration?.tournament_id) && <div className="mt-3 flex flex-wrap gap-2"><OrganizerTeamActions team={team} tournamentId={team.tournament_id || registration.tournament_id} /></div>}
      <Dialog open={open} onOpenChange={changeOpen}><DialogContent aria-describedby={undefined} className="max-w-2xl"><DialogTitle>{team.name}</DialogTitle>
      {editing ? (
        <div className="space-y-3">
          <input aria-label="Team name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className="w-full bg-secondary border border-border rounded-lg px-3 py-2 text-sm" placeholder="Club name" />
          <input aria-label="Captain name" value={form.captain_name} onChange={e => setForm(f => ({ ...f, captain_name: e.target.value }))} className="w-full bg-secondary border border-border rounded-lg px-3 py-2 text-sm" placeholder="Captain name" />
          <select aria-label="Registration status" value={form.registration_status} onChange={e => setForm(f => ({ ...f, registration_status: e.target.value }))} className="w-full bg-secondary border border-border rounded-lg px-3 py-2 text-sm">
            {REGISTRATION_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <div className="flex gap-2">
            <Button size="sm" onClick={save} disabled={saving} className="flex-1 bg-primary text-primary-foreground">{saving ? "..." : "Save"}</Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={saving} className="border-border">Cancel</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center overflow-hidden shrink-0">
              {team.logo_url ? <img src={team.logo_url} alt={team.name} className="w-full h-full object-cover" /> : <Shield className="w-5 h-5 text-muted-foreground" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm truncate">{team.name}</p>
              {team.captain_name && <p className="text-xs text-muted-foreground">Captain: {team.captain_name}</p>}
            </div>
            <button type="button" aria-label="Edit registration" className="min-h-11 min-w-11 text-muted-foreground hover:text-foreground" onClick={() => setEditing(true)}>
              <Edit3 className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${statusColor}`}>Registration: {displayStatus}</span>
            <span className="text-xs text-muted-foreground">₦{Number(team.amount_paid || 0).toLocaleString()} paid</span>
          </div>
          {isPendingRegistration({status:displayStatus})&&<Button className="mt-4 w-full" onClick={()=>setEditing(true)}>Review registration</Button>}
          <div className="mt-3 flex flex-wrap gap-2">{actualTeam ? <><TeamPlayerInvite team={actualTeam}/><TeamListUpload team={actualTeam}/><TeamPlayerListDownload team={actualTeam} players={squad}/></> : <p className="text-sm text-muted-foreground">Approve this registration to create its season squad and player invitation link.</p>}</div>
        </>
      )}
      <section className="mt-4 border-t border-border pt-4"><h3 className="mb-3 font-heading text-xl">Season squad ({squad.length})</h3>{!squad.length&&<p className="text-sm text-muted-foreground">No players recorded for this team yet.</p>}<ul className="space-y-2">{squad.map(player=><SquadPlayerRow key={player.id} player={player}/>)}</ul>{actualTeam&&<p className="mt-4 text-xs text-muted-foreground">Use Upload team list to add players, or share the player registration link.</p>}</section>
      </DialogContent></Dialog>
    </article>
  );
}

function SquadPlayerRow({ player }) {
  const queryClient=useQueryClient();
  const [editing,setEditing]=useState(false);
  const [name,setName]=useState(player.display_name||player.name||'');
  const [position,setPosition]=useState(player.position||'');
  const [saving,setSaving]=useState(false);
  async function save(){
    if(!name.trim())return;
    setSaving(true);
    try {
      await skor.entities.TournamentPlayer.update(player.id,{display_name:name.trim(),position:position.trim()||null});
      await queryClient.invalidateQueries({predicate:q=>/player/i.test(String(q.queryKey[0]))});
      setEditing(false);toast.success('Squad entry updated');
    }catch(error){toast.error(error.message||'Could not update this player');}
    finally{setSaving(false);}
  }
  return <li className="rounded-lg bg-secondary/40 p-3 text-sm">{editing ? <div className="space-y-3"><label className="block text-xs">Player name<input value={name} onChange={e=>setName(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3"/></label><label className="block text-xs">Position<input value={position} onChange={e=>setPosition(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3"/></label><div className="flex gap-2"><Button size="sm" disabled={saving||!name.trim()} onClick={save}>{saving?'Saving...':'Save player'}</Button><Button size="sm" variant="outline" disabled={saving} onClick={()=>setEditing(false)}>Cancel</Button></div></div> : <div className="flex items-center gap-3"><span className="w-8 shrink-0 text-primary">{player.jersey_number??'-'}</span><div className="min-w-0 flex-1"><p className="break-words font-medium">{player.display_name||player.name}</p><p className="text-xs text-muted-foreground">{player.position||'Position pending'}</p></div><button type="button" aria-label={`Edit ${player.display_name||player.name}`} onClick={()=>{setName(player.display_name||player.name||'');setPosition(player.position||'');setEditing(true);}} className="min-h-11 min-w-11 text-muted-foreground"><Edit3 className="mx-auto h-4 w-4"/></button></div>}</li>;
}
