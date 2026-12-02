import {WaugOrganizerCards} from "@/components/waug/WaugOrganizerWorkspace";
import CertificateNudge from "@/components/certificates/CertificateNudge";
import { getMyCompetitionEntries } from "@/lib/playerContacts";
import AthleteGamesHistory from '@/components/player/AthleteGamesHistory';
import React, { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Link, Navigate } from "react-router-dom";
import OfficialBanner from "@/components/referees/OfficialBanner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Trophy, Search, Users, Paintbrush, Shield, MapPin, BarChart2, Pencil, CreditCard, TrendingUp, Building2, ExternalLink, Settings, ShieldCheck, Radio, CalendarDays, Newspaper, ChevronRight, Activity, Target, Share2, Zap, Award, Frame } from "lucide-react";
import CreateEventModal from "@/components/dashboard/CreateEventModal";
import TournamentReportModal from "@/components/dashboard/TournamentReportModal";
import { SPORT_ICONS, STATUS_COLORS } from "@/lib/constants";
import PlayerHero from "@/components/player/PlayerHero";
import PlayerStats from "@/components/player/PlayerStats";
import PlayerSkills from "@/components/player/PlayerSkills";
import { isSuperAdmin } from "@/lib/permissionEngine";
import PlayerCareerTimeline from "@/components/player/PlayerCareerTimeline";
import PlayerTrophies from "@/components/player/PlayerTrophies";
import PlayerMediaGallery from "@/components/player/PlayerMediaGallery";
import PlayerSocials from "@/components/player/PlayerSocials";
import PlayerScoutNotes from "@/components/player/PlayerScoutNotes";
import PlayerAvailability from "@/components/player/PlayerAvailability";
import PlayerCard from "@/components/player/PlayerCard";
import PlayerEditModal from "@/components/player/PlayerEditModal";
import PlayerQRCode from "@/components/player/PlayerQRCode";
import { clubPlatformService } from "@/lib/clubPlatformService";

