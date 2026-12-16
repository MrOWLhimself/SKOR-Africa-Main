import {footballGoalSummary} from '@/lib/footballResults';
import { SponsorSeen } from "@/lib/sponsorTracking";
import SportPublicSection from '@/components/sports/SportPublicSection';
import {sportPublicPresentation} from '@/lib/sportPublicPresentation';
import RacketEventEntries from '@/components/competition/RacketEventEntries';
import ScrabbleStandings from '@/components/competition/ScrabbleStandings';
import {withRequestDeadline} from '@/lib/requestDeadline';
import React, { lazy, Suspense, useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { compareFixtures } from "@/lib/fixtureOrder";
import { skor } from "@/api/skorClient";
import { Share2, Bell, BellOff, CalendarDays, ChevronLeft, FileText, Download, Target, Trophy } from "lucide-react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";
import { SPORT_ICONS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import usePullToRefresh from "@/hooks/usePullToRefresh";
import { usePageMeta } from "@/hooks/usePageMeta";
import RegisterTeamDialog from "@/components/tournament/RegisterTeamDialog";
import { trackPageView } from "@/lib/trackPageView";
import { getIncomingTransfers, getTransferSettings } from "@/lib/tournamentTransferService";
import { getTournamentTopScorer } from "@/lib/canonicalTournamentStats";
import { getPublicTournamentBundle } from "@/lib/publicTournamentBundle";
import SponsorSplashScreen from "@/components/sponsors/SponsorSplashScreen";
import SponsorFooterBar from "@/components/sponsors/SponsorFooterBar";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import PredictionButton from "@/components/fan/PredictionButton";
import MediaGallery from "@/components/media/MediaGallery";
import { getPublicTournamentSponsors } from "@/lib/publicCommercialData";
import FanLeagueBanner from "@/components/fanleague/FanLeagueBanner";
import OfficialsList, { OfficialsHint } from "@/components/people/OfficialsList";
import PotwCard from "@/components/people/PotwCard";
import { getCompetitionOfficials, getLatestPotw } from "@/lib/peopleDirectory";

const TVNews = lazy(() => import("@/components/tv/TVNews"));
const ALL_TABS = ["OVERVIEW", "MATCHES", "TABLE", "TEAMS", "PLAYERS", "OFFICIALS", "STATISTICS", "NEWS", "SEASON", "HISTORY", "HALL OF FAME"];
const PUBLIC_MATCH_FIELDS = "id,tournament_id,competition_id,season_id,stage_id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,venue,round_number,round_name,stage,stage_type,group_name,matchweek,zone_name,division_name,went_to_pens,home_score_pens,away_score_pens,home_penalty_score,away_penalty_score,man_of_match_name,man_of_match_player_id,match_minute,match_clock_second,match_clock_anchor_at,match_clock_running,match_period";
const TVOverview = lazy(() => import("@/components/tv/TVOverview"));
const TVFixtures = lazy(() => import("@/components/tv/TVFixtures.jsx"));
const TVTable = lazy(() => import("@/components/tv/TVTable"));
const TVPlayers = lazy(() => import("@/components/tv/TVPlayers"));
const TVSportStatistics = lazy(() => import("@/components/tv/TVSportStatistics"));
const TVSeason = lazy(() => import("@/components/tv/TVSeason"));
const TVHistory = lazy(() => import("@/components/tv/TVHistory"));
const TVHallOfFame = lazy(() => import("@/components/tv/TVHallOfFame"));
const TVMedia = lazy(() => import("@/components/tv/TVMedia"));
const TVRecords = lazy(() => import("@/components/tv/TVRecords"));
const TVTransfers = lazy(() => import("@/components/tv/TVTransfers"));
const TVFairPlay = lazy(() => import("@/components/tv/TVFairPlay"));

function TabLoading() {
  return <div className="mx-auto grid max-w-6xl gap-3 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-48 animate-pulse rounded-3xl bg-white/[.04]" />)}</div>;
}
function StandardTournamentView({tournament,tournamentPending,tournamentFailed,retryTournament}) {
  const { slug: routeSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlParams = new URLSearchParams(window.location.search);
  const id = urlParams.get("id");
  const slug = routeSlug || urlParams.get("slug");
  const { user } = useAuth();
  const navigate = useNavigate();
  const requestedTab = String(searchParams.get("tab") || "OVERVIEW").toUpperCase();
  const [activeTab, setActiveTab] = useState(ALL_TABS.includes(requestedTab) ? requestedTab : "OVERVIEW");
  const [showRegister, setShowRegister] = useState(false);
  const [following, setFollowing] = useState(false);
  const [showChampionReveal, setShowChampionReveal] = useState(false);
  const [followId, setFollowId] = useState(null);
  const tabBarRef = useRef(null);


  const presentation = sportPublicPresentation(tournament?.sport);
  const tournamentId = tournament?.id || id;
  const { data: canonicalBundle, isError: canonicalFailed, refetch: refetchCanonical } = useQuery({
    queryKey: ["tournament-canonical-public", tournamentId],
    queryFn: () => withRequestDeadline(getPublicTournamentBundle(tournamentId)),
    retry: 1,
    enabled: !!tournamentId, staleTime: 15000, refetchInterval: 30000,
  });
  useEffect(()=>{
    const champion=canonicalBundle?.lifecycle?.champion?.team_name||canonicalBundle?.tournament?.champion_team_name;
    if(!canonicalBundle?.lifecycle?.completed||!champion||!tournamentId)return;
    const key=`skor:tournament-champion-reveal:${tournamentId}:${champion}`;
    if(!sessionStorage.getItem(key)){setShowChampionReveal(true);sessionStorage.setItem(key,"1")}
  },[canonicalBundle?.lifecycle?.completed,canonicalBundle?.lifecycle?.champion?.team_name,canonicalBundle?.tournament?.champion_team_name,tournamentId]);

  const { data: transferSettings } = useQuery({ queryKey: ["public-transfer-enabled", tournamentId], queryFn: () => getTransferSettings(tournamentId), enabled: !!tournamentId, staleTime: 60000 });
  // The Transfers tab also appears when players joined from departments outside the competition.
  const { data: incomingTransfers = [] } = useQuery({ queryKey: ["public-incoming-transfers", tournamentId], queryFn: () => getIncomingTransfers(tournamentId), enabled: !!tournamentId, staleTime: 60000, retry: false });
  useEffect(() => {
    if (!routeSlug && tournament?.slug && window.location.pathname === '/tournament') window.history.replaceState({}, '', `/tournament/${tournament.slug}${window.location.hash || ''}`);
  }, [routeSlug, tournament?.slug]);
  const [splashDismissed, setSplashDismissed] = useState(() => !!sessionStorage.getItem(`splash_${id || slug}`));

  usePageMeta({
    title: tournament ? `${tournament.name} | ${presentation.programme}, Results | Skôr Africa` : undefined,
    description: tournament
      ? `Follow ${tournament.name} on Skôr Africa. ${presentation.focus}. View the programme, participants and published results.`
      : undefined,
    image: tournament?.banner_url || tournament?.logo_url || undefined,
    url: tournament ? `https://skor.africa/tournament/${tournament.slug || tournament.id}` : undefined,
    structuredData: tournament ? { "@context":"https://schema.org", "@type":"SportsEvent", name:tournament.name, description:tournament.description||`Fixtures and results for ${tournament.name}`, image:tournament.banner_url||tournament.logo_url||undefined, startDate:tournament.start_date||undefined, endDate:tournament.end_date||undefined, eventStatus:"https://schema.org/EventScheduled", url:`https://skor.africa/tournament/${tournament.slug||tournament.id}`, location:(tournament.venue||tournament.location)?{"@type":"Place",name:tournament.venue||tournament.location,address:tournament.location||tournament.venue}:undefined, organizer:{"@type":"Organization",name:tournament.organizer_name||"SKOR Africa"} } : undefined,
  });

  const { data: sponsors = [] } = useQuery({
    queryKey: ["sponsors-public", tournamentId],
    queryFn: () => getPublicTournamentSponsors(tournamentId),
    enabled: !!tournamentId,
  });

  const TIER_ORDER = { title: 0, official_sponsor: 1, official_partner: 2, associate: 3 };
  const activeSponsorsSorted = [...sponsors].sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9));
  const titleSponsor = activeSponsorsSorted.find(s => s.tier === "title");
  const officialPartnerOrAbove = activeSponsorsSorted.find(s => s.tier === "official_partner" || s.tier === "official_sponsor" || s.tier === "title");
  const officialSponsorOrAbove = activeSponsorsSorted.find(s => s.tier === "official_sponsor" || s.tier === "title");
  const associateSponsors = activeSponsorsSorted.filter(s => s.tier === "associate");
  const footerSponsors = associateSponsors;

  const teams = canonicalBundle?.teams || [];
  const matches = canonicalBundle?.matches || [];
  const standings = canonicalBundle?.standings || [];
  const canonicalPlayers = canonicalBundle?.players || [];
  const refetch = () => refetchCanonical();

  usePullToRefresh(() => refetch());

  const { data: publishedReports = [] } = useQuery({
    queryKey: ["tournament-official-reports", tournamentId],
    queryFn: () => skor.entities.CompetitionReport.filter({ tournament_id: tournamentId, status: "published" }, "-published_at"),
    enabled: !!tournamentId,
    staleTime: 30000,
  });

  const { data: officials = [] } = useQuery({
    queryKey: ["competition-officials", tournamentId],
    queryFn: () => getCompetitionOfficials(tournamentId),
    enabled: !!tournamentId,
    staleTime: 300000,
  });
  const { data: potwList = [] } = useQuery({
    queryKey: ["competition-potw", tournamentId],
    queryFn: () => getLatestPotw(tournamentId, 1),
    enabled: !!tournamentId,
    staleTime: 300000,
  });

  const { data: historicalSeasons = [] } = useQuery({
    queryKey: ["tournament-history-public", tournament?.competition_id],
    queryFn: () => skor.entities.HistoricalSeason.filter({ competition_id: tournament.competition_id }, "-season_year", 50),
    enabled: !!tournament?.competition_id && activeTab === "HISTORY",
    staleTime: 60000,
  });

  useEffect(() => {
    if (!tournamentId) return;
    const unsubTeam = skor.entities.Team.subscribe((event) => {
      if (event.data?.tournament_id === tournamentId) refetch();
    });
    const unsubPlayer = skor.entities.TournamentPlayer.subscribe((event) => {
      if (event.data?.tournament_id === tournamentId) {
        refetchCanonical();
      }
    });
    const unsubMatch = skor.entities.Match.subscribe((event) => {
      if (event.data?.tournament_id === tournamentId) refetchCanonical();
    });
    const unsubEvent = skor.entities.MatchEvent.subscribe((event) => {
      if (event.data?.tournament_id === tournamentId) {
        refetchCanonical();
      }
    });
    const unsubStanding = skor.entities.Standing.subscribe((event) => {
      if (event.data?.tournament_id === tournamentId) {
        refetchCanonical();
      }
    });
    return () => { unsubTeam(); unsubPlayer(); unsubMatch(); unsubEvent(); unsubStanding(); };
  }, [tournamentId]);

  useEffect(() => {
    if (!tournamentId) return;
    trackPageView(tournamentId, activeTab.toLowerCase(), user);
  }, [tournamentId, activeTab]);

  useEffect(() => {
    if (tournament?.id && tournament?.name) {
      localStorage.setItem('skor_last_tournament', JSON.stringify({ id: tournament.id, name: tournament.name }));
    }
  }, [tournament?.id, tournament?.name]);

  const isRegistrationOpen = tournament?.status === "Open" && tournament?.registration_open !== false;
  // The tournament route is the public, read-only competition site.
  // All published sections stay visible without requiring an account.
  const TABS = ALL_TABS.filter(tab=>(presentation.football||!["SEASON","HALL OF FAME"].includes(tab))&&(presentation.team||tab!=="TEAMS")&&(tab!=="OFFICIALS"||officials.length>0));
  if (presentation.football && TABS.includes("STATISTICS")) TABS.splice(TABS.indexOf("STATISTICS") + 1, 0, "FAIR PLAY");
  if (presentation.football && (transferSettings?.enabled || incomingTransfers.length > 0)) TABS.splice(TABS.indexOf("NEWS"), 0, "TRANSFERS");
  if (publishedReports.length) TABS.splice(TABS.indexOf("SEASON"), 0, "REPORT");

  const changeTab = (tab) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab.toLowerCase());
    if (tab !== "MATCHES") next.delete("view");
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    const nextTab = String(searchParams.get("tab") || "OVERVIEW").toUpperCase();
    if (TABS.includes(nextTab) && nextTab !== activeTab) setActiveTab(nextTab);
  }, [searchParams, TABS, activeTab]);

  useEffect(() => {
    if (!user || !tournamentId) return;
    skor.entities.TournamentFollower.filter({ tournament_id: tournamentId, user_id: user.id }).then(res => {
      if (res[0]) { setFollowing(true); setFollowId(res[0].id); }
    });
  }, [user, tournamentId]);

  const toggleFollow = async () => {
    if (!user) { skor.auth.redirectToLogin(); return; }
    if (following && followId) {
      await skor.entities.TournamentFollower.delete(followId);
      setFollowing(false); setFollowId(null);
      toast.success("Unfollowed");
    } else {
      const f = await skor.entities.TournamentFollower.create({
        tournament_id: tournamentId, user_id: user.id, user_email: user.email,
        user_name: user.full_name || user.email, notify_goals: true, notify_live: true,
      });
      setFollowing(true); setFollowId(f.id);
      toast.success("Following! You'll get live alerts.");
    }
  };

  const shareMatch = () => {
    const url = tournament?.slug
      ? `${window.location.origin}/tournament?slug=${tournament.slug}`
      : window.location.href;
    navigator.clipboard.writeText(url);
    toast.success("Link copied!");
  };

  if (!tournament) {
    return <div className="flex min-h-screen items-center justify-center bg-[#0D1117] px-6 text-white"><div className="max-w-md text-center">{tournamentPending&&(id||slug)?<><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-[#BFFE00]"/><p className="mt-4" role="status">Loading tournament…</p></>:<><h1 className="text-2xl font-bold">{tournamentFailed?'Tournament could not load':'Tournament not available'}</h1><p className="mt-3 text-sm text-white/60">{tournamentFailed?'Check your connection and try again.':'This tournament may not have been published yet.'}</p><button onClick={()=>retryTournament()} className="mt-5 rounded-xl bg-[#BFFE00] px-5 py-3 font-bold text-black">Try again</button></>}</div></div>;
  }

  const completedMatches = canonicalBundle?.results || [];
  const liveMatches = matches.filter(m => String(m.status || "").toLowerCase() === "live");
  const upcomingMatches = (canonicalBundle?.fixtures || []).filter(m => !["live", "cancelled", "postponed"].includes(String(m.status || "scheduled").toLowerCase())).sort(compareFixtures);
  const nextMatch = upcomingMatches[0];
  const goalsFromPlayers = canonicalPlayers.reduce((sum, p) => sum + Number(p.goals || 0), 0);
  const goalsFromMatches = footballGoalSummary(matches).playedGoals;
  // The scoreboard is authoritative for tournament goal totals; player totals are only a fallback when no completed result exists.
  const totalGoals = completedMatches.length > 0 ? goalsFromMatches : goalsFromPlayers;
  const topScorer = getTournamentTopScorer(canonicalPlayers);

  const registrationActuallyOpen = tournament?.registration_open !== false;
  const statusConfig = {
    Upcoming: { label: "UPCOMING", bg: "rgba(191,254,0,0.08)", color: "#BFFE00" },
    Scheduled: { label: "SCHEDULED", bg: "rgba(191,254,0,0.08)", color: "#BFFE00" },
    Draft: { label: "DRAFT", bg: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.4)" },
    Open: registrationActuallyOpen
      ? { label: "REGISTRATION OPEN", bg: "rgba(191,254,0,0.15)", color: "#BFFE00" }
      : { label: "TOURNAMENT ON", bg: "rgba(46,125,50,0.2)", color: "#6EE7A0" },
    Live: { label: "ONGOING", bg: "rgba(46,125,50,0.2)", color: "#6EE7A0" },
    Ended: { label: "COMPLETED", bg: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" },
    Completed: { label: "COMPLETED", bg: "rgba(191,254,0,0.08)", color: "#BFFE00" },
  };
  const statusKey=Object.keys(statusConfig).find(key=>key.toLowerCase()===String(tournament.status).toLowerCase());
  const status = statusConfig[statusKey] || {label:String(tournament.status||"Status to be confirmed").replaceAll("_"," ").toUpperCase(),bg:"rgba(255,255,255,0.06)",color:"rgba(255,255,255,0.5)"};

  const revealChampion=canonicalBundle?.lifecycle?.champion?.team_name||tournament?.champion_team_name;
  return (
    <div className="min-h-screen" style={{ background: "#0D1117", color: "#fff" }}>
      {canonicalFailed&&<div role="alert" className="m-4 rounded-xl border border-amber-500/40 p-4 text-sm text-white">Live tournament data could not load. <button className="ml-2 underline" onClick={()=>refetchCanonical()}>Retry data</button></div>}
      {showChampionReveal && revealChampion && <div role="dialog" aria-modal="true" className="fixed inset-0 z-[9999] grid place-items-center bg-black/90 p-5" onClick={()=>setShowChampionReveal(false)}><div className="w-full max-w-xl rounded-[2rem] border border-[#BFFE00]/30 bg-[#0D1117] p-8 text-center" onClick={e=>e.stopPropagation()}><Trophy className="mx-auto h-14 w-14 text-[#BFFE00]"/><p className="mt-4 text-[11px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Champions</p><h2 className="mt-2 font-heading text-5xl text-white sm:text-6xl">{revealChampion}</h2><p className="mt-3 text-sm text-white/40">{tournament.name}</p><Button className="mt-6 bg-[#BFFE00] font-black text-black hover:bg-[#BFFE00]/90" onClick={()=>setShowChampionReveal(false)}>View final record</Button></div></div>}
      {/* TITLE SPONSOR SPLASH SCREEN */}
      {titleSponsor && !splashDismissed && (
        <SponsorSplashScreen
          sponsor={titleSponsor}
          tournamentId={tournamentId}
          onDismiss={() => {
            sessionStorage.setItem(`splash_${id || slug}`, "1");
            setSplashDismissed(true);
          }}
        />
      )}

      <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6"><CommercialSponsorSlot placementKey="tournament_hero" competitionId={tournament.competition_id || null} seasonId={tournament.season_id || null} tournamentId={tournamentId} /></div>
      <div className="mx-auto max-w-7xl px-4 pt-3 sm:px-6"><CommercialSponsorSlot placementKey="tournament_overview_inline" competitionId={tournament.competition_id || null} seasonId={tournament.season_id || null} tournamentId={tournamentId} /></div>
      <div className="mx-auto max-w-7xl px-4 pt-3 sm:px-6"><FanLeagueBanner tournamentId={tournament.id} /></div>

      {/* HERO */}
      <div className="relative w-full" style={{ minHeight: 230 }}>
        {tournament.banner_url ? (
          <img src={tournament.banner_url} alt="" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div className="absolute inset-0" style={{ background: "linear-gradient(135deg, #1a2332 0%, #0D1117 100%)" }} />
        )}
        <div className="absolute inset-0" style={{
          background: "linear-gradient(to bottom, rgba(13,17,23,0.2) 0%, rgba(13,17,23,0.6) 60%, rgba(13,17,23,1) 100%)"
        }} />

        {/* Top action bar */}
        <div className="relative z-10 flex items-center justify-between px-4 pt-4 pb-2">
          <button onClick={() => window.history.back()} className="w-9 h-9 rounded-full flex items-center justify-center"
            style={{ background: "rgba(0,0,0,0.4)", backdropFilter: "blur(8px)" }}>
            <ChevronLeft className="w-5 h-5 text-white" />
          </button>

          <div className="flex items-center gap-2">
            <button onClick={shareMatch} className="w-9 h-9 rounded-full flex items-center justify-center"
              style={{ background: "rgba(0,0,0,0.4)", backdropFilter: "blur(8px)" }}>
              <Share2 className="w-4 h-4 text-white" />
            </button>

            <button onClick={toggleFollow}
              className="flex items-center gap-1.5 px-3 h-9 rounded-full text-sm font-semibold transition-all"
              style={{
                background: following ? "#BFFE00" : "rgba(0,0,0,0.4)",
                color: following ? "#0D1117" : "#fff",
                backdropFilter: "blur(8px)",
                border: following ? "none" : "1px solid rgba(255,255,255,0.2)",
              }}>
              {following ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              {following ? "Following" : "Follow"}
            </button>
          </div>
        </div>

        {/* Hero content */}
        <div className="relative z-10 mx-auto max-w-7xl px-4 pb-6 pt-6">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-2xl">{SPORT_ICONS[tournament.sport] || "🏆"}</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full uppercase tracking-wider"
              style={{ background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.7)" }}>
              {tournament.sport}
            </span>
            {tournament.location_city && (
              <span className="text-xs px-2 py-0.5 rounded-full"
                style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.6)" }}>
                📍 {tournament.location_city}
              </span>
            )}
          </div>
          <h1 className="font-heading max-w-4xl text-4xl sm:text-5xl leading-none mb-3" style={{ textShadow: "0 2px 12px rgba(0,0,0,0.5)" }}>
            {titleSponsor ? <SponsorSeen sponsor={titleSponsor} placement="title_name">{`${titleSponsor.company_name} ${tournament.name}`}</SponsorSeen> : tournament.name}
          </h1>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-extrabold uppercase tracking-widest px-3 py-1 rounded-full"
              style={{ background: status.bg, color: status.color }}>
              {status.label}
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full"
              style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" }}>
              {tournament.tournament_type}
            </span>
            {tournament.status === "Open" && registrationActuallyOpen && tournament.registration_fee > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full"
                style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>
                Fee: ₦{tournament.registration_fee?.toLocaleString()}
              </span>
            )}
            {tournament.status === "Open" && tournament.registration_open !== false && (
              <button
                onClick={() => {
                  if (!user) {
                    skor.auth.redirectToLogin(window.location.href + "&returnStep=form");
                    return;
                  }
                  setShowRegister(true);
                }}
                className="text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider"
                style={{ background: "#BFFE00", color: "#0D1117" }}>
                Register Team
              </button>
            )}
          </div>
        </div>
      </div>

      {/* QUICK STATS */}
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-px overflow-hidden border-y border-white/[.06] bg-white/[.06] sm:grid-cols-4"
        style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
        {(presentation.football ? [
          { label: "Teams", value: teams.length > 0 ? teams.length : (isRegistrationOpen && tournament?.hide_teams_during_registration !== false) ? "—" : 0 },
          { label: liveMatches.length ? "Live now" : "Played", value: liveMatches.length || footballGoalSummary(matches).playedMatches },
          { label: "Goals", value: totalGoals },
          {
            label: topScorer && (topScorer.goals || 0) > 0 ? `⚽ ${topScorer.goals} · Top Scorer` : "Top Scorer",
            value: topScorer && (topScorer.goals || 0) > 0 ? (topScorer.display_name?.split(" ")[0] || "—") : "—",
          },
        ] : [{label:presentation.participants,value:canonicalPlayers.length},{label:`${presentation.unit}s`,value:matches.length},{label:"Completed",value:completedMatches.length},{label:"Live now",value:liveMatches.length}]).map((stat, i) => (
          <div key={i} className="bg-[#11171D] py-3 text-center">
            <p className="font-heading text-xl text-white">{stat.value}</p>
            <p className="text-[10px] uppercase tracking-wider" style={{ color: "rgba(255,255,255,0.4)" }}>{stat.label}</p>
          </div>
        ))}
      </div>

      {/* TAB BAR */}
      <div ref={tabBarRef} className="sticky top-16 z-30 mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 no-scrollbar"
        style={{ background: "#0D1117" }}>
        {TABS.map(tab => (
          <button key={tab} onClick={() => changeTab(tab)}
            className="shrink-0 rounded-xl px-3 py-2.5 text-xs font-extrabold uppercase tracking-wider transition-all"
            style={{
              background: activeTab === tab ? "#BFFE00" : "transparent",
              color: activeTab === tab ? "#08100B" : "rgba(255,255,255,0.46)",
              whiteSpace: "nowrap",
            }}>
            {({MATCHES:presentation.programme,TABLE:presentation.ranking,PLAYERS:presentation.participants})[tab]||tab}
          </button>
        ))}
      </div>
      <div style={{ height: 1, background: "rgba(255,255,255,0.06)" }} />

      {/* TAB CONTENT */}
      <div className="mx-auto max-w-7xl px-4 pt-6 pb-24">
        {activeTab === "OVERVIEW" && presentation.team && nextMatch && <div className="mb-6 grid gap-4 rounded-3xl border border-[#BFFE00]/20 bg-[linear-gradient(120deg,rgba(191,254,0,.11),rgba(255,255,255,.025))] p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-6"><div className="flex items-start gap-4"><div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#BFFE00] text-black"><Target className="h-5 w-5"/></div><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Next fixture · Fan prediction open</p><h2 className="mt-1 text-xl font-black">{nextMatch.home_team_name} vs {nextMatch.away_team_name}</h2><p className="mt-1 flex items-center gap-2 text-sm text-white/45"><CalendarDays className="h-4 w-4"/>{nextMatch.match_date || "Date pending"} {nextMatch.match_time || ""}</p></div></div><div className="flex flex-wrap gap-2"><PredictionButton match={nextMatch} className="min-h-11 bg-[#BFFE00] px-5 font-black text-black"/><button onClick={() => changeTab("MATCHES")} className="min-h-11 rounded-xl border border-white/15 px-5 text-xs font-black">All fixtures</button></div></div>}
        {activeTab === "OVERVIEW" && potwList[0] && <div className="mb-6"><PotwCard potw={potwList[0]} /></div>}
        {activeTab === "OVERVIEW" && presentation.football && <Link to={`/team-of-the-week/${tournamentId}`} className="mb-6 flex items-center gap-4 rounded-3xl border border-emerald-400/20 bg-[linear-gradient(120deg,rgba(16,120,80,.35),rgba(255,255,255,.02))] p-5 transition hover:border-[#BFFE00]/40 sm:p-6"><div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#BFFE00] text-black"><Trophy className="h-5 w-5"/></div><div className="min-w-0 flex-1"><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Team of the Week</p><h2 className="mt-1 text-xl font-black">The best players of each round</h2><p className="mt-1 text-sm text-white/45">Picked from match stats. Fans vote for the Player of the Week.</p></div><span className="shrink-0 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-black">Open</span></Link>}
        {activeTab !== "MATCHES" && <div className="mb-5 flex items-center justify-between"><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">{tournament.status === "Ended" ? "Competition archive" : "Tournament centre"}</p><h2 className="mt-1 text-2xl font-black">{activeTab === "OVERVIEW" ? (tournament.status === "Ended" ? "Tournament summary" : "Tournament overview") : activeTab.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}</h2></div>{tournament.status === "Ended" && <Trophy className="h-6 w-6 text-[#BFFE00]"/>}</div>}
        <div className={activeTab === "MATCHES" ? "" : "rounded-3xl border border-white/[.07] bg-white/[.018] p-3 sm:p-5"}>
        <Suspense fallback={<TabLoading />}>
        {!presentation.football && ["OVERVIEW","MATCHES","TABLE","PLAYERS","STATISTICS"].includes(activeTab) && !(presentation.sport==='table tennis' && activeTab==='PLAYERS') && <SportPublicSection competitionId={tournament.competition_id} tournamentId={tournamentId} sport={tournament.sport} section={activeTab.toLowerCase()} matches={matches} players={canonicalPlayers} teams={teams} standings={standings}/> }
        {String(tournament.sport||'').toLowerCase()==='table tennis'&&["OVERVIEW","PLAYERS"].includes(activeTab)&&<RacketEventEntries competitionId={tournament.competition_id} tournamentId={tournamentId} dark/>}
        {String(tournament.sport||'').toLowerCase()==='scrabble'&&["OVERVIEW","TABLE"].includes(activeTab)&&<ScrabbleStandings competitionId={tournament.competition_id} tournamentId={tournamentId} dark/>}
        {activeTab === "OVERVIEW" && presentation.football && (
          <TVOverview
            tournament={tournament} matches={matches} standings={standings}
            players={canonicalPlayers} teams={teams} onTabChange={changeTab} user={user}
            sponsors={activeSponsorsSorted} titleSponsor={titleSponsor}
            officialPartnerSponsor={officialPartnerOrAbove} officialSponsor={officialSponsorOrAbove}
          />
        )}
        {activeTab === "MATCHES" && presentation.football && (
          <TVFixtures matches={matches} tournament={tournament} isOrganizer={false} tournamentId={tournamentId} teams={teams} players={canonicalPlayers} initialFilter={searchParams.get("view") || "all"} />
        )}
        {activeTab === "TABLE" && presentation.football && String(tournament.sport||'').toLowerCase()!=='scrabble' && (
          <TVTable standings={standings} allStandings={canonicalBundle?.all_standings || []} teams={teams} tournamentId={tournamentId} officialSponsor={officialSponsorOrAbove} stageHistory={canonicalBundle?.stage_history || []} matches={matches} currentStage={canonicalBundle?.current_stage || null} />
        )}
        {activeTab === "TEAMS" && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{teams.map(team => <article key={team.id} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[.035] p-4">{team.logo_url ? <img src={team.logo_url} alt="" className="h-14 w-14 rounded-xl bg-white object-contain p-1" /> : <div className="grid h-14 w-14 place-items-center rounded-xl bg-white/5 font-black text-[#BFFE00]">{String(team.name || 'T').slice(0, 2).toUpperCase()}</div>}<div><h3 className="font-black text-white">{team.name}</h3><p className="mt-1 text-xs text-white/35">{team.city || team.institution_name || 'Registered team'}</p></div></article>)}</div>
        )}
        {activeTab === "REPORT" && publishedReports[0] && (
          <div className="max-w-5xl mx-auto py-8">
            <div className="rounded-3xl border border-primary/20 bg-card p-7 md:p-10">
              <p className="text-xs text-primary font-bold tracking-[.25em]">OFFICIAL COMPETITION REPORT</p>
              <h2 className="font-heading text-4xl md:text-5xl mt-2">{publishedReports[0].title}</h2>
              <p className="text-muted-foreground mt-2">A permanent SKOR Africa snapshot of the competition, its results, athletes, audience and legacy.</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-6">
                {Object.entries(publishedReports[0].snapshot?.summary || {}).map(([k,v]) => (
                  <div key={k} className="rounded-xl bg-secondary p-3"><div className="font-heading text-2xl">{v}</div><div className="text-[10px] uppercase text-muted-foreground">{k.replaceAll('_',' ')}</div></div>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 mt-7">
                <Button onClick={() => navigate(`/report/${publishedReports[0].public_slug}`)} className="gap-2"><FileText className="w-4 h-4"/>View Report Online</Button>
                <Button variant="outline" onClick={() => window.open(`/report/${publishedReports[0].public_slug}`,'_blank')} className="gap-2"><Download className="w-4 h-4"/>Open PDF / Download</Button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "STATISTICS" && presentation.football && (
          <>
            <Link to={`/competition/${tournamentId}/player-rankings`} className="mb-5 flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[.03] p-4 transition hover:border-[#BFFE00]/40"><Target className="h-5 w-5 shrink-0 text-[#BFFE00]" /><div className="min-w-0 flex-1"><p className="font-black">Player rankings</p><p className="text-xs text-white/45">Ratings, goals and assists per 90, passing, duels, saves. Players need 2 appearances and 45 minutes to be ranked.</p></div><span className="shrink-0 rounded-xl border border-white/15 px-3 py-2 text-xs font-black">Open</span></Link>
            <TVSportStatistics matches={matches} teams={teams} players={canonicalPlayers} tournament={tournament} />
          </>
        )}
        {activeTab === "FAIR PLAY" && presentation.football && (
          <TVFairPlay tournamentId={tournamentId} />
        )}
        {activeTab === "OFFICIALS" && (
          <div><div className="mb-4"><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Match officials</p><h2 className="mt-1 text-2xl font-black">Referees and officials of {tournament.name}</h2></div><OfficialsList rows={officials} /><OfficialsHint /></div>
        )}
        {activeTab === "TRANSFERS" && (
          <TVTransfers tournamentId={tournamentId} />
        )}
        {activeTab === "RECORDS" && (
          <TVRecords tournament={tournament} />
        )}
        {activeTab === "PLAYERS" && presentation.football && String(tournament.sport||'').toLowerCase()!=='table tennis' && (
          <TVPlayers players={canonicalPlayers} teams={teams} tournamentId={tournamentId} user={user} officialSponsor={officialSponsorOrAbove} readOnly />
        )}
        {activeTab === "NEWS" && (
          <><TVNews tournament={tournament}/><h2 className="mb-4 text-lg font-bold text-white">Community comments and photos</h2><TVMedia tournamentId={tournamentId} user={user} readOnly /></>
        )}
        {activeTab === "SEASON" && presentation.football && (<TVSeason tournament={tournament} matches={matches} />)}
        {activeTab === "HISTORY" && (<TVHistory seasons={historicalSeasons} />)}
        {activeTab === "HALL OF FAME" && presentation.football && (<TVHallOfFame tournament={tournament} players={canonicalPlayers} />)}
        </Suspense>
        </div>
        {activeTab === "OVERVIEW" && <MediaGallery className="mt-6" tournamentId={tournamentId} title="Tournament media" />}
        <SponsorFooterBar sponsors={footerSponsors} />
      </div>

      <RegisterTeamDialog open={showRegister} onClose={() => setShowRegister(false)} tournament={tournament} />
    </div>
  );
}

const ScrabbleTournament = lazy(() => import('@/components/scrabble/ScrabbleTournament'));
export default function TournamentView() {
 const {slug:routeSlug}=useParams();const [params]=useSearchParams();const {user}=useAuth();
 const id=params.get('id'),slug=routeSlug||params.get('slug');
  const { data: tournament, isPending: tournamentPending, isError: tournamentFailed, refetch: retryTournament } = useQuery({
    queryKey: ["tournament-public-v2", id || slug, user?.id || "public"],
    queryFn: () => withRequestDeadline((async () => {
      const filter = slug ? { slug } : { id };
      const rows = await skor.entities.Tournament.filter(filter);
      // Recheck an empty response once; a transient empty read must not persist as a cached missing page.
      return rows.length ? rows : skor.entities.Tournament.filter(filter);
    })()),
    retry: 1, staleTime: 0, refetchOnMount: "always", refetchOnReconnect: true,
    select: d => d?.[0],
    enabled: !!(id || slug),
  });

 if(tournamentPending&&!tournament)return <div className="min-h-screen bg-[#080e0b] p-8 text-white" role="status">Loading tournament...</div>;
 if(tournament&&String(tournament.sport||'').toLowerCase()==='basketball')return <Navigate replace to={`/basketball?id=${encodeURIComponent(tournament.id)}`}/>;
 if(tournament&&String(tournament.sport||'').toLowerCase()==='scrabble')return <Suspense fallback={<div className="min-h-screen bg-[#080e0b] p-8 text-white" role="status">Loading Scrabble tournament...</div>}><ScrabbleTournament key={tournament.id} tournament={tournament}/></Suspense>;
 return <StandardTournamentView tournament={tournament} tournamentPending={tournamentPending} tournamentFailed={tournamentFailed} retryTournament={retryTournament}/>;
}