export default function Dashboard() {
  const { user } = useAuth();
  const [showCreateEvent, setShowCreateEvent] = useState(false);
  const [reportTournament, setReportTournament] = useState(null);

  // Check if user is primarily a player (has player registrations but no tournaments)
  const { data: playerRecords = [], isLoading: loadingPlayer } = useQuery({
    queryKey: ["player-check", user?.email],
    queryFn: () => getMyCompetitionEntries(5),
    enabled: !!user?.email,
  });

  const { data: myTournaments = [], isLoading: loadingTournaments } = useQuery({
    queryKey: ["my-tournaments", user?.id],
    queryFn: () => user?.id
      ? skor.entities.Tournament.filter({ created_by: user.id }, "-created_date", 100).catch(() => [])
      : [],
    enabled: !!user?.id,
  });

  const { data: myCompetitions = [] } = useQuery({
    queryKey: ["my-competitions", user?.id],
    queryFn: () => user?.id
      ? skor.entities.Competition.filter({ created_by: user.id }, "-created_date", 100).then(rows => rows.filter(row => !row.superseded_by_competition_id)).catch(() => [])
      : [],
    enabled: !!user?.id,
  });
  const { data: mySingleMatches = [] } = useQuery({
    queryKey: ['my-single-matches', user?.id],
    // A single match belongs to its creator, its organiser account, or its organiser email.
    queryFn: async () => {
      const lists = await Promise.all([
        skor.entities.SingleMatchEvent.filter({ organizer_id: user.id }, '-kickoff_datetime', 100).catch(() => []),
        skor.entities.SingleMatchEvent.filter({ created_by: user.id }, '-kickoff_datetime', 100).catch(() => []),
        user.email ? skor.entities.SingleMatchEvent.filter({ organizer_email: user.email }, '-kickoff_datetime', 100).catch(() => []) : [],
      ]);
      const byId = new Map(); lists.flat().forEach((m) => byId.set(m.id, m));
      return [...byId.values()].sort((a, b) => String(b.kickoff_datetime || '').localeCompare(String(a.kickoff_datetime || '')));
    },
    enabled: !!user?.id,
  });

  const { data: mySeasons = [] } = useQuery({
    queryKey: ["my-seasons", user?.id],
    queryFn: () => user?.id
      ? skor.entities.Season.filter({ created_by: user.id }, "-created_at", 100).catch(() => [])
      : [],
    enabled: !!user?.id,
  });

  const seasonByTournament = new Map(mySeasons.filter(s => s.tournament_id).map(s => [String(s.tournament_id), s]));
  const legacyTournaments = myTournaments.filter(t => !seasonByTournament.has(String(t.id)));

  const { data: allTeams = [] } = useQuery({
    queryKey: ["my-teams"],
    queryFn: async () => {
      const tIds = myTournaments.map(t => t.id);
      if (tIds.length === 0) return [];
      const teams = await skor.entities.Team.list("-created_date", 200);
      return teams.filter(t => tIds.includes(t.tournament_id));
    },
    enabled: myTournaments.length > 0,
  });

  const { data: allMatches = [] } = useQuery({
    queryKey: ["my-matches"],
    queryFn: async () => {
      const tIds = myTournaments.map(t => t.id);
      if (tIds.length === 0) return [];
      const matches = await skor.entities.Match.filter({ status: "Completed" }, "-created_date", 200);
      return matches.filter(m => tIds.includes(m.tournament_id));
    },
    enabled: myTournaments.length > 0,
  });

  // Check if user is a team manager
  const { data: managedTeams = [] } = useQuery({
    queryKey: ["managed-teams", user?.id],
    queryFn: () => skor.entities.Team.filter({ manager_user_id: user?.id }),
    enabled: !!user?.id,
  });
  const { data: workspaceHome = {}, isLoading: loadingWorkspaces } = useQuery({
    queryKey: ["workspace-home-v727", user?.id],
    queryFn: () => clubPlatformService.workspaceHome(),
    enabled: !!user?.id,
  });

  const stats = {
    tournaments: myTournaments.length + myCompetitions.length,
    teams: allTeams.length,
    matches: allMatches.length,
    players: 0,
  };

  const isAdmin = isSuperAdmin(user);

  // Only show player profile if user is not just an organizer/manager/referee
  const isPlayableRole = user?.role !== "organizer" && user?.role !== "manager" && user?.role !== "referee";

  // Multi-role detection
  const hasOrganizerActivity = myTournaments.length > 0 || myCompetitions.length > 0 || mySingleMatches.length > 0;
  const hasTeamManagerActivity = managedTeams.length > 0;

  // Dashboard mode: player | organizer | team-manager
  const [dashboardMode, setDashboardMode] = useState("player");
  const [modeInitialised, setModeInitialised] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showPlayerCard, setShowPlayerCard] = useState(false);

  useEffect(() => {
    if (modeInitialised) return;
    if (loadingTournaments) return;
    if (hasOrganizerActivity) {
      setDashboardMode("organizer");
    } else if (hasTeamManagerActivity) {
      setDashboardMode("team-manager");
    }
    setModeInitialised(true);
  }, [hasOrganizerActivity, hasTeamManagerActivity, loadingTournaments, modeInitialised]);

  const showPlayerDashboard = !loadingPlayer && !loadingTournaments &&
    (dashboardMode === "player" && (isPlayableRole || !hasOrganizerActivity));

  // Player profile data (for inline player view)
   const { data: myProfiles = [], refetch: refetchProfile } = useQuery({
     queryKey: ["dashboard-player-profile", user?.email],
     queryFn: () => skor.entities.PlayerProfile.filter({ created_by: user?.id }),
     enabled: !!user && showPlayerDashboard && isPlayableRole,
   });
   const myProfile = myProfiles[0] || null;

  const { data: playerEntityData = [] } = useQuery({
    queryKey: ["dashboard-player-entity", myProfile?.full_name],
    queryFn: () => skor.entities.Player.filter({ display_name: myProfile?.full_name }),
    enabled: !!myProfile?.full_name && showPlayerDashboard,
  });
  const playerStats = playerEntityData[0];

  const { data: tournamentPlayers = [] } = useQuery({
    queryKey: ["dashboard-tp", myProfile?.id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ profile_id: myProfile?.id }),
    enabled: !!myProfile?.id && showPlayerDashboard,
  });
  const latestTournamentPlayer = tournamentPlayers[0];

  const clubOnlyAccount = !loadingWorkspaces && (workspaceHome.clubs?.length || 0) > 0 && !workspaceHome.player && !workspaceHome.organizer && !workspaceHome.admin && !workspaceHome.newsroom;
  if (clubOnlyAccount) {
    const preferred = workspaceHome.preferred?.workspace_type === "club" ? workspaceHome.preferred.workspace_id : workspaceHome.clubs[0]?.id;
    return <Navigate to={`/club-manager-dashboard${preferred ? `?club=${encodeURIComponent(preferred)}` : ""}`} replace />;
  }

  // Keep role-specific rendering below all hooks so hook order never changes between renders.
  if (user?.role === "referee") {
    return <Navigate to="/referee-dashboard" replace />;
  }

  // Someone who is both organiser and club manager lands on the dashboard they used last.
  if (!loadingWorkspaces && workspaceHome.preferred?.workspace_type === 'club' && (workspaceHome.clubs || []).some(c => c.id === workspaceHome.preferred.workspace_id) && !new URLSearchParams(window.location.search).has('classic')) {
    return <Navigate to={`/club-manager-dashboard?club=${encodeURIComponent(workspaceHome.preferred.workspace_id)}`} replace />;
  }
  if ((dashboardMode === 'organizer' || user?.role === 'organizer') && !new URLSearchParams(window.location.search).has('classic')) {
    return <Navigate to="/organizer-hub" replace/>;
  }

  const handleCreateProfile = async () => {
    await skor.entities.PlayerProfile.create({
      user_id: user.id,
      full_name: user.full_name || "My Name",
      is_public: true,
    });
    refetchProfile();
  };

  const quickActions = [
    { label: "Create Event", icon: Plus, to: null, onClick: () => setShowCreateEvent(true), primary: true },
    { label: "Single Match", icon: Zap, to: "/match/create" },
    { label: "Discover", icon: Search, to: "/discover" },
    { label: "Scout Players", icon: Users, to: "/scout" },
    { label: "Graphics Studio", icon: Paintbrush, to: "/graphics" },
    { label: "My Cards", icon: Share2, to: "/my-cards" },
    { label: "My Certificates", icon: Award, to: "/certificates" },
    { label: "Earnings", icon: TrendingUp, to: "/earnings" },
    { label: "Campaign Links", icon: Share2, to: "/organizer/referrals" },
    { label: "Club Manager", icon: Building2, to: "/club-manager-dashboard" },
    ...(isAdmin ? [{ label: "Admin", icon: Shield, to: "/admin" }, { label: "Print orders", icon: Frame, to: "/admin/print-orders" }] : []),
  ];

  // Player / default dashboard (everyone sees this unless they switch to organizer mode)
   if (showPlayerDashboard) {

    return (
      <div className="min-h-screen bg-[#0A0A0A] text-white pb-20">
        <div className="max-w-7xl mx-auto px-4 pt-6 space-y-3"><CertificateNudge /><OfficialBanner /><WaugOrganizerCards/></div>
        {/* Dashboard Mode Switcher */}
        <div className="flex justify-end px-4 pt-4 gap-2">
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => setDashboardMode("player")}
              className={`text-xs px-3 py-1.5 rounded-lg transition-all ${
                dashboardMode === "player"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
              }`}
            >
              👤 Player
            </button>
            <button
              onClick={() => setDashboardMode("organizer")}
              className={`text-xs px-3 py-1.5 rounded-lg transition-all ${
                dashboardMode === "organizer"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
              }`}
            >
              🏆 Organizer
            </button>
            {hasTeamManagerActivity && (
              <button
                onClick={() => setDashboardMode("team-manager")}
                className={`text-xs px-3 py-1.5 rounded-lg transition-all ${
                  dashboardMode === "team-manager"
                    ? "bg-primary text-primary-foreground"
                    : "border border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
                }`}
              >
                👥 Team Manager
              </button>
            )}
            <Link to="/club-manager-dashboard">
              <button className="text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:border-primary/40 hover:text-primary transition-all">
                🏟️ Club Manager
              </button>
            </Link>
          </div>
        </div>

        {/* Owner FAB buttons */}
        {myProfile && (
          <div className="fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-50 flex flex-col gap-3">
            <Button onClick={() => setShowPlayerCard(true)} title="Player Card" className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-full w-12 h-12 p-0 shadow-lg shadow-primary/20">
              <CreditCard className="w-5 h-5" />
            </Button>
            <Button onClick={() => setShowEditProfile(true)} title="Edit Profile" className="bg-white/10 text-white hover:bg-white/20 rounded-full w-12 h-12 p-0 backdrop-blur border border-white/20">
              <Pencil className="w-5 h-5" />
            </Button>
          </div>
        )}

        {!isPlayableRole ? (
           <div className="flex flex-col items-center justify-center gap-6 px-4 py-20">
             <div className="text-center">
               <h1 className="font-heading text-4xl text-white mb-2">Welcome, {user?.role === "organizer" ? "Organizer" : user?.role === "manager" ? "Manager" : "Referee"}!</h1>
               <p className="text-[#BFFE00] font-heading text-xl mb-4">Player profiles are for players only</p>
               <p className="text-white/50 text-sm max-w-sm">You can manage tournaments, teams, and players from the organizer dashboard.</p>
             </div>
             <Button onClick={() => setDashboardMode("organizer")} className="bg-[#BFFE00] text-black font-heading text-lg px-10 py-6 hover:bg-[#BFFE00]/90">
               GO TO ORGANIZER DASHBOARD
             </Button>
           </div>
         ) : !myProfile && isPlayableRole ? (
           <div className="flex flex-col items-center justify-center gap-6 px-4 py-20">
             <div className="text-center">
               <h1 className="font-heading text-5xl text-white mb-2">YOUR IDENTITY</h1>
               <p className="text-[#BFFE00] font-heading text-2xl mb-4">IS WAITING</p>
               <p className="text-white/50 text-sm max-w-sm">Create your digital football identity. Stand out to scouts, clubs, and coaches across Africa.</p>
             </div>
             <Button onClick={handleCreateProfile} className="bg-[#BFFE00] text-black font-heading text-lg px-10 py-6 hover:bg-[#BFFE00]/90">
               CREATE MY PROFILE
             </Button>
           </div>
         ) : (
          <>
            <PlayerHero profile={myProfile} playerStats={playerStats} isOwner={true} onEdit={() => setShowEditProfile(true)} onShowCard={() => setShowPlayerCard(true)} onProfileUpdate={refetchProfile} />
            <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-10 mt-10">
              <PlayerStats profile={myProfile} playerStats={playerStats} /><AthleteGamesHistory sportPersonId={myProfile?.sport_person_id}/>
              <PlayerAvailability profile={myProfile} isOwner={true} onUpdate={refetchProfile} />
              <PlayerSkills profile={myProfile} isOwner={true} onUpdate={refetchProfile} />
              <PlayerCareerTimeline profileId={myProfile.id} isOwner={true} />
              <PlayerTrophies profileId={myProfile.id} isOwner={true} />
              <PlayerMediaGallery profileId={myProfile.id} isOwner={true} />
              <PlayerSocials profile={myProfile} isOwner={true} onUpdate={refetchProfile} />
              <PlayerScoutNotes profileId={myProfile.id} user={user} />
              {latestTournamentPlayer && (
                <PlayerQRCode profile={myProfile} tournamentPlayer={latestTournamentPlayer} />
              )}
            </div>
          </>
        )}

        {showEditProfile && myProfile && (
          <PlayerEditModal profile={myProfile} onClose={() => setShowEditProfile(false)} onSave={refetchProfile} />
        )}
        {showPlayerCard && myProfile && (
          <PlayerCard profile={myProfile} playerStats={playerStats} onClose={() => setShowPlayerCard(false)} />
        )}
        <CreateEventModal open={showCreateEvent} onClose={() => setShowCreateEvent(false)} user={user} />
        </div>
        );
        }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_10%_0%,rgba(191,254,0,.09),transparent_27%),radial-gradient(circle_at_90%_15%,rgba(59,130,246,.07),transparent_24%)]">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <div className="mb-7 space-y-3"><CertificateNudge /><WaugOrganizerCards/></div>
    {/* Welcome & Dashboard Mode Switcher */}
    <div className="mb-7 overflow-hidden rounded-3xl border border-primary/20 bg-[#0b0f0c] p-6 sm:p-8 relative">
     <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border-[30px] border-primary/5" />
     <div className="relative flex items-start justify-between gap-5 flex-wrap">
     <div>
       <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[10px] font-black uppercase tracking-[.2em] text-primary"><Radio className="h-3 w-3"/> Organiser arena</div>
       <h1 className="font-heading text-4xl sm:text-6xl leading-[.95]">
         Run the game, <span className="text-primary">{user?.full_name?.split(" ")[0] || "Champ"}</span>
       </h1>
       <p className="text-muted-foreground mt-3 max-w-xl text-sm sm:text-base">Fixtures, teams, officials, media and matchday tools in one control room.</p>
     </div>
     <div className="flex gap-2">
       <button
         onClick={() => setDashboardMode("player")}
         className={`text-xs px-3 py-1.5 rounded-lg transition-all ${
           dashboardMode === "player"
             ? "bg-primary text-primary-foreground"
             : "border border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
         }`}
       >
         👤 Player
       </button>
       {hasOrganizerActivity && (
         <button
           onClick={() => setDashboardMode("organizer")}
           className={`text-xs px-3 py-1.5 rounded-lg transition-all ${
             dashboardMode === "organizer"
               ? "bg-primary text-primary-foreground"
               : "border border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
           }`}
         >
           🏆 Organizer
         </button>
       )}
       {hasTeamManagerActivity && (
         <button
           onClick={() => setDashboardMode("team-manager")}
           className={`text-xs px-3 py-1.5 rounded-lg transition-all ${
             dashboardMode === "team-manager"
               ? "bg-primary text-primary-foreground"
               : "border border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
           }`}
         >
           👥 Team Manager
         </button>
       )}
     </div>
     </div>
    </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Competitions",stats.tournaments,Trophy,"text-primary"],
          ["Teams",stats.teams,Users,"text-blue-400"],
          ["Matches played",stats.matches,Activity,"text-orange-400"],
          ["Players",stats.players,Target,"text-purple-400"],
        ].map(([label,value,Icon,color])=><div key={label} className="group rounded-2xl border border-border/60 bg-card/70 p-4 sm:p-5 transition hover:-translate-y-0.5 hover:border-primary/35"><div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.16em] text-muted-foreground">{label}</span><Icon className={`h-4 w-4 ${color}`}/></div><div className={`mt-4 font-heading text-4xl ${color}`}>{value}</div><div className="mt-3 h-1 overflow-hidden rounded-full bg-secondary"><div className="h-full w-2/3 rounded-full bg-current opacity-30"/></div></div>)}
      </div>

      {/* Organizer Control Centre */}
      {dashboardMode === "organizer" && (mySeasons.length > 0 || legacyTournaments.length > 0) && (
        <div className="mt-8 mb-10">
          <div className="flex items-end justify-between gap-3 mb-4 flex-wrap">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary">Organizer Control Centre</p>
              <h2 className="font-heading text-2xl mt-1">COMPETITION CONTROL</h2>
              <p className="text-sm text-muted-foreground mt-1">Open the current tournament workspace or the public competition page. Seasons are kept silently for edition history; tournament operations live in the Organizer Control Room.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {mySeasons.map((season) => {
              const comp = myCompetitions.find(c => String(c.id) === String(season.competition_id));
              return <div key={`season-control-${season.id}`} className="rounded-2xl border border-border/60 bg-card p-5">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <p className="text-xs text-primary font-bold uppercase tracking-wider">{comp?.sport || "Competition"}</p>
                    <h3 className="font-heading text-xl mt-1">{season.name || `${comp?.name || "Competition"} — ${season.year || "Season"}`}</h3>
                    <p className="text-xs text-muted-foreground mt-1">Tournament workspace</p>
                  </div>
                  <Badge className={`${STATUS_COLORS[season.status] || ""} text-xs`}>{season.status}</Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Link to={season.tournament_id ? `/organizer/tournament?id=${encodeURIComponent(season.tournament_id)}` : `/season?id=${encodeURIComponent(season.id)}`}>
                    <Button className="w-full justify-start gap-2 bg-primary text-primary-foreground"><ShieldCheck className="w-4 h-4" /> Manage Tournament</Button>
                  </Link>
                  <Link to={comp ? `/competition/${encodeURIComponent(comp.slug || comp.id)}?season=${encodeURIComponent(season.id)}` : `/tournament?id=${encodeURIComponent(season.tournament_id || "")}`}>
                    <Button variant="outline" className="w-full justify-start gap-2 border-border hover:border-primary/40"><Trophy className="w-4 h-4 text-primary" /> Public Competition Page</Button>
                  </Link>
                </div>
              </div>
            })}
            {legacyTournaments.map((t) => (
              <div key={`legacy-control-${t.id}`} className="rounded-2xl border border-border/60 bg-card p-5 opacity-90">
                <div className="flex items-start justify-between gap-3 mb-4"><div><p className="text-xs text-muted-foreground font-bold uppercase tracking-wider">Legacy competition</p><h3 className="font-heading text-xl mt-1">{t.name}</h3></div><Badge className={`${STATUS_COLORS[t.status] || ""} text-xs`}>{t.status}</Badge></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><Link to={`/organizer/tournament?id=${t.id}`}><Button className="w-full justify-start gap-2"><ShieldCheck className="w-4 h-4" /> Manage legacy tournament</Button></Link><Link to={`/tournament?id=${t.id}`}><Button variant="outline" className="w-full justify-start gap-2"><Trophy className="w-4 h-4 text-primary" /> Public page</Button></Link></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="mt-8 mb-10">
        <div className="mb-4 flex items-end justify-between"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-primary">Fast lane</p><h2 className="font-heading text-2xl">MATCHDAY SHORTCUTS</h2></div><Link to="/profile" className="text-xs text-muted-foreground hover:text-primary">My profile →</Link></div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
          {quickActions.map(a => { const Icon=a.icon; const body=<div className={`h-full min-h-28 rounded-2xl border p-4 transition-all ${a.primary?'border-primary bg-primary text-black':'border-border/60 bg-card/70 hover:border-primary/40 hover:bg-primary/5'}`}><Icon className="h-5 w-5"/><p className="mt-5 text-sm font-black leading-tight">{a.label}</p><ChevronRight className="mt-2 h-3.5 w-3.5 opacity-50"/></div>; return a.to?<Link key={a.label} to={a.to}>{body}</Link>:<button key={a.label} onClick={a.onClick} className="text-left">{body}</button> })}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Link to="/graphics" className="rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/10 to-transparent p-4 flex items-center gap-3"><Paintbrush className="h-5 w-5 text-primary"/><div><p className="text-sm font-black">Create match art</p><p className="text-[11px] text-muted-foreground">Fixtures, results, stats and social cards</p></div></Link>
          <Link to="/newsroom" className="rounded-2xl border border-border/60 bg-card/60 p-4 flex items-center gap-3"><Newspaper className="h-5 w-5 text-blue-400"/><div><p className="text-sm font-black">Newsroom feed</p><p className="text-[11px] text-muted-foreground">Track competition stories and platform updates</p></div></Link>
          <button onClick={()=>setShowCreateEvent(true)} className="rounded-2xl border border-border/60 bg-card/60 p-4 flex items-center gap-3 text-left"><CalendarDays className="h-5 w-5 text-orange-400"/><div><p className="text-sm font-black">Start a competition</p><p className="text-[11px] text-muted-foreground">Launch the next tournament or event</p></div></button>
        </div>
      </div>

      {/* My Single Matches */}
      {mySingleMatches.length > 0 && <section className="mb-10">
        <h2 className="font-heading text-xl mb-4">MY SINGLE MATCHES</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{mySingleMatches.map(match => <div key={match.id} className="rounded-2xl border border-border/60 bg-card p-5">
          <p className="text-xs text-primary uppercase font-bold">{match.sport} · {match.status}</p>
          <h3 className="mt-2 font-heading text-xl">{match.home_team_name} vs {match.away_team_name}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{match.kickoff_datetime ? new Date(match.kickoff_datetime).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : 'Kickoff pending'}</p>
          <div className="mt-4 flex gap-2"><Link to={`/match/manage?id=${match.id}`}><Button size="sm">Manage match</Button></Link><Link to={`/match/${match.event_slug || match.id}`}><Button size="sm" variant="outline">Public page</Button></Link></div>
        </div>)}</div>
      </section>}

      {/* My Competitions */}
      {myCompetitions.length > 0 && (
        <div className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-heading text-xl">MY COMPETITIONS</h2>
            <Button onClick={() => setShowCreateEvent(true)} size="sm" variant="outline" className="gap-1 border-border">
              <Plus className="w-4 h-4" /> New
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {myCompetitions.map(c => (
              <Link
                key={c.id}
                to={`/organizer/competition?id=${c.id}`}
                className="group p-5 rounded-2xl bg-card border border-border/50 hover:border-primary/30 transition-all block"
              >
                <div className="flex items-center gap-3 mb-3">
                  <span className="text-2xl">{SPORT_ICONS[c.sport] || "🏆"}</span>
                  <Badge variant="outline" className="text-xs">Competition</Badge>
                </div>
                <h3 className="font-heading text-xl group-hover:text-primary transition-colors">{c.name}</h3>
                <p className="text-xs text-muted-foreground mt-1">{c.sport} • {c.total_seasons || 0} seasons • Est. {c.founded_year || "—"}</p>
                <div className="mt-3 flex gap-2 text-xs">
                  <span className="text-primary">Manage</span>
                  <span className="text-muted-foreground">•</span>
                  <span className="text-muted-foreground">Public: /competition/{c.slug || c.id}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* My Tournaments */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-heading text-xl">MY TOURNAMENTS</h2>
          <Button onClick={() => setShowCreateEvent(true)} size="sm" className="bg-primary text-primary-foreground gap-1">
            <Plus className="w-4 h-4" /> New
          </Button>
        </div>

        {myTournaments.length === 0 ? (
          <div className="text-center py-16 rounded-2xl bg-card border border-border/50">
            <Trophy className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-lg font-medium">No tournaments yet</p>
            <p className="text-sm text-muted-foreground mt-1">Create your first tournament to get started</p>
            <Button onClick={() => setShowCreateEvent(true)} className="mt-4 bg-primary text-primary-foreground">
              Create Event
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {myTournaments.map(t => (
              <div
                key={t.id}
                className="group p-5 rounded-2xl bg-card border border-border/50 hover:border-primary/30 transition-all"
              >
                <div className="block">
                  <div className="flex items-start justify-between mb-3">
                    <span className="text-2xl">{SPORT_ICONS[t.sport] || "🏆"}</span>
                    <Badge className={`${STATUS_COLORS[t.status] || ""} text-xs`}>{t.status}</Badge>
                  </div>
                  <h3 className="font-heading text-xl group-hover:text-primary transition-colors">{t.name}</h3>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                    <MapPin className="w-3 h-3" />
                    {[t.location_city, t.location_state].filter(Boolean).join(", ") || "Location not set"}
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">{t.sport} • {t.sport === "Athletics" ? "Athletics Meet" : t.tournament_type} • {t.max_teams} teams max</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    to={t.sport === "Athletics" ? `/athletics/manage?id=${t.id}` : t.sport === "Basketball" ? `/basketball/manage?id=${t.id}` : `/organizer/tournament?id=${t.id}`}
                  >
                    <Button size="sm" className="bg-primary text-primary-foreground gap-1.5">
                      <Settings className="w-3.5 h-3.5" /> Manage Tournament
                    </Button>
                  </Link>

                  <Link to={`/tournament?id=${t.id}`}>
                    <Button size="sm" variant="outline" className="gap-1.5 border-border">
                      <ExternalLink className="w-3.5 h-3.5" /> Public Page
                    </Button>
                  </Link>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setReportTournament(t)}
                    className="gap-1.5 text-muted-foreground hover:text-primary"
                  >
                    <BarChart2 className="w-3.5 h-3.5" /> Report
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <CreateEventModal open={showCreateEvent} onClose={() => setShowCreateEvent(false)} user={user} />
      <TournamentReportModal open={!!reportTournament} onClose={() => setReportTournament(null)} tournament={reportTournament} />
    </div>
    </div>
  );
}

// (Team Manager view is now accessible via the mode switcher above — previously unreachable dead code fixed)
function _DeadCode_TeamManagerDashboard({ user, managedTeams, dashboardMode, setDashboardMode, hasOrganizerActivity }) {
  if (dashboardMode === "team-manager" && managedTeams.length > 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Welcome */}
        <div className="mb-8 flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="font-heading text-4xl sm:text-5xl">
              Welcome back, <span className="text-primary">{user?.full_name?.split(" ")[0] || "Champ"}</span>
            </h1>
            <p className="text-muted-foreground mt-1">Manage your teams and players</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setDashboardMode("player")}
              className={`text-xs px-3 py-1.5 rounded-lg transition-all ${
                dashboardMode === "player"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
              }`}
            >
              👤 Player
            </button>
            {hasOrganizerActivity && (
              <button
                onClick={() => setDashboardMode("organizer")}
                className={`text-xs px-3 py-1.5 rounded-lg transition-all ${
                  dashboardMode === "organizer"
                    ? "bg-primary text-primary-foreground"
                    : "border border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
                }`}
              >
                🏆 Organizer
              </button>
            )}
            <button
              onClick={() => setDashboardMode("team-manager")}
              className={`text-xs px-3 py-1.5 rounded-lg transition-all bg-primary text-primary-foreground`}
            >
              👥 Team Manager
            </button>
          </div>
        </div>

        {/* My Teams */}
        <div>
          <h2 className="font-heading text-xl mb-4">MY MANAGED TEAMS</h2>
          {managedTeams.length === 0 ? (
            <div className="text-center py-16 rounded-2xl bg-card border border-border/50">
              <Users className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-lg font-medium">No teams managed yet</p>
              <p className="text-sm text-muted-foreground mt-1">Teams you register or are assigned to will appear here</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {managedTeams.map(team => (
                <Link key={team.id} to={`/my-teams`} className="group p-5 rounded-2xl bg-card border border-border/50 hover:border-primary/30 transition-all">
                  <div className="flex items-start justify-between mb-3">
                    <Users className="w-6 h-6 text-primary" />
                    <Badge className="text-xs">
                      {team.registration_status === "Confirmed" ? "✅ Active" : "⏳ Pending"}
                    </Badge>
                  </div>
                  <h3 className="font-heading text-xl group-hover:text-primary transition-colors">{team.name}</h3>
                  <p className="text-xs text-muted-foreground mt-2">
                    Status: {team.registration_status} • Payment: {team.payment_status || "Pending"}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
}
