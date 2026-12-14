import {awardLabel} from '@/lib/footballResults';
import PublicKnockoutBracket from "@/components/tournament/PublicKnockoutBracket";
import { SponsorSeen } from "@/lib/sponsorTracking";
import TeamCrest, { loadTeamLogo } from "@/components/team/TeamCrest";
import TeamHeadToHead from '@/components/matchday/TeamHeadToHead';
import { publicSeasonPath } from '@/lib/publicEntityRoutes';
import { selectCompetitionSeason, readWorkspaceRows } from "@/lib/competitionWorkspace";
import React, { useState, useEffect, useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fetchTournamentAwards } from "@/components/competition/OfficialAwardsEditor";
import { skor } from "@/api/skorClient";
import { Trophy, Shield, Globe, ChevronDown, ChevronUp, Star, Swords } from "lucide-react";
import { renderScoreboardCard } from "@/lib/shareCards";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import { micrositeUrl, setMicrositeMeta } from "@/lib/subdomainEngine";
// Only shown on the Graphics tab, so it loads when that tab opens.
const CompetitionSiteGraphics = React.lazy(() => import("@/components/competition/CompetitionSiteGraphics"));
import CommercialSponsorRail from "@/components/sponsors/CommercialSponsorRail";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import PredictionButton from "@/components/fan/PredictionButton";
import CompetitionFollowControl from "@/components/competition/CompetitionFollowControl";
import MediaGallery from "@/components/media/MediaGallery";
import { getTournamentTopScorer } from "@/lib/canonicalTournamentStats";
import { getPublicTournamentSponsors } from "@/lib/publicCommercialData";
import { getCompetitionRegistry } from "@/lib/competitionRegistry";
import { supabase } from "@/lib/supabase";
import { listPublishedReports } from "@/lib/reports";
import ReportCard from "@/components/reports/ReportCard";
import { getTournamentPlayerLedger } from '@/lib/tournamentPlayerLedger';

const safe = (p, f = []) => p.catch(() => f);
const slugify = (v = "") => v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const n = (v) => Number(v || 0);

// Picks the season a visitor should land on. An actively running season
// (Live/Open) always wins regardless of dates. Otherwise, whichever season
// most recently ended (falling back to start_date if it has no end_date
// yet) is treated as current -- so a brand new season automatically
// becomes "current" the moment it's created, no manual switch needed.
const ACTIVE_SEASON_STATUSES = new Set(["live", "open", "upcoming", "scheduled"]);
const COMPLETED_STATUSES = new Set(["ended", "completed", "finished", "ft", "full time"]);
function getCurrentTournament(tournaments = []) {
  if (!tournaments.length) return null;
  const active = tournaments.filter(t => ACTIVE_SEASON_STATUSES.has(String(t.status || "").toLowerCase()));
  const pool = active.length ? active : tournaments;
  return [...pool].sort((a, b) => {
    const da = a.end_date || a.start_date || a.created_at || "";
    const db = b.end_date || b.start_date || b.created_at || "";
    return db.localeCompare(da);
  })[0];
}

function parseOfficialAwards(text = "") {
  const source = String(text || "");
  const pick = (rx) => source.match(rx)?.[1]?.trim() || null;
  const goldenBoot = pick(/Golden Boot:\s*([^.(]+?)(?:\s*\(|,|\.)/i);
  const goldenBootGoals = Number(source.match(/Golden Boot:.*?(\d+)\s*goals?/i)?.[1] || 0) || null;
  const goldenGlove = pick(/Golden Glove:\s*([^.(]+?)(?:\s*\(|,|\.)/i);
  const cleanSheets = Number(source.match(/Golden Glove:.*?(\d+)\s*clean sheets?/i)?.[1] || 0) || null;
  const playerOfTournament = pick(/Player of the Tournament:\s*([^.(]+?)(?:\s*\(|,|\.)/i);
  return { goldenBoot, goldenBootGoals, goldenGlove, cleanSheets, playerOfTournament };
}
const fmtDate = (d) => d ? new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmtNum = (v) => Number(v || 0).toLocaleString();
const fmtTime = (t) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  const hr = h % 12 || 12;
  return `${hr}:${String(m).padStart(2, "0")} ${ampm}`;
};

const S = {
  bg: "#0D1117", surf: "#161B22", surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)", bdr2: "rgba(255,255,255,0.14)",
  ac: "#BFFE00", acd: "rgba(191,254,0,0.08)", acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)", w4: "rgba(255,255,255,0.4)", w3: "rgba(255,255,255,0.25)",
  gold: "#FFD700",
};

const TABS = [
  "HOME", "FIXTURES", "RESULTS", "STANDINGS", "CLUBS",
  "PLAYERS", "RECORDS", "HALL OF FAME", "SEASONS", "REPORT", "NEWS", "GRAPHICS", "REGISTRATION", "CONTACT"
];

const HOF_TYPES = {
  season_champion: { label: "Champions", emoji: "🏆" },
  runner_up: { label: "Runners Up", emoji: "🥈" },
  top_scorer: { label: "Top Scorers", emoji: "⚽" },
  best_goalkeeper: { label: "Best Keeper", emoji: "🧤" },
  mvp: { label: "MVP", emoji: "⭐" },
  fair_play: { label: "Fair Play", emoji: "🤝" },
  young_player: { label: "Young Player", emoji: "🌟" },
  coach: { label: "Coach", emoji: "📋" },
};

// ── Sort matches by date then time, nulls last ─────────────────────────────────
function sortMatchesByDateTime(matches) {
  return [...matches].sort((a, b) => {
    const da = a.match_date || "";
    const db = b.match_date || "";
    if (da !== db) {
      if (!da) return 1;
      if (!db) return -1;
      return da < db ? -1 : 1;
    }
    const ta = a.match_time || "";
    const tb = b.match_time || "";
    if (!ta && !tb) return 0;
    if (!ta) return 1;
    if (!tb) return -1;
    return ta < tb ? -1 : 1;
  });
}

// Group matches by round, each group sorted by date/time
function groupByRound(matches) {
  const sorted = sortMatchesByDateTime(matches);
  const map = new Map();
  for (const m of sorted) {
    const key = m.round_name || (m.round_number ? `Matchday ${m.round_number}` : "Fixtures");
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(m);
  }
  // Sort groups by earliest match in each group
  const entries = [...map.entries()].sort((a, b) => {
    const fa = a[1][0]; const fb = b[1][0];
    const da = fa?.match_date || ""; const db = fb?.match_date || "";
    if (da !== db) { if (!da) return 1; if (!db) return -1; return da < db ? -1 : 1; }
    return (fa?.match_time || "") < (fb?.match_time || "") ? -1 : 1;
  });
  return entries;
}

function useSEO(competition) {
  useEffect(() => {
    if (!competition) return;
    const name = competition.name || "Competition";
    const title = competition.seo_title || `${name} — Fixtures, Results & Standings | SKÔR Africa`;
    const description = competition.seo_description || competition.description || `Follow ${name} on SKÔR Africa. View fixtures, standings, clubs, players, results and Hall of Fame.`;
    const image = competition.share_image_url || competition.banner_url || competition.logo_url || "";
    const url = micrositeUrl("competition", competition);
    setMicrositeMeta({ title, description, image, url, type: "website" });
    return () => { document.title = "SKÔR Africa"; };
  }, [competition]);
}


export default function CompetitionSite({ overrideSlug } = {}) {
  const params = useParams();
  const slug = overrideSlug || params.slug;
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedSeasonId = searchParams.get("season") || null;
  const [activeTab, setActiveTab] = useState(() => String(searchParams.get("tab") || "HOME").toUpperCase());
  const [hofType, setHofType] = useState("season_champion");
  const [currentUser, setCurrentUser] = useState(null);
  const [fixtureFilter, setFixtureFilter] = useState(searchParams.get("status") || "all"); // all | upcoming | completed
  const selectedGroup = searchParams.get("group") || "all";
  const selectedStage = searchParams.get("stage") || "all";
  const [showChampionReveal, setShowChampionReveal] = useState(false);

  const selectTab = (tab) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    next.set("tab", String(tab).toLowerCase());
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    const tab = String(searchParams.get("tab") || "HOME").toUpperCase();
    if (TABS.includes(tab) && tab !== activeTab) setActiveTab(tab);
  }, [searchParams]);

  useEffect(() => {
    skor.auth.me().then(setCurrentUser).catch(() => {});
  }, []);

  const { data: competitions = [], isLoading } = useQuery({
    queryKey: ["competition-site-all"],
    queryFn: () => safe(skor.entities.Competition.filter({}, "-created_date", 500), []),
    staleTime: 30000,
  });

  const entityCompetition = useMemo(() =>
    competitions.find(c => c.subdomain === slug || c.slug === slug || c.id === slug || slugify(c.name) === slug),
    [competitions, slug]);

  // Public competition pages must consume the same canonical tournament bundle as TournamentView.
  // This prevents qualifier standings, old groups, fixtures or player stats from surviving on Competition
  // after the tournament has moved to a new stage.
  const { data: canonicalCompetition } = useQuery({
    queryKey: ["competition-site-canonical", slug, selectedSeasonId, entityCompetition?.id],
    queryFn: async () => {
      const seasonRows = entityCompetition?.id ? await readWorkspaceRows(() => supabase.from("seasons").select("id,tournament_id").eq("competition_id", entityCompetition.id).order("id")) : [];
      const selected = selectedSeasonId ? seasonRows.find(s => String(s.id) === String(selectedSeasonId)) : null;
      return getCompetitionRegistry(slug, selected?.tournament_id || null);
    },
    enabled: !!slug,
    staleTime: 15000,
    refetchInterval: 30000,
  });
  const competition = canonicalCompetition || entityCompetition;

  useSEO(competition);

  const { data: officialReports = [] } = useQuery({
    queryKey: ["comp-site-reports", competition?.id],
    queryFn: () => safe(skor.entities.CompetitionReport.filter({ competition_id: competition.id, status: "published" }, "-published_at", 20), []),
    enabled: !!competition?.id,
  });

  const { data: reportDocs = [] } = useQuery({
    queryKey: ["competition-report-docs", competition?.id],
    enabled: !!competition?.id,
    staleTime: 300000,
    queryFn: () => listPublishedReports({ competitionId: competition.id, limit: 24 }).catch(() => []),
  });
  const { data: seasons = [] } = useQuery({
    queryKey: ["comp-site-seasons", competition?.id],
    queryFn: () => safe(skor.entities.Season.filter({ competition_id: competition.id }, "-start_date", 30), []),
    enabled: !!competition?.id,
  });

  const { data: competitionTournaments = [] } = useQuery({
    queryKey: ["comp-site-tournaments", competition?.id],
    queryFn: () => safe(skor.entities.Tournament.filter({ competition_id: competition.id }, "-start_date", 50), []),
    enabled: !!competition?.id,
    staleTime: 15000,
  });

  const { data: hallOfFame = [] } = useQuery({
    queryKey: ["comp-site-hof", competition?.id],
    queryFn: () => safe(skor.entities.CompetitionHallOfFame.filter({ competition_id: competition.id }, "-season_year", 200), []),
    enabled: !!competition?.id,
  });

  const tournamentIds = useMemo(() => [...new Set([
    ...competitionTournaments.map(t => t.id),
    ...seasons.map(s => s.tournament_id),
  ].filter(Boolean))], [competitionTournaments, seasons]);
  const requestedSeasonId = searchParams.get("season");
  const latestSeasonBase = useMemo(() => {
    const requested = requestedSeasonId ? seasons.find(s => String(s.id) === String(requestedSeasonId)) : null;
    return requested || selectCompetitionSeason(competition, seasons);
  }, [seasons, requestedSeasonId, competition?.current_season_id]);
  const latestTournament = useMemo(() => {
    if (latestSeasonBase?.tournament_id) {
      return competitionTournaments.find(t => String(t.id) === String(latestSeasonBase.tournament_id)) || null;
    }
    return competition?.current_tournament || getCurrentTournament(competitionTournaments);
  }, [competition?.current_tournament, competitionTournaments, latestSeasonBase?.tournament_id]);
  const latestSeason = useMemo(() => {
    if (!latestSeasonBase) return latestTournament || null;
    if (!latestTournament) return latestSeasonBase;
    return { ...latestTournament, ...latestSeasonBase, tournament_id: latestSeasonBase.tournament_id || latestTournament.id };
  }, [latestTournament, latestSeasonBase]);
  // Official awards entered by the organiser win over the older free-text awards field.
  const awardsTid = latestSeason?.tournament_id || latestTournament?.id;
  const { data: officialList = [] } = useQuery({ queryKey: ["tournament-awards", awardsTid], enabled: !!awardsTid, staleTime: 300000, queryFn: () => fetchTournamentAwards(awardsTid).catch(() => []) });
  const officialAwards = useMemo(() => {
    const legacy = parseOfficialAwards(latestTournament?.awards || latestSeason?.awards || "");
    const by = (k) => officialList.find((a) => a.award_key === k);
    const num = (a) => Number(String(a?.value_text || "").match(/\d+/)?.[0] || 0) || null;
    const boot = by("golden_boot"), glove = by("best_goalkeeper"), pot = by("player_of_tournament");
    return {
      goldenBoot: boot?.player_name || legacy.goldenBoot, goldenBootGoals: boot ? num(boot) : legacy.goldenBootGoals,
      goldenGlove: glove?.player_name || legacy.goldenGlove, cleanSheets: glove ? num(glove) : legacy.cleanSheets,
      playerOfTournament: pot?.player_name || legacy.playerOfTournament,
    };
  }, [officialList, latestTournament?.awards, latestSeason?.awards]);
  const isCompletedCompetition = COMPLETED_STATUSES.has(String(latestSeason?.status || "").toLowerCase()) || COMPLETED_STATUSES.has(String(latestTournament?.status || "").toLowerCase());
  useEffect(()=>{
    const champion=latestTournament?.champion_team_name||latestSeason?.champion_team_name;
    const tid=latestTournament?.id||latestSeason?.tournament_id;
    if(!isCompletedCompetition||!champion||!tid)return;
    const key=`skor:champion-reveal:${tid}:${champion}`;
    if(!sessionStorage.getItem(key)){setShowChampionReveal(true);sessionStorage.setItem(key,"1")}
  },[isCompletedCompetition,latestTournament?.id,latestTournament?.champion_team_name,latestSeason?.tournament_id,latestSeason?.champion_team_name]);

  const canonicalTournamentId = latestSeason?.tournament_id || latestTournament?.id || competition?.current_tournament_id || null;
  const canonicalStage = competition?.current_stage || null;
  const stageHistory = competition?.stage_history || [];

  const allMatches = useMemo(() => {
    if (competition?.__canonical_tournament_public) return competition.competition_matches || [];
    return [];
  }, [competition]);

  const allTeams = useMemo(() => {
    if (!competition?.__canonical_tournament_public) return [];
    // A public competition must render one canonical club/team once. Older cached
    // tournament bundles could contain the same participant from more than one
    // source (team, registration, group membership). Prefer canonical identity,
    // then fall back to normalized name so the public page never doubles a club.
    const rows = competition.competition_teams || [];
    const seen = new Set();
    return rows.filter((team) => {
      const id = team.club_id || team.canonical_club_id || team.sport_organization_id || team.id || team.team_id;
      const name = String(team.name || team.team_name || team.display_name || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const key = id ? `id:${id}` : `name:${name}`;
      if (!name && !id) return false;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [competition]);

  const allStandings = useMemo(() => {
    if (competition?.__canonical_tournament_public) return competition.competition_standings || [];
    return [];
  }, [competition]);

  const siteGroups = useMemo(() => competition?.competition_groups || [], [competition]);
  const siteGroupTeams = useMemo(() => competition?.competition_group_teams || [], [competition]);
  const stageType = String(canonicalStage?.stage_type || canonicalStage?.format || latestSeason?.format || latestSeason?.tournament_type || '').toLowerCase();
  const isGroupStage = stageType.includes('group');
  const isKnockoutStage = ['knockout','bracket','elimination','round_of_16','quarterfinal','semifinal','final'].some(x => stageType.includes(x));

  const allPlayers = useMemo(() => competition?.competition_players || [], [competition]);

  const currentTournamentId = canonicalTournamentId;

  const { data: ledgerPlayers = [] } = useQuery({
    queryKey: ['tournament-ledger-players', canonicalTournamentId],
    queryFn: () => getTournamentPlayerLedger(canonicalTournamentId),
    enabled: !!canonicalTournamentId,
  });
  const ledgerByProfile = new Map(ledgerPlayers.filter(p => p.profile_id).map(p => [p.profile_id, p]));
  const ledgerByRegistration = new Map(ledgerPlayers.filter(p => p.tournament_player_id).map(p => [p.tournament_player_id, p]));
  const shown = new Set();
  const currentTournamentPlayers = allPlayers.map(player => {
    const stats = ledgerByProfile.get(player.profile_id) || ledgerByRegistration.get(player.id);
    if (stats) shown.add(stats.id);
    return { ...player, goals: stats?.goals || 0, assists: stats?.assists || 0,
      appearances: stats?.appearances || 0, yellow_cards: stats?.yellow_cards || 0,
      red_cards: stats?.red_cards || 0, clean_sheets: stats?.clean_sheets || 0,
      motm_awards: stats?.motm_awards || 0, penalties: stats?.penalties_scored || 0 };
  }).concat(ledgerPlayers.filter(player => !shown.has(player.id) && player.profile_id).map(player => ({ ...player, public_slug: null })));
  const currentTournamentTeams = allTeams;

  const canonicalCurrentPlayers = currentTournamentPlayers;

  const { data: sponsors = [] } = useQuery({
    queryKey: ["comp-site-sponsors", canonicalTournamentId],
    queryFn: () => safe(getPublicTournamentSponsors(canonicalTournamentId), []),
    enabled: !!canonicalTournamentId,
  });

  const { data: posts = [] } = useQuery({
    queryKey: ["comp-site-news-all"],
    queryFn: () => safe(skor.entities.BlogPost.filter({ status: "Published" }, "-created_date", 30), []),
    enabled: !!competition?.id,
  });

  // Derived data
  const completedMatches = allMatches.filter(m => COMPLETED_STATUSES.has(String(m.status || '').toLowerCase()));
  const upcomingMatches = sortMatchesByDateTime(allMatches.filter(m => !COMPLETED_STATUSES.has(String(m.status || '').toLowerCase())));
  const recentResults = [...completedMatches].sort((a, b) => {
    const da = b.match_date || ""; const db = a.match_date || "";
    if (da !== db) return da > db ? 1 : -1;
    return (b.match_time || "") > (a.match_time || "") ? 1 : -1;
  });
  const totalGoals = completedMatches.reduce((s, m) => s + n(m.home_score) + n(m.away_score), 0);
  const latestTournamentMatches = latestSeason?.tournament_id ? allMatches.filter(m => m.tournament_id === latestSeason.tournament_id) : [];
  const latestCompletedMatches = latestTournamentMatches.filter(m => COMPLETED_STATUSES.has(String(m.status || "").toLowerCase()));
  const latestTournamentGoals = latestCompletedMatches.reduce((sum, m) => sum + n(m.home_score) + n(m.away_score), 0);
  const latestTournamentCleanSheets = latestCompletedMatches.reduce((sum, m) => sum + (n(m.home_score) === 0 ? 1 : 0) + (n(m.away_score) === 0 ? 1 : 0), 0);
  const latestTournamentTeams = currentTournamentTeams.length || new Set(latestTournamentMatches.flatMap(m => [m.home_team_id, m.away_team_id]).filter(Boolean)).size;
  const finalMatch = [...latestCompletedMatches].filter(m => String(m.round_name || "").toLowerCase() === "final").sort((a,b) => `${b.match_date||""}${b.match_time||""}`.localeCompare(`${a.match_date||""}${a.match_time||""}`))[0] || null;
  const conclusionType = (() => {
    const raw = String(latestTournament?.tournament_type || competition?.competition_type || competition?.type || "").toLowerCase();
    if (raw.includes("league")) return "league";
    if (raw.includes("multi") || raw.includes("games") || String(competition?.sport_mode || "").toLowerCase() === "multi_sport") return "multi_sport";
    return "cup";
  })();
  const finalTableTop = [...allStandings].sort((a,b) => n(a.rank_position || a.position) - n(b.rank_position || b.position) || n(b.points) - n(a.points)).slice(0,3);
  const championTeam = allTeams.find(t => t.id === latestSeason?.champion_team_id || t.name === latestSeason?.champion_team_name) || null;
  const runnerUpName = latestTournament?.runner_up_team_name || latestSeason?.runner_up_team_name || (finalMatch && latestSeason?.champion_team_name ? (finalMatch.home_team_name === latestSeason.champion_team_name ? finalMatch.away_team_name : finalMatch.home_team_name) : null);
  const latestTournamentHall = hallOfFame.filter(h => h.tournament_id === latestSeason?.tournament_id || h.season_id === latestSeason?.id);
  const goldenBootRecord = latestTournamentHall.find(h => h.record_type === "top_scorer");
  const goldenGloveRecord = latestTournamentHall.find(h => h.record_type === "best_goalkeeper");
  const playerOfTournamentRecord = latestTournamentHall.find(h => h.record_type === "mvp");
  const completedNavTabs = ["HOME", "FIXTURES", "RESULTS", "STANDINGS", "CLUBS", "PLAYERS", "RECORDS", "HALL OF FAME"];
  const navTabs = isCompletedCompetition ? completedNavTabs : TABS;
  const completedTabLabels = { HOME: "OVERVIEW", FIXTURES:"MATCHES", RESULTS: "RESULTS", STANDINGS:"STAGES", CLUBS:"CLUBS", PLAYERS: "STATISTICS", RECORDS: "RECORDS", "HALL OF FAME": "AWARDS" };
  const latestTournamentPlayers = canonicalCurrentPlayers;
  useEffect(() => { if (isCompletedCompetition && !completedNavTabs.includes(activeTab)) setActiveTab("HOME"); }, [isCompletedCompetition, activeTab]);
  const champions = hallOfFame.filter(h => h.record_type === "season_champion");
  const topScorers = [...canonicalCurrentPlayers].sort((a, b) => n(b.goals) - n(a.goals)).filter(p => n(p.goals) > 0).slice(0, 10);
  const liveMatch = allMatches.find(m => String(m.status || "").toLowerCase() === "live") || null;
  const nextMatch = liveMatch || upcomingMatches[0] || null;
  const motmLeaders = Object.entries(completedMatches.reduce((acc, m) => {
    const name = m.man_of_match_name;
    if (name) acc[name] = (acc[name] || 0) + 1;
    return acc;
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const disciplineLeaders = [...allPlayers]
    .filter(p => n(p.yellow_cards) + n(p.red_cards) > 0)
    .sort((a, b) => (n(b.yellow_cards) + n(b.red_cards) * 2) - (n(a.yellow_cards) + n(a.red_cards) * 2))
    .slice(0, 5);

  const compNews = useMemo(() => {
    const compName = (competition?.name || "").toLowerCase();
    return posts.filter(p =>
      p.competition_id === competition?.id ||
      (p.title || "").toLowerCase().includes(compName) ||
      (p.content || "").toLowerCase().includes(compName)
    ).slice(0, 9);
  }, [posts, competition]);

  // Is current user the organizer?
  const isOrganizer = useMemo(() => {
    if (!currentUser || !competition) return false;
    const email = (currentUser.email || "").toLowerCase().trim();
    const userId = currentUser.id || currentUser._id || "";
    return currentUser.role === "admin" ||
      currentUser.role === "super_admin" ||
      (userId && String(competition.created_by || "") === String(userId)) ||
      email === (competition.created_by || "").toLowerCase().trim() ||
      email === (competition.owner_email || "").toLowerCase().trim() ||
      email === (competition.organizer_email || "").toLowerCase().trim();
  }, [currentUser, competition]);

  if (isLoading) return (
    <div style={{ minHeight: "100vh", background: S.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 36, height: 36, border: `2px solid ${S.bdr}`, borderTopColor: S.ac, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
    </div>
  );

  if (!competition) return (
    <div style={{ minHeight: "100vh", background: S.bg, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 40, textAlign: "center" }}>
      <Trophy size={56} color={S.w3} style={{ marginBottom: 20 }} />
      <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 36, color: "#fff", marginBottom: 10 }}>Competition not found</h1>
      <p style={{ color: S.w4, fontSize: 14, marginBottom: 24 }}>Check the URL or browse all competitions.</p>
      <a href="/discover" style={{ background: S.ac, color: "#0D1117", borderRadius: 12, padding: "12px 28px", fontFamily: "Bebas Neue, sans-serif", fontSize: 16, letterSpacing: 2, textDecoration: "none", fontWeight: 700 }}>BROWSE COMPETITIONS</a>
    </div>
  );

  const accentColor = competition.accent_color || S.ac;

  // Fixture tab — which matches to show
  const baseFixtures = fixtureFilter === "upcoming" ? upcomingMatches
    : fixtureFilter === "completed" ? recentResults
    : allMatches;
  const fixturesToShow = baseFixtures.filter(m => {
    const groupOk = selectedGroup === "all" || String(m.group_name || "").toLowerCase() === selectedGroup.toLowerCase();
    const stageKey = String(m.stage_type || m.stage || m.round_name || "").toLowerCase();
    const stageOk = selectedStage === "all" || stageKey.includes(selectedStage.toLowerCase());
    return groupOk && stageOk;
  });
  const fixtureGroups = groupByRound(fixturesToShow);

  const championName=latestTournament?.champion_team_name||latestSeason?.champion_team_name;
  const championReveal = showChampionReveal && championName ? <div role="dialog" aria-modal="true" style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.86)",display:"grid",placeItems:"center",padding:20}} onClick={()=>setShowChampionReveal(false)}><div onClick={e=>e.stopPropagation()} style={{width:"min(560px,100%)",border:`1px solid ${accentColor}55`,borderRadius:28,background:"#0D1117",padding:"34px 24px",textAlign:"center",boxShadow:`0 0 80px ${accentColor}18`}}><Trophy size={54} color={accentColor} style={{margin:"0 auto 16px"}}/><p style={{fontSize:11,fontWeight:900,letterSpacing:".18em",color:accentColor}}>CHAMPIONS</p><h2 style={{fontFamily:"Bebas Neue, sans-serif",fontSize:"clamp(38px,8vw,64px)",color:"#fff",margin:"8px 0"}}>{championName}</h2><p style={{fontSize:13,color:S.w4}}>{latestTournament?.name||latestSeason?.name||competition?.name}</p><button onClick={()=>setShowChampionReveal(false)} style={{marginTop:24,background:accentColor,color:"#0D1117",border:0,borderRadius:12,padding:"12px 20px",fontWeight:900,cursor:"pointer"}}>View final record</button></div></div>:null;

  return (
    <div style={{ minHeight: "100vh", background: S.bg, color: "#fff", fontFamily: "DM Sans, sans-serif" }}>
      {championReveal}
      <style>{`
        @media (max-width: 700px) {
          .skor-completed-summary { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
          .skor-award-scroll { grid-template-columns: repeat(3, minmax(215px, 78vw)) !important; }
        }
      `}</style>

      {/* ── HERO ─────────────────────────────────────────────────────────────── */}
      <div style={{ position: "relative", overflow: "hidden", minHeight: 360 }}>
        {competition.banner_url && (
          <img src={competition.banner_url} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.25 }} />
        )}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom, rgba(13,17,23,0.7) 0%, rgba(13,17,23,0.97) 100%)" }} />
        <div style={{ position: "relative", maxWidth: 1100, margin: "0 auto", padding: "48px 20px 36px" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: S.acd, border: `1px solid ${S.acb}`, borderRadius: 999, padding: "4px 14px", marginBottom: 24 }}>
            <Globe size={11} color={accentColor} />
            <span style={{ fontSize: 10, fontWeight: 800, color: accentColor, letterSpacing: "0.12em" }}>COMPETITION MICROSITE · SKÔR AFRICA</span>
          </div>

          <div style={{ display: "flex", gap: 24, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 28 }}>
            {!isCompletedCompetition && <div style={{ width: 100, height: 100, borderRadius: 22, background: S.surf, border: `2px solid ${accentColor}40`, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0, boxShadow: `0 0 30px ${accentColor}20` }}>
              {competition.logo_url ? <img src={competition.logo_url} alt={competition.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Trophy size={44} color={accentColor} />}
            </div>}
            <div style={{ flex: 1, minWidth: 200 }}>
              <p style={{ fontSize: 11, fontWeight: 800, color: accentColor, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 6 }}>{isCompletedCompetition ? (conclusionType === "league" ? "SEASON COMPLETED" : conclusionType === "multi_sport" ? "GAMES COMPLETED" : "TOURNAMENT COMPLETED") : `${competition.sport} · Est. ${competition.founded_year || "—"}`}</p>
              <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: "clamp(40px, 8vw, 72px)", letterSpacing: 3, lineHeight: 1, marginBottom: 8 }}>{isCompletedCompetition ? (latestSeason?.name || competition.name) : competition.name}</h1>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                {!isCompletedCompetition && competition.location_city && <span style={{ fontSize: 13, color: S.w4 }}>📍 {competition.location_city}{competition.location_state ? `, ${competition.location_state}` : ""}</span>}
                {latestSeason && (
                  <span style={{ background: latestSeason.status === "Live" ? "rgba(220,38,38,0.2)" : S.acd, border: `1px solid ${latestSeason.status === "Live" ? "rgba(220,38,38,0.5)" : S.acb}`, color: latestSeason.status === "Live" ? "#f87171" : accentColor, borderRadius: 999, padding: "3px 10px", fontSize: 11, fontWeight: 800 }}>
                    {latestSeason.status === "Live" ? "🔴 LIVE" : latestSeason.status === "Open" ? "🟢 OPEN" : latestSeason.status}
                  </span>
                )}
              </div>
            </div>
          </div>

          {!isCompletedCompetition && (<>
          {/* Stats row */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 10, marginBottom: 28 }}>
            {[["Season", latestSeason?.name || "Current", "📅"], ["Played", latestCompletedMatches.length, "⚽"], ["Goals", latestTournamentGoals, "🥅"], ["Teams", latestTournamentTeams, "🛡️"], ["Players", canonicalCurrentPlayers.length, "👤"], ["Top Scorer", getTournamentTopScorer(canonicalCurrentPlayers)?.display_name || "—", "🏆"]].map(([label, value, emoji]) => (
              <div key={label} style={{ background: "rgba(255,255,255,0.05)", border: `1px solid ${S.bdr}`, borderRadius: 14, padding: "14px 10px", textAlign: "center" }}>
                <p style={{ fontSize: 20, marginBottom: 4 }}>{emoji}</p>
                <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 26, color: "#fff", lineHeight: 1 }}>{value}</p>
                <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", color: S.w3, textTransform: "uppercase", marginTop: 3 }}>{label}</p>
              </div>
            ))}
          </div>

          {/* Sponsor strip */}
          {sponsors.length > 0 && (
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 20 }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", color: S.w3, textTransform: "uppercase" }}>Partners</span>
              {sponsors.slice(0, 5).map(sp => (
                <SponsorSeen as="div" key={sp.id} sponsor={sp} placement="competition_site_strip" style={{ background: "rgba(255,255,255,0.08)", border: `1px solid ${S.bdr}`, borderRadius: 8, padding: "6px 12px" }}>
                  {sp.logo_url ? <img src={sp.logo_url} alt={sp.sponsor_name} style={{ height: 24, objectFit: "contain" }} /> : <span style={{ fontSize: 12, fontWeight: 700, color: S.w6 }}>{sp.sponsor_name}</span>}
                </SponsorSeen>
              ))}
            </div>
          )}
          </>)}

          {/* CTAs / Completed hero */}
          {isCompletedCompetition ? (
            <>
            <CompletedHeroCompact season={latestSeason} championTeam={championTeam} accentColor={accentColor} conclusionType={conclusionType} />
            <div style={{ display: "none" }}>
              <section style={{
                background: "linear-gradient(145deg, rgba(191,254,0,0.07), rgba(255,255,255,0.018) 48%, rgba(255,255,255,0.01))",
                border: `1px solid ${S.acb}`, borderRadius: 28, padding: "clamp(22px, 4vw, 38px)", overflow: "hidden", position: "relative"
              }}>
                <div style={{ position: "absolute", width: 280, height: 280, borderRadius: "50%", background: `${accentColor}0D`, filter: "blur(10px)", right: -120, top: -130, pointerEvents: "none" }} />
                <div style={{ position: "relative", textAlign: "center", maxWidth: 800, margin: "0 auto" }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 7, border: `1px solid ${S.acb}`, background: S.acd, borderRadius: 999, padding: "5px 12px", color: accentColor, fontSize: 9, fontWeight: 900, letterSpacing: "0.13em", marginBottom: 18 }}>
                    <Trophy size={12} /> COMPLETED
                  </div>
                  <p style={{ fontSize: 10, fontWeight: 900, color: S.w3, letterSpacing: "0.16em", marginBottom: 10 }}>CHAMPIONS</p>
                  <div style={{ width: 90, height: 90, margin: "0 auto 14px", borderRadius: 22, border: `1px solid ${S.acb}`, background: S.surf2, display: "grid", placeItems: "center", overflow: "hidden", boxShadow: `0 0 38px ${accentColor}18` }}>
                    {championTeam?.logo_url ? <img src={championTeam.logo_url} alt={latestSeason?.champion_team_name || "Champion"} style={{ width: "78%", height: "78%", objectFit: "contain" }} /> : <Trophy size={42} color={accentColor} />}
                  </div>
                  <h2 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: "clamp(34px, 6vw, 58px)", letterSpacing: 1.8, lineHeight: 1, margin: 0, color: "#fff" }}>{latestSeason?.champion_team_name || "Champion confirmed"}</h2>
                  <p style={{ fontSize: 11, color: S.w4, marginTop: 10 }}>{fmtDate(latestSeason?.start_date)} — {fmtDate(latestSeason?.end_date)}</p>

                  {finalMatch && (
                    <div style={{ maxWidth: 620, margin: "24px auto 0", paddingTop: 19, borderTop: `1px solid ${S.bdr}`, display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 16, alignItems: "center" }}>
                      <div style={{ textAlign: "right", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}><p style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{finalMatch.home_team_name}</p><TeamCrest id={finalMatch.home_team_id} name={finalMatch.home_team_name} size={32} /></div>
                      <div>
                        <p style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.13em", color: S.w3, marginBottom: 4 }}>FINAL</p>
                        <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 34, letterSpacing: 2, color: accentColor, lineHeight: 1 }}>{finalMatch.home_score} - {finalMatch.away_score}</p>
                      </div>
                      <div style={{ textAlign: "left", display: "flex", alignItems: "center", gap: 8 }}><TeamCrest id={finalMatch.away_team_id} name={finalMatch.away_team_name} size={32} /><p style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{finalMatch.away_team_name}</p></div>
                    </div>
                  )}
                  {conclusionType === "cup" && runnerUpName && <p style={{ marginTop: 10, fontSize: 10, color: S.w3 }}>Runner-up: <span style={{ color: S.w6 }}>{runnerUpName}</span></p>}
                  {conclusionType === "league" && finalTableTop.length > 0 && (
                    <div style={{maxWidth:620,margin:"24px auto 0",paddingTop:18,borderTop:`1px solid ${S.bdr}`}}>
                      <p style={{fontSize:9,fontWeight:900,letterSpacing:".13em",color:S.w3,marginBottom:10}}>FINAL TABLE</p>
                      <div style={{display:"grid",gap:7}}>{finalTableTop.map((row,index)=><div key={row.id || row.team_id || index} style={{display:"grid",gridTemplateColumns:"28px 1fr repeat(3,auto)",gap:12,alignItems:"center",padding:"9px 10px",borderRadius:10,background:index===0?S.acd:"rgba(255,255,255,.025)",fontSize:11}}><strong style={{color:index===0?accentColor:S.w4}}>{index+1}</strong><span style={{textAlign:"left",fontWeight:800}}>{row.team_name || "Team"}</span><span>{n(row.played || row.matches_played)} P</span><span>{n(row.goal_difference || row.gd) >= 0 ? "+" : ""}{n(row.goal_difference || row.gd)} GD</span><strong style={{color:index===0?accentColor:"#fff"}}>{n(row.points)} PTS</strong></div>)}</div>
                    </div>
                  )}
                  {conclusionType === "multi_sport" && (
                    <p style={{marginTop:18,fontSize:11,color:S.w4}}>This completed edition now opens as a permanent games archive. Medal tables, sport winners and institution honours remain available through the competition record.</p>
                  )}
                </div>
              </section>

              <div className="skor-completed-summary" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
                {[
                  ["Matches", latestCompletedMatches.length],
                  ["Goals", latestTournamentGoals],
                  ["Teams", latestTournamentTeams || allTeams.length],
                  ["Clean sheets", latestTournamentCleanSheets],
                ].map(([label,value]) => (
                  <div key={label} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 15, padding: "14px 12px", textAlign: "center" }}>
                    <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, color: label === "Clean sheets" ? accentColor : "#fff", lineHeight: 1 }}>{value}</p>
                    <p style={{ fontSize: 8, fontWeight: 900, letterSpacing: "0.11em", color: S.w3, textTransform: "uppercase", marginTop: 5 }}>{label}</p>
                  </div>
                ))}
              </div>

              <div className="skor-award-scroll" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, overflowX: "auto", scrollSnapType: "x mandatory", paddingBottom: 2 }}>
                {[
                  ["GOLDEN BOOT", officialAwards.goldenBoot || goldenBootRecord?.player_name || latestSeason?.top_scorer_name, officialAwards.goldenBootGoals || goldenBootRecord?.value, goldenBootRecord?.team_name || goldenBootRecord?.club_name, "GOALS"],
                  ["GOLDEN GLOVE", officialAwards.goldenGlove || goldenGloveRecord?.player_name, officialAwards.cleanSheets || goldenGloveRecord?.value, goldenGloveRecord?.team_name || goldenGloveRecord?.club_name, "CLEAN SHEETS"],
                  ["PLAYER OF THE TOURNAMENT", officialAwards.playerOfTournament || playerOfTournamentRecord?.player_name, null, playerOfTournamentRecord?.team_name || playerOfTournamentRecord?.club_name, null],
                ].filter(([,name]) => name).map(([label,name,value,team,suffix]) => (
                  <button key={label} onClick={() => setActiveTab("HALL OF FAME")} style={{ minWidth: 215, scrollSnapAlign: "start", background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 17, padding: "16px", textAlign: "left", cursor: "pointer", color: "inherit" }}>
                    <p style={{ fontSize: 8, fontWeight: 900, letterSpacing: "0.12em", color: S.w3 }}>{label}</p>
                    <p style={{ fontSize: 15, fontWeight: 800, color: "#fff", marginTop: 7, lineHeight: 1.25 }}>{name}</p>
                    {team && <p style={{ fontSize: 10, color: S.w4, marginTop: 4 }}>{team}</p>}
                    {value && <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 20, color: accentColor, marginTop: 10 }}>{value} {suffix}</p>}
                  </button>
                ))}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button onClick={() => setActiveTab("HOME")} style={{ background: accentColor, color: "#0D1117", border: "none", borderRadius: 11, padding: "10px 16px", fontSize: 11, fontWeight: 900, cursor: "pointer" }}>OVERVIEW</button>
                  <button onClick={() => setActiveTab("RESULTS")} style={{ background: "rgba(255,255,255,.05)", color: "#fff", border: `1px solid ${S.bdr}`, borderRadius: 11, padding: "10px 16px", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>RESULTS</button>
                </div>
                <button onClick={()=>{const next=new URLSearchParams(searchParams);next.set("season",latestSeason?.id||"");setSearchParams(next);window.scrollTo({top:0,behavior:"smooth"})}} style={{ color: S.w6, background:"transparent", border: `1px solid ${S.bdr}`, borderRadius: 11, padding: "10px 15px", fontSize: 10, fontWeight: 800, cursor:"pointer" }}>VIEW SEASON RECORD →</button>
              </div>
            </div>
            </>
          ) : (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <button onClick={() => setActiveTab("REGISTRATION")} style={{ background: accentColor, color: "#0D1117", border: "none", borderRadius: 12, padding: "12px 24px", fontFamily: "Bebas Neue, sans-serif", fontSize: 16, letterSpacing: 2, cursor: "pointer", fontWeight: 700 }}>REGISTER NOW</button>
            <button onClick={() => setActiveTab("FIXTURES")} style={{ background: "rgba(255,255,255,0.08)", color: "#fff", border: `1px solid ${S.bdr2}`, borderRadius: 12, padding: "12px 24px", fontFamily: "Bebas Neue, sans-serif", fontSize: 16, letterSpacing: 2, cursor: "pointer" }}>FIXTURES</button>
            <button onClick={() => setActiveTab("STANDINGS")} style={{ background: "rgba(255,255,255,0.08)", color: "#fff", border: `1px solid ${S.bdr}`, borderRadius: 12, padding: "12px 24px", fontFamily: "Bebas Neue, sans-serif", fontSize: 16, letterSpacing: 2, cursor: "pointer" }}>STANDINGS</button>
            <CompetitionFollowControl competitionId={competition.id} tournamentId={latestSeason?.tournament_id} user={currentUser} />
          </div>
          )}
        </div>
      </div>

      {/* ── NAVIGATION ───────────────────────────────────────────────────────── */}
      <div style={{ borderBottom: `1px solid ${S.bdr}`, background: S.surf, position: "sticky", top: 0, zIndex: 50 }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", alignItems:"center", gap:8, padding: "0 16px" }}>
          <div style={{display:"flex",overflowX:"auto",flex:1}}>
          {navTabs.map(tab => (
            <button key={tab} onClick={() => selectTab(tab)} style={{ background: "none", border: "none", padding: "14px 18px", cursor: "pointer", fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", whiteSpace: "nowrap", color: activeTab === tab ? accentColor : S.w4, borderBottom: `2px solid ${activeTab === tab ? accentColor : "transparent"}`, transition: "all 0.15s" }}>{isCompletedCompetition ? completedTabLabels[tab] : tab}</button>
          ))}
          </div>
          {seasons.length > 1 && <select aria-label="Competition season" value={latestSeason?.id||""} onChange={e=>{const next=new URLSearchParams(searchParams);next.set("season",e.target.value);setSearchParams(next)}} style={{maxWidth:190,background:"#0D1117",border:`1px solid ${S.bdr}`,color:"#fff",borderRadius:9,padding:"7px 9px",fontSize:10,fontWeight:800}}>{seasons.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        </div>
      </div>

      {/* ── MAIN CONTENT ─────────────────────────────────────────────────────── */}
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 16px 80px" }}>

            <CommercialSponsorSlot placementKey="competition_hero" competitionId={competition.id} seasonId={latestSeasonBase?.id || null} tournamentId={latestSeason?.tournament_id || null} className="mb-5" />

        {/* ── HOME ─────────────────────────────────────────────────────── */}
        {activeTab === "HOME" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <CommercialSponsorSlot placementKey="competition_overview_inline" competitionId={competition.id} seasonId={latestSeasonBase?.id || null} tournamentId={latestSeason?.tournament_id || null} className="mb-5" />
            <MediaGallery competitionId={competition.id} title={`${competition.name} media`} />
            {!isCompletedCompetition && nextMatch && (
              <CompetitionMatchSpotlight match={nextMatch} competition={competition} accentColor={accentColor} />
            )}

            {isCompletedCompetition && <CompletedSeasonOverview
              competition={competition}
              season={latestSeason}
              conclusionType={conclusionType}
              championTeam={championTeam}
              runnerUpName={runnerUpName}
              finalMatch={finalMatch}
              standings={allStandings}
              matches={latestCompletedMatches}
              players={topScorers}
              news={compNews}
              awards={{ goldenBoot: officialAwards.goldenBoot || goldenBootRecord?.player_name || latestSeason?.top_scorer_name, goldenBootValue: officialAwards.goldenBootGoals || goldenBootRecord?.value, goldenGlove: officialAwards.goldenGlove || goldenGloveRecord?.player_name, goldenGloveValue: officialAwards.cleanSheets || goldenGloveRecord?.value, mvp: officialAwards.playerOfTournament || playerOfTournamentRecord?.player_name }}
              accentColor={accentColor}
              onTab={setActiveTab}
            />}

            {!isCompletedCompetition && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20 }}>
              <FanPulseCard title="PLAYER OF THE MATCH LEADERS" icon={<Star size={17} />} accentColor={accentColor}>
                {motmLeaders.length === 0 ? <EmptyMsg>No MOTM awards published yet</EmptyMsg> : motmLeaders.map(([name, count], i) => (
                  <div key={name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${S.bdr}` }}>
                    <span style={{ width: 24, fontFamily: "Bebas Neue, sans-serif", color: i < 3 ? accentColor : S.w4, fontSize: 18 }}>{i + 1}</span>
                    <div style={{ flex: 1, minWidth: 0 }}><p style={{ color: "#fff", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</p><p style={{ color: S.w4, fontSize: 10 }}>Match awards</p></div>
                    <span style={{ color: accentColor, fontFamily: "Bebas Neue, sans-serif", fontSize: 22 }}>{count}</span>
                  </div>
                ))}
              </FanPulseCard>
              <FanPulseCard title="DISCIPLINE WATCH" icon={<Swords size={17} />} accentColor={accentColor}>
                {disciplineLeaders.length === 0 ? <EmptyMsg>No cards recorded yet</EmptyMsg> : disciplineLeaders.map((p, i) => (
                  <div key={p.id || p.display_name || i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${S.bdr}` }}>
                    <span style={{ width: 24, fontFamily: "Bebas Neue, sans-serif", color: i < 3 ? "#ffd84d" : S.w4, fontSize: 18 }}>{i + 1}</span>
                    <div style={{ flex: 1, minWidth: 0 }}><p style={{ color: "#fff", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.display_name}</p><p style={{ color: S.w4, fontSize: 10 }}>{p.position || "Player"}</p></div>
                    <span style={{ color: "#ffd84d", fontSize: 11, fontWeight: 800 }}>🟨 {n(p.yellow_cards)}</span><span style={{ color: "#ff5d70", fontSize: 11, fontWeight: 800 }}>🟥 {n(p.red_cards)}</span>
                  </div>
                ))}
              </FanPulseCard>
            </div>}
            {!isCompletedCompetition && champions[0] && (
              <div style={{ background: "rgba(255,215,0,0.06)", border: "1px solid rgba(255,215,0,0.2)", borderRadius: 18, padding: "20px 24px", display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
                <span style={{ fontSize: 48 }}>🏆</span>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", color: "rgba(255,215,0,0.7)", textTransform: "uppercase", marginBottom: 4 }}>{champions[0].season_name || `Season ${champions[0].season_year}`} Champions</p>
                  <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 34, color: "#fff", letterSpacing: 1, lineHeight: 1 }}>{champions[0].club_name || "—"}</p>
                </div>
                <button onClick={() => setActiveTab("HALL OF FAME")} style={{ background: "rgba(255,215,0,0.15)", border: "1px solid rgba(255,215,0,0.3)", color: S.gold, borderRadius: 10, padding: "8px 16px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Hall of Fame →</button>
              </div>
            )}

            {!isCompletedCompetition && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
              {!isCompletedCompetition && <SurfCard title="UPCOMING FIXTURES" icon="📅" onMore={() => setActiveTab("FIXTURES")}>
                {upcomingMatches.slice(0, 4).length === 0 ? <EmptyMsg>No upcoming fixtures</EmptyMsg> : upcomingMatches.slice(0, 4).map((m, i) => <MatchRow key={m.id || i} match={m} />)}
              </SurfCard>}
              <SurfCard title="RECENT RESULTS" icon="⚽" onMore={() => setActiveTab("RESULTS")}>
                {(isCompletedCompetition ? latestCompletedMatches : recentResults).slice(0, 4).length === 0 ? <EmptyMsg>No results yet</EmptyMsg> : (isCompletedCompetition ? latestCompletedMatches : recentResults).slice(0, 4).map((m, i) => <ResultRow key={m.id || i} match={m} />)}
              </SurfCard>
            </div>}

            {!isCompletedCompetition && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
              {!isCompletedCompetition && <SurfCard title="STANDINGS" icon="📊" onMore={() => setActiveTab("STANDINGS")}>
                {allStandings.slice(0, 5).length === 0 ? <EmptyMsg>No standings yet</EmptyMsg> : [...allStandings].sort((a, b) => n(b.points) - n(a.points)).slice(0, 5).map((s, i) => (
                  <div key={s.id || i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${S.bdr}` }}>
                    <span style={{ width: 20, fontFamily: "Bebas Neue, sans-serif", fontSize: 14, color: i < 3 ? accentColor : S.w4 }}>{i + 1}</span>
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.team_name}</span>
                    <span style={{ fontSize: 12, color: S.w4 }}>{s.played}G</span>
                    <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: accentColor }}>{s.points}</span>
                  </div>
                ))}
              </SurfCard>}
              <SurfCard title="TOP SCORERS" icon="🥅" onMore={() => setActiveTab("PLAYERS")}>
                {topScorers.slice(0, 5).length === 0 ? <EmptyMsg>No scorer data yet</EmptyMsg> : topScorers.slice(0, 5).map((p, i) => (
                  <div key={p.id || i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${S.bdr}` }}>
                    <span style={{ width: 20, fontFamily: "Bebas Neue, sans-serif", fontSize: 14, color: i < 3 ? accentColor : S.w4 }}>{i + 1}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.display_name}</p>
                      <p style={{ fontSize: 10, color: S.w4 }}>{p.position || "Player"}</p>
                    </div>
                    <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: accentColor }}>{n(p.goals)}⚽</span>
                  </div>
                ))}
              </SurfCard>
            </div>}

            {!isCompletedCompetition && <SurfCard title="ABOUT">
              <p style={{ fontSize: 14, color: S.w6, lineHeight: 1.8 }}>
                {competition.description || `${competition.name} is a ${competition.sport} competition hosted on SKÔR Africa.`}
              </p>
              {competition.rules && (
                <div style={{ marginTop: 14, background: S.surf2, borderRadius: 10, padding: 14 }}>
                  <p style={{ fontSize: 11, fontWeight: 800, color: accentColor, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>Rules &amp; Regulations</p>
                  <p style={{ fontSize: 13, color: S.w6, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{competition.rules}</p>
                </div>
              )}
            </SurfCard>}


            {latestSeasonBase?.id && <CommercialSponsorSlot placementKey="season_overview_inline" competitionId={competition.id} seasonId={latestSeasonBase.id} tournamentId={latestSeason?.tournament_id || null} className="mb-5" />}

            {/* Sponsorship ecosystem */}
            {!isCompletedCompetition && tournamentIds[0] && (
              <CommercialSponsorRail
                tournamentId={tournamentIds[0]}
                competitionId={competition.id}
                placement="competition-site"
              />
            )}

            {!isCompletedCompetition && compNews.length > 0 && (
              <SurfCard title="LATEST NEWS" icon="📰" onMore={() => setActiveTab("NEWS")}>
                {compNews.slice(0, 3).map(post => (
                  <a key={post.id} href={`/blog/${post.slug || post.id}`} style={{ display: "flex", gap: 12, textDecoration: "none", padding: "10px 0", borderBottom: `1px solid ${S.bdr}` }}>
                    {post.cover_image && <img src={post.cover_image} alt="" style={{ width: 60, height: 44, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />}
                    <div>
                      <p style={{ fontSize: 10, fontWeight: 800, color: accentColor, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 3 }}>{post.category || "News"}</p>
                      <p style={{ fontSize: 13, fontWeight: 600, color: "#fff", lineHeight: 1.4 }}>{post.title}</p>
                    </div>
                  </a>
                ))}
              </SurfCard>
            )}
          </div>
        )}

        {/* ── FIXTURES ─────────────────────────────────────────────────── */}
        {activeTab === "FIXTURES" && (
          <div>
            <CommercialSponsorSlot placementKey="competition_fixtures_inline" competitionId={competition.id} seasonId={latestSeasonBase?.id || null} tournamentId={latestSeason?.tournament_id || null} className="mb-5" />
            {/* Filter tabs */}
            <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
              {[["all", "All Matches"], ["upcoming", "Upcoming"], ["completed", "Results"]].map(([val, label]) => (
                <button key={val} onClick={() => setFixtureFilter(val)}
                  style={{ background: fixtureFilter === val ? accentColor : S.surf, color: fixtureFilter === val ? "#0D1117" : S.w6, border: `1px solid ${fixtureFilter === val ? accentColor : S.bdr}`, borderRadius: 999, padding: "7px 16px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                  {label}
                </button>
              ))}
              <span style={{ marginLeft: "auto", fontSize: 12, color: S.w4, alignSelf: "center" }}>{fixturesToShow.length} match{fixturesToShow.length !== 1 ? "es" : ""}</span>
            </div>

            {fixtureGroups.length === 0 ? (
              <EmptyCard icon="📅" title="No fixtures yet" sub="Fixtures will appear here once scheduled." />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                {fixtureGroups.map(([roundName, roundMatches]) => (
                  <RoundGroup key={roundName} roundName={roundName} matches={roundMatches} accentColor={accentColor} poster={{ name: competition.name, logo: competition.logo_url, accent: competition.accent_color }} />
                ))}
              </div>
            )}

            {/* Media tools CTA */}
            <div style={{ marginTop: 24, background: S.surf2, borderRadius: 12, padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <p style={{ fontSize: 13, color: S.w6 }}>📸 Create fixture graphics, result cards & shareable posters</p>
              <button onClick={() => selectTab("GRAPHICS")}
                style={{ background: accentColor, color: "#0D1117", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>
                Open Media Tools →
              </button>
            </div>
          </div>
        )}

        {/* ── RESULTS ──────────────────────────────────────────────────── */}
        {activeTab === "RESULTS" && (
          <div>
            {recentResults.length === 0 ? <EmptyCard icon="⚽" title="No results yet" sub="Results will appear once matches are completed." /> : (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                {groupByRound(recentResults).map(([roundName, roundMatches]) => (
                  <RoundGroup key={roundName} roundName={roundName} matches={roundMatches} accentColor={accentColor} showScore poster={{ name: competition.name, logo: competition.logo_url, accent: competition.accent_color }} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── STANDINGS ────────────────────────────────────────────────── */}
        {activeTab === "STANDINGS" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <CommercialSponsorSlot placementKey="competition_standings_inline" competitionId={competition.id} seasonId={latestSeasonBase?.id || null} tournamentId={latestSeason?.tournament_id || null} />
            {competitionTournaments.length > 1 && (
              <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                <span style={{fontSize:11,fontWeight:800,color:S.w4,textTransform:"uppercase",letterSpacing:".1em"}}>Season</span>
                <select value={latestSeason?.id || ""} onChange={e=>{const next=new URLSearchParams(searchParams);next.set("season",e.target.value);setSearchParams(next)}} style={{background:S.surf,border:`1px solid ${S.bdr}`,color:"#fff",borderRadius:10,padding:"9px 12px",fontSize:12,fontWeight:700}}>
                  {seasons.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            )}
            {latestSeason && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: S.w4, textTransform: "uppercase", letterSpacing: "0.1em" }}>Current Season:</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: accentColor }}>{latestSeason.name}</span>
              </div>
            )}
            <StandingSection
              isGroupStage={isGroupStage}
              isKnockoutStage={isKnockoutStage}
              currentStage={canonicalStage}
              matches={allMatches}
              siteGroups={siteGroups}
              siteGroupTeams={siteGroupTeams}
              allStandings={allStandings}
              accentColor={accentColor}
              stageHistory={stageHistory}
              qualifiersPerGroup={Number(canonicalStage?.qualifiers_per_group || canonicalStage?.teams_advance || 0)}
            />
            {/* Media tools CTA */}
            <div style={{ marginTop: 16, background: S.surf2, borderRadius: 12, padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <p style={{ fontSize: 13, color: S.w6 }}>📊 Generate & share standings graphics</p>
              <button onClick={() => selectTab("GRAPHICS")}
                style={{ background: accentColor, color: "#0D1117", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>
                Open Media Tools →
              </button>
            </div>
          </div>
        )}

        {/* ── CLUBS ────────────────────────────────────────────────────── */}
        {activeTab === "CLUBS" && (
          <div>
            <p style={{ fontSize: 10, fontWeight: 800, color: S.w4, textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 16 }}>{allTeams.length} CLUBS</p>
            {allTeams.length === 0 ? <EmptyCard icon="🛡️" title="No clubs yet" sub="Registration opens soon." /> : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 14 }}>
                {allTeams.map(team => (
                  <Link to={`/club/${team.slug || team.club_slug || team.club_id || team.id}`} key={team.id} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 18, textAlign: "center", textDecoration: "none", display: "block" }}>
                    <div style={{ width: 60, height: 60, borderRadius: "50%", background: S.surf2, border: `2px solid ${S.bdr2}`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px", overflow: "hidden" }}>
                      {team.logo_url ? <img src={team.logo_url} alt={team.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Shield size={24} color={S.w4} />}
                    </div>
                    <p style={{ fontWeight: 700, fontSize: 14, color: "#fff", marginBottom: 4 }}>{team.name}</p>
                    {team.captain_name && <p style={{ fontSize: 11, color: S.w4 }}>Captain: {team.captain_name}</p>}
                    {team.registration_status && (
                      <span style={{ display: "inline-block", marginTop: 8, background: team.registration_status === "Paid" ? "rgba(34,197,94,0.15)" : S.acd, border: `1px solid ${team.registration_status === "Paid" ? "rgba(34,197,94,0.3)" : S.acb}`, color: team.registration_status === "Paid" ? "#4ade80" : accentColor, borderRadius: 999, padding: "2px 10px", fontSize: 10, fontWeight: 700 }}>
                        {team.registration_status}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── PLAYERS ──────────────────────────────────────────────────── */}
        {activeTab === "PLAYERS" && (
          <CompPlayersSection
            enrichedPlayers={canonicalCurrentPlayers}
            allPlayers={isCompletedCompetition ? allPlayers.filter(p => p.tournament_id === latestSeason?.tournament_id) : allPlayers}
            allMatches={isCompletedCompetition ? latestTournamentMatches : allMatches}
            accentColor={accentColor}
            S={S}
            n={n}
          />
        )}

        {/* ── RECORDS ─────────────────────────────────────────────────── */}
        {activeTab === "RECORDS" && (
          <CompetitionRecords competition={competition} season={latestSeason} matches={allMatches} players={canonicalCurrentPlayers} teams={allTeams} accentColor={accentColor} />
        )}

        {/* ── HALL OF FAME ─────────────────────────────────────────────── */}
        {activeTab === "HALL OF FAME" && (
          <div>
            {isCompletedCompetition ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <p style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.14em", color: accentColor }}>OFFICIAL HONOURS</p>
                  <h2 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 34, letterSpacing: 1.5, marginTop: 4 }}>{latestSeason?.name || competition.name}</h2>
                  <p style={{ fontSize: 11, color: S.w4, marginTop: 4 }}>{fmtDate(latestSeason?.start_date)} — {fmtDate(latestSeason?.end_date)}</p>
                </div>
                <div className="skor-award-scroll" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, overflowX: "auto" }}>
                  {[
                    ["Golden Boot", officialAwards.goldenBoot || goldenBootRecord?.player_name, goldenBootRecord?.team_name || goldenBootRecord?.club_name, officialAwards.goldenBootGoals || goldenBootRecord?.value, "goals"],
                    ["Golden Glove", officialAwards.goldenGlove || goldenGloveRecord?.player_name, goldenGloveRecord?.team_name || goldenGloveRecord?.club_name, officialAwards.cleanSheets || goldenGloveRecord?.value, "clean sheets"],
                    ["Player of the Tournament", officialAwards.playerOfTournament || playerOfTournamentRecord?.player_name, playerOfTournamentRecord?.team_name || playerOfTournamentRecord?.club_name, null, null],
                  ].filter(([,name]) => name).map(([title,name,team,value,suffix]) => (
                    <div key={title} style={{ minWidth: 220, background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 18, padding: 18 }}>
                      <p style={{ fontSize: 9, fontWeight: 900, color: S.w3, letterSpacing: "0.12em", textTransform: "uppercase" }}>{title}</p>
                      <p style={{ fontSize: 18, fontWeight: 800, color: "#fff", marginTop: 10, lineHeight: 1.25 }}>{name}</p>
                      {team && <p style={{ fontSize: 11, color: S.w4, marginTop: 5 }}>{team}</p>}
                      {value && <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 24, color: accentColor, marginTop: 14 }}>{value} {suffix}</p>}
                    </div>
                  ))}
                </div>
                <div style={{ background: "rgba(255,215,0,.045)", border: "1px solid rgba(255,215,0,.14)", borderRadius: 18, padding: 18, display: "flex", alignItems: "center", gap: 14 }}>
                  <Trophy size={30} color={S.gold} />
                  <div><p style={{ fontSize: 9, color: "rgba(255,215,0,.7)", fontWeight: 900, letterSpacing: ".12em" }}>CHAMPIONS</p><p style={{ fontSize: 17, fontWeight: 800, marginTop: 3 }}>{latestSeason?.champion_team_name || "—"}</p></div>
                </div>
              </div>
            ) : (<>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
              {Object.entries(HOF_TYPES).map(([type, { label, emoji }]) => {
                const count = hallOfFame.filter(h => h.record_type === type).length;
                return (
                  <button key={type} onClick={() => setHofType(type)} style={{ background: hofType === type ? accentColor : S.surf, color: hofType === type ? "#0D1117" : S.w6, border: `1px solid ${hofType === type ? accentColor : S.bdr}`, borderRadius: 999, padding: "7px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                    {emoji} {label} {count > 0 ? `(${count})` : ""}
                  </button>
                );
              })}
            </div>
            {(() => {
              const records = hallOfFame.filter(h => h.record_type === hofType).sort((a, b) => (b.season_year || 0) - (a.season_year || 0));
              return records.length === 0 ? <EmptyCard icon={HOF_TYPES[hofType]?.emoji || "🏆"} title="No records yet" sub="Hall of Fame updates after each season is archived." /> : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {records.map((h, i) => (
                    <div key={h.id || i} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14, padding: "16px 20px", display: "flex", alignItems: "center", gap: 16 }}>
                      <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, color: i === 0 ? S.gold : S.w3, width: 32 }}>{i + 1}</span>
                      <div style={{ flex: 1 }}>
                        <p style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>{hofType === "season_champion" || hofType === "runner_up" || hofType === "fair_play" ? (h.team_name || h.club_name || "—") : (h.player_name || h.team_name || h.club_name || "—")}</p>
                        <p style={{ fontSize: 12, color: S.w4 }}>{h.season_name || `Season ${h.season_year}`}{h.value ? ` · ${h.value}${hofType === "top_scorer" ? " goals" : hofType === "best_goalkeeper" ? " clean sheets" : ""}` : ""}</p>
                        <p style={{ fontSize: 10, color: S.w3, marginTop: 3 }}>{h.season_start_date || h.season_end_date ? `${fmtDate(h.season_start_date)} — ${fmtDate(h.season_end_date)}` : h.season_year ? `Season ${h.season_year}` : ""}</p>
                      </div>
                      <span style={{ fontSize: 28 }}>{HOF_TYPES[hofType]?.emoji}</span>
                    </div>
                  ))}
                </div>
              );
            })()}
            </>)}
          </div>
        )}

        {/* ── GRAPHICS ─────────────────────────────────────────────────── */}
        {activeTab === "GRAPHICS" && (
          <div>
            <div style={{ marginBottom: 20 }}>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 22, letterSpacing: 2, color: "#fff", marginBottom: 4 }}>MEDIA TOOLS & GRAPHICS</p>
              <p style={{ fontSize: 13, color: S.w4 }}>Generate, download and share fixture cards, result sharecards, standings snapshots and matchday posters.</p>
            </div>
            <React.Suspense fallback={<p style={{ fontSize: 13, color: S.w4 }}>Loading graphics tools…</p>}><CompetitionSiteGraphics
              competition={competition}
              matches={allMatches}
              standings={allStandings}
              teams={allTeams}
              groups={siteGroups}
              groupTeams={siteGroupTeams}
              accentColor={accentColor}
            /></React.Suspense>
          </div>
        )}

        {/* ── SEASONS ──────────────────────────────────────────────────── */}
        {activeTab === "SEASONS" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {seasons.length === 0 ? <EmptyCard icon="📅" title="No seasons yet" sub="First season will appear here once created." /> : seasons.map(s => {
              const champion = hallOfFame.find(h => h.season_id === s.id && h.record_type === "season_champion");
              const runnerUp = hallOfFame.find(h => h.season_id === s.id && h.record_type === "runner_up");
              const scorer = hallOfFame.find(h => h.season_id === s.id && h.record_type === "top_scorer");
              return (
                <div key={s.id} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: "20px 24px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
                    <div>
                      <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 26, color: "#fff", letterSpacing: 1 }}>{s.name || `Season ${s.year}`}</p>
                      <p style={{ fontSize: 12, color: S.w4 }}>{s.tournament_type || "—"} · {s.status}{s.start_date ? ` · ${fmtDate(s.start_date)}` : ""}{s.end_date ? ` — ${fmtDate(s.end_date)}` : ""}</p>
                    </div>
                    {s.tournament_id && <a href={publicSeasonPath(s)} style={{ background: S.acd, border: `1px solid ${S.acb}`, borderRadius: 10, padding: "8px 14px", fontSize: 12, fontWeight: 700, color: accentColor, textDecoration: "none" }}>View Season →</a>}
                  </div>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {champion && <AwardPill emoji="🏆" label="Champions" value={champion.club_name || "—"} />}
                    {runnerUp && <AwardPill emoji="🥈" label="Runners Up" value={runnerUp.club_name || "—"} />}
                    {scorer && <AwardPill emoji="⚽" label="Top Scorer" value={`${scorer.player_name || "—"} (${scorer.value || 0})`} />}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── NEWS ─────────────────────────────────────────────────────── */}
        {activeTab === "NEWS" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {compNews.length === 0 ? <EmptyCard icon="📰" title="No news yet" sub="Articles about this competition will appear here." /> : compNews.map(post => (
              <a key={post.id} href={`/blog/${post.slug || post.id}`} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden", textDecoration: "none", display: "block" }}>
                {post.cover_image && <img src={post.cover_image} alt={post.title} style={{ width: "100%", height: 180, objectFit: "cover" }} />}
                <div style={{ padding: 18 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 10, fontWeight: 800, color: accentColor, textTransform: "uppercase", letterSpacing: "0.1em" }}>{post.category || "News"}</span>
                    <span style={{ fontSize: 11, color: S.w4 }}>{fmtDate(post.created_date)}</span>
                  </div>
                  <p style={{ fontSize: 18, fontWeight: 700, color: "#fff", marginBottom: 6, lineHeight: 1.4 }}>{post.title}</p>
                  {post.excerpt && <p style={{ fontSize: 13, color: S.w4, lineHeight: 1.6 }}>{post.excerpt}</p>}
                </div>
              </a>
            ))}
          </div>
        )}

        {/* ── REGISTRATION ─────────────────────────────────────────────── */}
        {activeTab === "REPORT" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {reportDocs.length > 0 && <>
              <SectionTitle>REPORTS TO READ AND DOWNLOAD</SectionTitle>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 14 }}>
                {reportDocs.map(r => <ReportCard key={r.id} report={r} hideCompetition />)}
              </div>
            </>}
            <SectionTitle>OFFICIAL REPORT ARCHIVE</SectionTitle>
            {officialReports.length === 0 && reportDocs.length > 0 ? null : officialReports.length === 0 ? <EmptyMsg>No official reports have been published yet.</EmptyMsg> : officialReports.map(r => (
              <div key={r.id} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 18, padding: 22, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                <div><p style={{ fontSize: 10, color: accentColor, fontWeight: 800, letterSpacing: ".12em" }}>{String(r.report_type||'final').replaceAll('_',' ').toUpperCase()}</p><p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, color: "#fff" }}>{r.title}</p><p style={{ fontSize: 12, color: S.w4 }}>{r.published_at ? `Published ${fmtDate(r.published_at)}` : 'Official SKOR Africa report'}</p></div>
                <div style={{ display: "flex", gap: 8 }}><a href={`/report/${r.public_slug}`} style={{ background: accentColor, color: "#0D1117", padding: "10px 16px", borderRadius: 10, fontWeight: 800, fontSize: 12, textDecoration: "none" }}>VIEW REPORT ONLINE</a></div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "REGISTRATION" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 18, padding: 28 }}>
              <p style={{ fontSize: 10, fontWeight: 800, color: accentColor, textTransform: "uppercase", letterSpacing: "0.15em", marginBottom: 16 }}>Registration Information</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 14, marginBottom: 24 }}>
                {[
                  ["Status", latestSeason?.status === "Open" ? "✅ Open" : latestSeason?.status === "Live" ? "🔴 Closed" : "—"],
                  ["Registration Fee", latestSeason?.registration_fee > 0 ? `₦${fmtNum(latestSeason.registration_fee)}` : "Free"],
                  ["Max Teams", latestSeason?.max_teams || "Unlimited"],
                  ["Teams Registered", allTeams.length],
                  ["Part Payment", latestSeason?.allow_part_payment ? `Yes (min ${latestSeason.minimum_deposit_percent || 50}%)` : "No"],
                ].map(([label, value]) => (
                  <div key={label} style={{ background: S.surf2, borderRadius: 12, padding: 14 }}>
                    <p style={{ fontSize: 10, fontWeight: 800, color: S.w3, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>{label}</p>
                    <p style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{value}</p>
                  </div>
                ))}
              </div>
              {latestSeason?.status === "Open" ? (
                <a href={`/tournament/register?id=${latestSeason.tournament_id}`} style={{ display: "block", background: accentColor, color: "#0D1117", borderRadius: 14, padding: "16px", textAlign: "center", fontFamily: "Bebas Neue, sans-serif", fontSize: 20, letterSpacing: 3, textDecoration: "none", fontWeight: 700 }}>
                  REGISTER YOUR TEAM NOW
                </a>
              ) : (
                <div style={{ background: "rgba(255,255,255,0.04)", border: `1px solid ${S.bdr}`, borderRadius: 14, padding: 20, textAlign: "center" }}>
                  <p style={{ fontSize: 14, color: S.w4 }}>Registration is currently {latestSeason?.status === "Live" ? "closed — season is in progress" : "not open yet"}.</p>
                </div>
              )}
            </div>
            {competition.organizer_whatsapp && (
              <SurfCard title="CONTACT ORGANIZER">
                <p style={{ fontSize: 13, color: S.w6, marginBottom: 14 }}>Questions about registration? Contact the organizer directly.</p>
                <a href={`https://wa.me/${competition.organizer_whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#25D366", color: "#fff", borderRadius: 10, padding: "10px 20px", textDecoration: "none", fontWeight: 700, fontSize: 14 }}>💬 WhatsApp Organizer</a>
              </SurfCard>
            )}
          </div>
        )}

        {/* ── CONTACT ──────────────────────────────────────────────────── */}
        {activeTab === "CONTACT" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <SurfCard title="ORGANIZER DETAILS">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
                {competition.organizer_name && <InfoItem label="Organizer" value={competition.organizer_name} />}
                {competition.organizer_whatsapp && <InfoItem label="WhatsApp" value={competition.organizer_whatsapp} link={`https://wa.me/${competition.organizer_whatsapp.replace(/\D/g, "")}`} />}
                {competition.venue_name && <InfoItem label="Main Venue" value={competition.venue_name} />}
                {competition.location_city && <InfoItem label="City / State" value={`${competition.location_city}${competition.location_state ? `, ${competition.location_state}` : ""}`} />}
                {competition.founded_year && <InfoItem label="Founded" value={competition.founded_year} />}
                <InfoItem label="Sport" value={competition.sport || "Football"} />
              </div>
              {competition.contacts_info && (
                <div style={{ marginTop: 14, background: S.surf2, borderRadius: 10, padding: 14 }}>
                  <p style={{ fontSize: 11, fontWeight: 800, color: S.w3, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Additional Info</p>
                  <p style={{ fontSize: 13, color: S.w6, lineHeight: 1.7 }}>{competition.contacts_info}</p>
                </div>
              )}
            </SurfCard>
          </div>
        )}

      </div>

      {/* Footer */}
      <div style={{ background: S.surf, borderTop: `1px solid ${S.bdr}`, padding: "24px 20px", textAlign: "center" }}>
        <p style={{ fontSize: 11, color: S.w3, marginBottom: 6 }}>
          {competition.name} · Powered by <a href="https://skor.africa" style={{ color: accentColor, textDecoration: "none", fontWeight: 700 }}>SKÔR Africa</a>
        </p>
        <p style={{ fontSize: 10, color: "rgba(255,255,255,0.15)" }}>The digital infrastructure for African football competitions</p>
      </div>
    </div>
  );
}

function CompetitionMatchSpotlight({ match, competition, accentColor }) {
  const isLive = String(match.status || "").toLowerCase() === "live";
  const isDone = String(match.status || "").toLowerCase() === "completed";
  const detailUrl = `/matches/${encodeURIComponent(match.id)}?view=result`;
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 20, border: `1px solid ${isLive ? "rgba(239,68,68,.35)" : `${accentColor}30`}`, background: "radial-gradient(circle at 50% 0%, rgba(191,254,0,.09), transparent 36%), linear-gradient(135deg,#121a23,#0e141b)" }}>
      <div style={{ position: "absolute", right: -70, top: -70, width: 220, height: 220, borderRadius: "50%", background: `${accentColor}0d`, filter: "blur(10px)" }} />
      <div style={{ position: "relative", padding: "18px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18 }}>
          <div><p style={{ fontSize: 9, color: isLive ? "#ff6577" : accentColor, fontWeight: 900, letterSpacing: ".14em", textTransform: "uppercase" }}>{isLive ? "● LIVE NOW" : isDone ? "LATEST RESULT" : "NEXT MATCH"}</p><p style={{ fontSize: 11, color: S.w4, marginTop: 4 }}>{match.round_name || competition?.name || "Competition fixture"}</p></div>
          {match.match_date && <p style={{ fontSize: 11, color: S.w4 }}>{fmtDate(match.match_date)} {match.match_time ? `· ${fmtTime(match.match_time)}` : ""}</p>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 12 }}>
          <div style={{ textAlign: "right", minWidth: 0, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}><TeamCrest id={match.home_team_id} name={match.home_team_name} size={52} rounded="rounded-2xl" /><p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 24, lineHeight: 1, color: "#fff", overflow: "hidden", textOverflow: "ellipsis" }}>{match.home_team_name}</p></div>
          <div style={{ minWidth: 105, textAlign: "center", background: "rgba(0,0,0,.2)", border: `1px solid ${S.bdr}`, borderRadius: 14, padding: "9px 12px" }}><p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 32, color: accentColor, letterSpacing: 3, lineHeight: 1 }}>{isLive || isDone ? `${n(match.home_score)} - ${n(match.away_score)}` : "VS"}</p><p style={{ fontSize: 8, textTransform: "uppercase", letterSpacing: ".1em", color: S.w4, marginTop: 4 }}>{isLive ? "Live" : isDone ? "Full time" : match.venue || "Scheduled"}</p></div>
          <div style={{ minWidth: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8 }}><TeamCrest id={match.away_team_id} name={match.away_team_name} size={52} rounded="rounded-2xl" /><p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 24, lineHeight: 1, color: "#fff", overflow: "hidden", textOverflow: "ellipsis" }}>{match.away_team_name}</p></div>
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
          <Link to={detailUrl} style={{ background: accentColor, color: "#0D1117", borderRadius: 10, padding: "9px 16px", fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".08em", textDecoration: "none" }}>{isLive ? "Open live match" : "Match details"} →</Link>
          {!isDone && <PredictionButton match={match} compact />}
        </div>
      </div>
    </div>
  );
}

function FanPulseCard({ title, icon, accentColor, children }) {
  return <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden" }}>
    <div style={{ padding: "14px 18px", display: "flex", alignItems: "center", gap: 8, borderBottom: `1px solid ${S.bdr}` }}><span style={{ color: accentColor }}>{icon}</span><p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 17, letterSpacing: 1.4 }}>{title}</p></div>
    <div style={{ padding: "4px 18px 14px" }}>{children}</div>
  </div>;
}

// ── Round Group component ───────────────────────────────────────────────────────
function RoundGroup({ roundName, matches, accentColor, showScore = false, poster = null }) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden" }}>
      <button
        onClick={() => setCollapsed(c => !c)}
        style={{ width: "100%", background: "none", border: "none", padding: "12px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", borderBottom: collapsed ? "none" : `1px solid ${S.bdr}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ background: `${accentColor}15`, border: `1px solid ${accentColor}30`, borderRadius: 8, padding: "3px 10px", fontSize: 11, fontWeight: 800, color: accentColor, textTransform: "uppercase", letterSpacing: "0.08em" }}>{roundName}</span>
          <span style={{ fontSize: 11, color: S.w4 }}>{matches.length} match{matches.length !== 1 ? "es" : ""}</span>
        </div>
        {collapsed ? <ChevronDown size={15} color={S.w4} /> : <ChevronUp size={15} color={S.w4} />}
      </button>
      {!collapsed && (
        <div style={{ padding: "4px 0" }}>
          {matches.map((m, i) => (
            <div key={m.id || i} style={{ display: "flex", alignItems: "stretch" }}>
              <div style={{ flex: 1, minWidth: 0 }}>{showScore ? <BigResultRow match={m} accentColor={accentColor} /> : <BigFixtureRow match={m} accentColor={accentColor} />}</div>
              <PosterShareButton match={m} poster={poster} accentColor={accentColor} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Share card for one fixture or result, straight from the list (same card as the Match Centre scoreboard).
function PosterShareButton({ match, poster, accentColor }) {
  const done = COMPLETED_STATUSES.has(String(match.status || "").toLowerCase());
  const live = String(match.status || "").toLowerCase() === "live";
  const date = match.match_date ? new Date(`${match.match_date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "";
  const render = async () => renderScoreboardCard({
    homeLogo: (await loadTeamLogo(match.home_team_id))?.logo, awayLogo: (await loadTeamLogo(match.away_team_id))?.logo,
    competition: poster?.name || "", round: match.round_name || match.stage || "",
    home: match.home_team_name, away: match.away_team_name,
    homeScore: done || live ? match.home_score ?? 0 : "-", awayScore: done || live ? match.away_score ?? 0 : "-",
    status: done ? "FULL TIME" : live ? "LIVE" : "MATCHDAY",
    info: [match.round_name || match.stage, date, match.match_time && !done ? fmtTime(match.match_time) : null, match.venue].filter(Boolean).join(" · "),
    pens: match.home_penalty_score != null && match.away_penalty_score != null && (match.home_penalty_score || match.away_penalty_score) ? { home: match.home_penalty_score, away: match.away_penalty_score } : null,
    motm: done && match.man_of_match_name ? { name: match.man_of_match_name } : null,
  });
  return (
    <div style={{ width: 52, flexShrink: 0, display: "grid", placeItems: "center", borderBottom: `1px solid ${S.bdr}`, color: accentColor }}>
      <ShareImageButton render={render} label="" title={`${match.home_team_name} vs ${match.away_team_name}`} url={`${window.location.origin}/matches/${encodeURIComponent(match.id)}${done ? "?view=result" : ""}`} filename={`skor-${done ? "result" : "fixture"}.png`} className="!min-h-10 !w-10 !border-0 !px-0 !text-current" />
    </div>
  );
}

function BigFixtureRow({ match: m, accentColor }) {
  const isLive = m.status === "Live";
  return (
    <div style={{ borderBottom: `1px solid ${S.bdr}` }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flex: 1, minWidth: 220 }}>
          <div style={{ textAlign: "center", minWidth: 52 }}>
            {m.match_time ? <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: isLive ? "#ef4444" : accentColor, lineHeight: 1 }}>{fmtTime(m.match_time)}</p> : null}
            {m.match_date ? <p style={{ fontSize: 10, color: S.w4, marginTop: 2 }}>{new Date(m.match_date).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</p> : <p style={{ fontSize: 10, color: S.w3 }}>TBD</p>}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: "grid", gap: 6 }}>{[[m.home_team_id, m.home_team_name], [m.away_team_id, m.away_team_name]].map(([tid, tname], ti) => <div key={ti} style={{ display: "flex", alignItems: "center", gap: 8 }}><TeamCrest id={tid} name={tname} size={24} /><span style={{ fontSize: 14, fontWeight: 700, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tname}</span></div>)}</div>
            {m.venue && <p style={{ fontSize: 11, color: S.w4, marginTop: 2 }}>📍 {m.venue}</p>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0, flexWrap:"wrap" }}>
          <Link to={`/matches/${encodeURIComponent(m.id)}`} style={{background:S.surf2,border:`1px solid ${S.bdr}`,color:"#fff",borderRadius:999,padding:"5px 10px",fontSize:10,fontWeight:800,textDecoration:"none"}}>Match Centre</Link>
          <PredictionButton match={m} compact />
          {isLive && <span style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)", color: "#ef4444", borderRadius: 999, padding: "3px 10px", fontSize: 10, fontWeight: 800 }}>🔴 LIVE</span>}
          {m.status === "Scheduled" && <span style={{ background: S.surf2, borderRadius: 999, padding: "3px 10px", fontSize: 10, fontWeight: 700, color: S.w4 }}>Scheduled</span>}
        </div>
      </div>
      <TeamHeadToHead match={m}/>
    </div>
  );
}

function BigResultRow({ match: m, accentColor }) {
  const homeWin = n(m.home_score) > n(m.away_score);
  const awayWin = n(m.away_score) > n(m.home_score);
  const detailUrl = `/matches/${encodeURIComponent(m.id)}?view=result`;
  return (
    <Link
      to={detailUrl}
      aria-label={`View match details for ${m.home_team_name} versus ${m.away_team_name}`}
      style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${S.bdr}`, gap: 10, textDecoration: "none", cursor: "pointer", transition: "background .18s ease" }}
      onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(255,255,255,0.025)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
    >
      <div style={{ minWidth: 52, textAlign: "center" }}>
        {m.match_date && <p style={{ fontSize: 10, color: S.w4 }}>{new Date(m.match_date).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</p>}
        {m.match_time && <p style={{ fontSize: 10, color: S.w4 }}>{fmtTime(m.match_time)}</p>}
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}><p style={{ fontSize: 14, fontWeight: homeWin ? 700 : 500, color: homeWin ? "#fff" : S.w6, textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.home_team_name}</p><TeamCrest id={m.home_team_id} name={m.home_team_name} size={26} /></div>
      <div style={{ background: S.surf2, borderRadius: 10, padding: "6px 16px", flexShrink: 0, textAlign: "center" }}>
        <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 22, color: accentColor, letterSpacing: 3, lineHeight: 1 }}>{n(m.home_score)} – {n(m.away_score)}</p>
        <p style={{ fontSize: 8, color: S.w4, marginTop: 3, textTransform: "uppercase", letterSpacing: ".08em" }}>{awardLabel(m)?`${awardLabel(m)} · View details`:'View details'}</p>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8 }}><TeamCrest id={m.away_team_id} name={m.away_team_name} size={26} /><p style={{ fontSize: 14, fontWeight: awayWin ? 700 : 500, color: awayWin ? "#fff" : S.w6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.away_team_name}</p></div>
      {m.venue && <p style={{ fontSize: 10, color: S.w4, flexShrink: 0, display: "none" }}>📍 {m.venue}</p>}
    </Link>
  );
}

// ── Standings section ─────────────────────────────────────────────────────────
function StandingSection({ isGroupStage, isKnockoutStage, currentStage, matches, siteGroups, siteGroupTeams, allStandings, accentColor, stageHistory = [], qualifiersPerGroup = 0 }) {
  const StandingTable = ({ rows, label }) => {
    // A team may play in two groups; the identity includes season and group.
    const deduped = Object.values(
      rows.reduce((acc, s) => {
        const key = `${s.competition_id || ''}:${s.season_id || ''}:${s.group_name || ''}:${s.team_id || (s.team_name || '').trim().toLowerCase()}`;
        if (!acc[key] || n(s.points) > n(acc[key].points) || n(s.played) > n(acc[key].played)) {
          acc[key] = s;
        }
        return acc;
      }, {})
    );
    const sorted = [...deduped].sort((a, b) => n(b.points) - n(a.points) || (n(b.goals_for) - n(b.goals_against)) - (n(a.goals_for) - n(a.goals_against)));
    return (
      <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden", marginBottom: 12 }}>
        {label && (
          <div style={{ padding: "10px 18px", borderBottom: `1px solid ${S.bdr}`, background: "rgba(191,254,0,0.06)" }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: accentColor, textTransform: "uppercase", letterSpacing: "0.1em" }}>{label}</span>
          </div>
        )}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${S.bdr}` }}>
                {["#", "Club", "P", "W", "D", "L", "GF", "GA", "GD", "PTS"].map(h => (
                  <th key={h} style={{ padding: "12px 10px", fontSize: 10, fontWeight: 800, letterSpacing: "0.08em", color: S.w3, textTransform: "uppercase", textAlign: h === "Club" ? "left" : "center", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 ? (
                <tr><td colSpan={10} style={{ padding: 40, textAlign: "center", color: S.w4 }}>No standings data yet</td></tr>
              ) : sorted.map((s, i) => (
                <tr key={s.id || i} style={{ borderBottom: `1px solid ${S.bdr}`, background: qualifiersPerGroup > 0 && i < qualifiersPerGroup ? `${accentColor}0B` : (i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)") }}>
                  <td style={{ padding: "12px 10px", textAlign: "center", fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: i < 3 ? accentColor : S.w4 }}>{i + 1}</td>
                  <td style={{ padding: "12px 10px", fontWeight: 700, color: "#fff", fontSize: 14 }}><Link to={`/club/${s.team_slug || s.club_slug || s.club_id || s.team_id}`} style={{color:"inherit",textDecoration:"none"}}>{s.team_name}</Link>{qualifiersPerGroup > 0 && i < qualifiersPerGroup && <span style={{marginLeft:7,fontSize:8,fontWeight:900,color:accentColor}}>Q</span>}</td>
                  {[s.played, s.won, s.drawn, s.lost, s.goals_for, s.goals_against, (n(s.goals_for) - n(s.goals_against))].map((v, j) => (
                    <td key={j} style={{ padding: "12px 10px", textAlign: "center", fontSize: 13, color: S.w6 }}>{v ?? 0}</td>
                  ))}
                  <td style={{ padding: "12px 10px", textAlign: "center", fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: accentColor }}>{s.points ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  if (stageHistory.length > 1) {
    return <div style={{display:"flex",flexDirection:"column",gap:18}}>{stageHistory.map(({stage,matches:stageMatches=[],standings:stageStandings=[],groups:stageGroups=[],group_members:stageMembers=[]})=>{
      const type=String(stage?.stage_type||stage?.format||"").toLowerCase();
      const group=type.includes("group");
      const knockout=["knockout","bracket","elimination","round_of_16","quarterfinal","semifinal","final"].some(x=>type.includes(x));
      return <section key={stage.id} style={{border:`1px solid ${stage.is_current?accentColor:S.bdr}`,borderRadius:18,padding:14,background:stage.is_current?`${accentColor}08`:"transparent"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginBottom:12}}><div><p style={{fontSize:11,fontWeight:900,color:stage.is_current?accentColor:S.w6,textTransform:"uppercase",letterSpacing:".12em"}}>{stage.name}</p><p style={{fontSize:10,color:S.w3,marginTop:3}}>{stage.is_current?"Current stage":(["upcoming","scheduled","draft"].includes(String(stage.status).toLowerCase())?"Upcoming stage":"Previous stage")}</p></div></div>
        <StandingSection isGroupStage={group} isKnockoutStage={knockout} currentStage={stage} matches={stageMatches} siteGroups={stageGroups} siteGroupTeams={stageMembers.length?stageMembers:siteGroupTeams} allStandings={stageStandings} accentColor={accentColor} stageHistory={[]} qualifiersPerGroup={Number(stage?.qualifiers_per_group || stage?.teams_advance || qualifiersPerGroup)} />
      </section>
    })}</div>
  }

  if (isKnockoutStage) {
    return <PublicKnockoutBracket matches={matches || []} />;
  }

  if (isGroupStage && siteGroups.length > 0) {
    return (
      <>
        {siteGroups.map(group => {
          const teamIdsInGroup = new Set(siteGroupTeams.filter(gt => gt.group_id === group.id).map(gt => gt.team_id));
          const groupRows = allStandings.filter(s => s.group_name ? s.group_name === group.group_name : teamIdsInGroup.has(s.team_id));
          if (groupRows.length === 0) return null;
          return <StandingTable key={group.id} rows={groupRows} label={group.group_name} />;
        })}
        {(() => {
          const allGroupTeamIds = new Set(siteGroupTeams.map(gt => gt.team_id));
          const ungrouped = allStandings.filter(s => !allGroupTeamIds.has(s.team_id));
          return ungrouped.length > 0 ? <StandingTable rows={ungrouped} label="Unassigned" /> : null;
        })()}
      </>
    );
  }
  return <StandingTable rows={allStandings} />;
}

// ── Sub-components ─────────────────────────────────────────────────────────────
function CompletedHeroCompact({ season, championTeam, accentColor, conclusionType }) {
  return <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-[linear-gradient(135deg,rgba(255,255,255,.055),rgba(191,254,0,.045))] p-5 sm:p-7">
    <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full blur-3xl" style={{ background: `${accentColor}16` }}/>
    <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
      <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-white/[.05] sm:h-24 sm:w-24">{championTeam?.logo_url ? <img src={championTeam.logo_url} alt="" className="h-full w-full object-contain p-3"/> : <Trophy size={38} style={{ color: accentColor }}/>}</div>
      <div className="min-w-0 flex-1"><p className="text-xs font-black uppercase tracking-[.18em]" style={{ color: accentColor }}>{conclusionType === "league" ? "League champions" : conclusionType === "multi_sport" ? "Edition completed" : "Tournament champions"}</p><h2 className="mt-2 text-3xl font-black tracking-[-.03em] sm:text-5xl">{season?.champion_team_name || championTeam?.name || "Competition completed"}</h2><p className="mt-2 text-sm text-white/40">{fmtDate(season?.start_date)} to {fmtDate(season?.end_date)}</p></div>
      <div className="rounded-2xl border border-white/10 bg-black/15 px-4 py-3 text-center"><p className="text-xs font-black uppercase tracking-[.16em] text-white/35">Official record</p><p className="mt-1 text-sm font-black text-white">Season archived</p></div>
    </div>
  </section>;
}

function CompletedSeasonOverview({ competition, season, conclusionType, championTeam, runnerUpName, finalMatch, standings, matches, players, news, awards, accentColor, onTab }) {
  const finalTable = [...standings].sort((a, b) => n(a.rank_position || a.position) - n(b.rank_position || b.position) || n(b.points) - n(a.points));
  const latestResults = [...matches].sort((a, b) => `${b.match_date || ""}${b.match_time || ""}`.localeCompare(`${a.match_date || ""}${a.match_time || ""}`)).slice(0, 5);
  const awardRows = [
    ["Golden boot", awards.goldenBoot, awards.goldenBootValue ? `${awards.goldenBootValue} goals` : "Top scorer"],
    ["Golden glove", awards.goldenGlove, awards.goldenGloveValue ? `${awards.goldenGloveValue} clean sheets` : "Best goalkeeper"],
    ["Player of the tournament", awards.mvp, "Tournament award"],
  ].filter(([, name]) => name);

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-black uppercase tracking-[.18em]" style={{ color: accentColor }}>Edition overview</p><h2 className="mt-1 text-3xl font-black tracking-[-.03em] sm:text-4xl">The complete season record</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-white/45">Final results, standings and individual honours from {season?.name || competition.name}.</p></div>
      <Link to={`/tournament?id=${season?.tournament_id}`} className="rounded-xl border border-white/10 bg-white/[.04] px-4 py-3 text-sm font-black text-white/70 hover:border-white/20">Open full archive</Link>
    </div>

    {finalMatch && <Link to={`/matches/${encodeURIComponent(finalMatch.id)}?view=result`} className="block overflow-hidden rounded-3xl border border-white/10 bg-[linear-gradient(135deg,#101812,#17251B)] p-5 transition hover:border-white/20 sm:p-7">
      <div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-black uppercase tracking-[.18em]" style={{ color: accentColor }}>Final result</p><p className="mt-1 text-sm text-white/40">{fmtDate(finalMatch.match_date)}{finalMatch.venue ? ` · ${finalMatch.venue}` : ""}</p></div><span className="rounded-full border border-white/10 px-3 py-1 text-xs font-black text-white/45">Full time</span></div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center sm:gap-8"><div><p className="text-base font-black sm:text-2xl">{finalMatch.home_team_name}</p></div><div><p className="text-4xl font-black sm:text-6xl">{n(finalMatch.home_score)}<span className="px-2 text-white/25">:</span>{n(finalMatch.away_score)}</p>{(finalMatch.home_penalty_score != null || finalMatch.home_score_pens != null) && <p className="mt-2 text-xs font-black" style={{ color: accentColor }}>{n(finalMatch.home_penalty_score ?? finalMatch.home_score_pens)}:{n(finalMatch.away_penalty_score ?? finalMatch.away_score_pens)} penalties</p>}</div><div><p className="text-base font-black sm:text-2xl">{finalMatch.away_team_name}</p></div></div>
    </Link>}

    <div className="grid gap-5 lg:grid-cols-[1.15fr_.85fr]">
      <section className="overflow-hidden rounded-3xl border border-white/10 bg-white/[.025]">
        <div className="flex items-center justify-between border-b border-white/[.06] p-5"><div><p className="text-xs font-black uppercase tracking-[.15em] text-white/35">{conclusionType === "league" ? "Final table" : "Tournament results"}</p><h3 className="mt-1 text-xl font-black">{conclusionType === "league" ? "Where every club finished" : "Latest knockout results"}</h3></div><button onClick={() => onTab("RESULTS")} className="text-sm font-black" style={{ color: accentColor }}>All results</button></div>
        {conclusionType === "league" && finalTable.length ? <div className="divide-y divide-white/[.05]">{finalTable.slice(0, 8).map((row, index) => <div key={row.id || row.team_id || index} className={`grid grid-cols-[28px_1fr_auto_auto] items-center gap-3 px-5 py-3.5 ${index === 0 ? "bg-white/[.04]" : ""}`}><span className="font-black" style={{ color: index === 0 ? accentColor : "rgba(255,255,255,.35)" }}>{index + 1}</span><span className="truncate font-bold">{row.team_name || "Team"}</span><span className="text-xs text-white/35">{n(row.played || row.matches_played)} played</span><strong>{n(row.points)} pts</strong></div>)}</div> : <div className="divide-y divide-white/[.05]">{latestResults.map(match => <ResultRow key={match.id} match={match} />)}</div>}
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/[.025] p-5">
        <p className="text-xs font-black uppercase tracking-[.15em] text-white/35">Season leaders</p><h3 className="mt-1 text-xl font-black">Players who stood out</h3>
        <div className="mt-4 space-y-2">{awardRows.map(([label, name, detail]) => <button key={label} onClick={() => onTab("HALL OF FAME")} className="flex w-full items-center gap-3 rounded-2xl border border-white/[.07] bg-black/15 p-3 text-left"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[.05]"><Star size={17} style={{ color: accentColor }}/></div><div className="min-w-0"><p className="text-xs font-black uppercase tracking-wider text-white/35">{label}</p><p className="truncate font-black">{name}</p><p className="text-xs text-white/35">{detail}</p></div></button>)}</div>
        {!awardRows.length && <div className="mt-4 space-y-2">{players.slice(0, 4).map((player, index) => <div key={player.id || index} className="flex items-center gap-3 rounded-2xl bg-black/15 p-3"><span className="w-6 text-center font-black" style={{ color: accentColor }}>{index + 1}</span><div className="min-w-0 flex-1"><p className="truncate font-bold">{player.display_name}</p><p className="text-xs text-white/35">{player.team_name || player.club_name || "Player"}</p></div><strong>{n(player.goals)} goals</strong></div>)}</div>}
      </section>
    </div>

    <div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
      <section className="rounded-3xl border border-white/10 bg-white/[.025] p-5"><p className="text-xs font-black uppercase tracking-[.15em] text-white/35">Champion</p><div className="mt-4 flex items-center gap-4"><div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-white/[.05]">{championTeam?.logo_url ? <img src={championTeam.logo_url} alt="" className="h-full w-full object-contain p-2"/> : <Trophy style={{ color: accentColor }}/>}</div><div><h3 className="text-2xl font-black">{season?.champion_team_name || championTeam?.name || "Champion confirmed"}</h3>{runnerUpName && <p className="mt-1 text-sm text-white/40">Runner-up: {runnerUpName}</p>}</div></div><button onClick={() => onTab("HALL OF FAME")} className="mt-5 w-full rounded-xl py-3 text-sm font-black text-black" style={{ background: accentColor }}>View awards</button></section>
      <section className="rounded-3xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-center justify-between"><div><p className="text-xs font-black uppercase tracking-[.15em] text-white/35">Newsroom</p><h3 className="mt-1 text-xl font-black">Stories from the competition</h3></div>{news.length > 0 && <Link to="/newsroom" className="text-sm font-black" style={{ color: accentColor }}>All stories</Link>}</div>{news.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{news.slice(0, 4).map(post => <Link key={post.id} to={`/blog/${post.slug || post.id}`} className="flex gap-3 rounded-2xl border border-white/[.07] p-3">{post.cover_image && <img src={post.cover_image} alt="" className="h-16 w-20 shrink-0 rounded-xl object-cover"/>}<div className="min-w-0"><p className="line-clamp-2 text-sm font-bold leading-5">{post.title}</p><p className="mt-1 text-xs text-white/35">{post.category || "Competition news"}</p></div></Link>)}</div> : <p className="mt-5 text-sm text-white/35">No newsroom stories have been linked to this competition yet.</p>}</section>
    </div>

    <section className="rounded-3xl border border-white/10 bg-white/[.02] p-5 sm:p-6"><p className="text-xs font-black uppercase tracking-[.15em] text-white/35">About this edition</p><p className="mt-3 max-w-4xl text-base leading-7 text-white/55">{competition.description || `${season?.name || competition.name} is preserved on SKOR Africa with its official results, statistics and awards.`}</p></section>
  </div>;
}

function CompetitionRecords({ competition, season, matches = [], players = [], teams = [], accentColor }) {
  const completed = matches.filter(m => COMPLETED_STATUSES.has(String(m.status || "").toLowerCase()) && m.home_score != null && m.away_score != null);
  const biggest = [...completed].sort((a,b)=>Math.abs(n(b.home_score)-n(b.away_score))-Math.abs(n(a.home_score)-n(a.away_score)))[0];
  const highest = [...completed].sort((a,b)=>(n(b.home_score)+n(b.away_score))-(n(a.home_score)+n(a.away_score)))[0];
  const scorer = [...players].sort((a,b)=>n(b.goals)-n(a.goals))[0];
  const assists = [...players].sort((a,b)=>n(b.assists)-n(a.assists))[0];
  const motm = Object.entries(completed.reduce((a,m)=>{ if(m.man_of_match_name)a[m.man_of_match_name]=(a[m.man_of_match_name]||0)+1; return a; },{})).sort((a,b)=>b[1]-a[1])[0];
  const cards = [...players].sort((a,b)=>(n(b.yellow_cards)+2*n(b.red_cards))-(n(a.yellow_cards)+2*n(a.red_cards)))[0];
  const rows = [
    ["Most goals this season", scorer?.display_name, scorer ? `${n(scorer.goals)} goals` : null, scorer?.public_slug ? `/players/${scorer.public_slug}` : scorer?.id ? `/players/${scorer.id}` : null],
    ["Most assists this season", assists?.display_name, assists ? `${n(assists.assists)} assists` : null, assists?.public_slug ? `/players/${assists.public_slug}` : assists?.id ? `/players/${assists.id}` : null],
    ["Biggest win", biggest ? `${biggest.home_team_name} ${n(biggest.home_score)}-${n(biggest.away_score)} ${biggest.away_team_name}` : null, biggest ? fmtDate(biggest.match_date) : null, biggest ? `/matches/${biggest.id}` : null],
    ["Highest-scoring match", highest ? `${highest.home_team_name} ${n(highest.home_score)}-${n(highest.away_score)} ${highest.away_team_name}` : null, highest ? `${n(highest.home_score)+n(highest.away_score)} goals` : null, highest ? `/matches/${highest.id}` : null],
    ["Most Player of the Match awards", motm?.[0], motm ? `${motm[1]} awards` : null, null],
    ["Discipline record", cards?.display_name, cards ? `${n(cards.yellow_cards)} yellow · ${n(cards.red_cards)} red` : null, cards?.id ? `/players/${cards.public_slug || cards.id}` : null],
  ].filter(([,holder])=>holder);
  return <div style={{display:"flex",flexDirection:"column",gap:16}}><div><p style={{fontSize:10,fontWeight:900,letterSpacing:".14em",color:accentColor}}>COMPETITION RECORD BOOK</p><h2 style={{fontSize:30,fontWeight:900,marginTop:5}}>Records and milestones</h2><p style={{fontSize:12,color:S.w4,marginTop:5}}>Verified performances from {season?.name || competition?.name}. Record-breaking performances remain linked to the match and player that produced them.</p></div>{rows.length ? <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(230px,1fr))",gap:12}}>{rows.map(([label,holder,value,href])=>{const body=<div style={{background:S.surf,border:`1px solid ${S.bdr}`,borderRadius:16,padding:18,height:"100%"}}><p style={{fontSize:9,fontWeight:900,color:S.w3,textTransform:"uppercase",letterSpacing:".1em"}}>{label}</p><p style={{fontSize:18,fontWeight:900,color:"#fff",marginTop:9}}>{holder}</p>{value&&<p style={{fontSize:12,color:accentColor,fontWeight:800,marginTop:5}}>{value}</p>}</div>;return href?<Link key={label} to={href} style={{textDecoration:"none"}}>{body}</Link>:<div key={label}>{body}</div>})}</div>:<EmptyCard icon="🏆" title="No records yet" sub="Records will appear as verified matches and events are completed."/>}</div>;
}

function SurfCard({ title, icon, onMore, children }) {
  return (
    <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden" }}>
      <div style={{ padding: "14px 18px", borderBottom: `1px solid ${S.bdr}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 17, letterSpacing: 1.5, color: "#fff" }}>{icon && <span style={{ marginRight: 8 }}>{icon}</span>}{title}</p>
        {onMore && <button onClick={onMore} style={{ fontSize: 12, fontWeight: 700, color: S.ac, background: "none", border: "none", cursor: "pointer" }}>View all →</button>}
      </div>
      <div style={{ padding: "4px 18px 14px" }}>{children}</div>
    </div>
  );
}

function MatchRow({ match, m: legacyMatch }) {
  const m = match || legacyMatch;
  const clubHref = (id, slug) => `/club/${slug || id}`;
  return <div style={{ borderBottom:`1px solid ${S.bdr}`, padding:"10px 0" }}>
    <div style={{ display:"grid", gridTemplateColumns:"1fr auto 1fr", gap:10, alignItems:"center" }}>
      <Link to={clubHref(m.home_club_id || m.home_team_id, m.home_team_slug)} style={{fontSize:13,fontWeight:700,color:"#fff",textDecoration:"none",textAlign:"right",display:"flex",alignItems:"center",justifyContent:"flex-end",gap:8,minWidth:0}}><span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{m.home_team_name}</span><TeamCrest id={m.home_team_id} name={m.home_team_name} size={24} /></Link>
      <Link to={`/matches/${encodeURIComponent(m.id)}`} style={{background:S.surf2,borderRadius:8,padding:"6px 12px",textDecoration:"none",textAlign:"center"}}><strong style={{color:S.ac}}>{COMPLETED_STATUSES.has(String(m.status||"").toLowerCase()) ? `${n(m.home_score)} : ${n(m.away_score)}` : "VS"}</strong><div style={{fontSize:8,color:S.w4}}>{m.match_date ? new Date(m.match_date).toLocaleDateString("en-NG",{day:"numeric",month:"short"}) : "TBD"}</div></Link>
      <Link to={clubHref(m.away_club_id || m.away_team_id, m.away_team_slug)} style={{fontSize:13,fontWeight:700,color:"#fff",textDecoration:"none",display:"flex",alignItems:"center",gap:8,minWidth:0}}><TeamCrest id={m.away_team_id} name={m.away_team_name} size={24} /><span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{m.away_team_name}</span></Link>
    </div>
      <TeamHeadToHead match={m}/>
  </div>;
}

function ResultRow({ match: m }) {
  const detailUrl = `/matches/${encodeURIComponent(m.id)}?view=result`;
  return (
    <Link
      to={detailUrl}
      aria-label={`View match details for ${m.home_team_name} versus ${m.away_team_name}`}
      style={{ display: "flex", alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${S.bdr}`, textDecoration: "none", cursor: "pointer" }}
    >
      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, paddingRight: 10 }}><p style={{ fontSize: 13, fontWeight: 600, color: "#fff", textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.home_team_name}</p><TeamCrest id={m.home_team_id} name={m.home_team_name} size={22} /></div>
      <div style={{ background: S.surf2, borderRadius: 8, padding: "4px 14px", flexShrink: 0, textAlign: "center" }}>
        <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: S.ac, letterSpacing: 2 }}>{n(m.home_score)} — {n(m.away_score)}</p>
        <p style={{ fontSize: 7, color: S.w4, textTransform: "uppercase", letterSpacing: ".08em" }}>Details</p>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8, paddingLeft: 10 }}><TeamCrest id={m.away_team_id} name={m.away_team_name} size={22} /><p style={{ fontSize: 13, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.away_team_name}</p></div>
    </Link>
  );
}

function EmptyMsg({ children }) {
  return <p style={{ padding: "20px 0", textAlign: "center", color: S.w4, fontSize: 13 }}>{children}</p>;
}

function EmptyCard({ icon, title, sub }) {
  return (
    <div style={{ textAlign: "center", padding: 60, background: S.surf, borderRadius: 18, border: `1px solid ${S.bdr}` }}>
      <p style={{ fontSize: 48, marginBottom: 16 }}>{icon}</p>
      <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 24, color: "#fff", marginBottom: 8 }}>{title}</p>
      {sub && <p style={{ fontSize: 13, color: S.w4 }}>{sub}</p>}
    </div>
  );
}

function AwardPill({ emoji, label, value }) {
  return (
    <div style={{ background: S.surf2, border: `1px solid ${S.bdr}`, borderRadius: 10, padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span style={{ fontSize: 14 }}>{emoji}</span>
      <div>
        <p style={{ fontSize: 9, fontWeight: 800, color: S.w3, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
        <p style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>{value}</p>
      </div>
    </div>
  );
}

function CompPlayersSection({ enrichedPlayers, allPlayers, allMatches, accentColor, S, n }) {
  const [playerTab, setPlayerTab] = React.useState("scorers");
  const registeredPlayers = enrichedPlayers.filter(p => !String(p.id || "").startsWith("ev-"));
  const TABS = [
    { id: "scorers", label: "⚽ Top Scorers" },
    { id: "assists", label: "🅰️ Assists" },
    { id: "cleansheets", label: "🧤 Clean Sheets" },
    { id: "cards", label: "🟨 Cards" },
    { id: "penalties", label: "🎯 Penalties" },
    { id: "best", label: "⭐ Best Player" },
    { id: "all", label: "👤 All Players" },
  ];

  const topScorers = [...enrichedPlayers].filter(p => n(p.goals) > 0).sort((a, b) => n(b.goals) - n(a.goals)).slice(0, 20);
  const topAssists = [...enrichedPlayers].filter(p => n(p.assists) > 0).sort((a, b) => n(b.assists) - n(a.assists)).slice(0, 20);
  // Team clean sheets come straight from final scores, so every team counts even without a submitted lineup.
  const teamCleanSheets = (() => {
    const map = new Map();
    allMatches.filter(m => COMPLETED_STATUSES.has(String(m.status || "").toLowerCase()) && m.home_score != null && m.away_score != null).forEach(m => {
      [[m.home_team_id, m.home_team_name, m.away_score], [m.away_team_id, m.away_team_name, m.home_score]].forEach(([id, name, conceded]) => {
        const key = id || name; if (!key) return;
        const row = map.get(key) || { key, name, played: 0, cs: 0, conceded: 0 };
        row.played += 1; row.conceded += n(conceded); if (n(conceded) === 0) row.cs += 1;
        map.set(key, row);
      });
    });
    return [...map.values()].filter(r => r.cs > 0).sort((a, b) => b.cs - a.cs || a.conceded / a.played - b.conceded / b.played);
  })();
  const topKeepers = [...enrichedPlayers].filter(p => n(p.clean_sheets) > 0).sort((a, b) => n(b.clean_sheets) - n(a.clean_sheets) || n(a.appearances) - n(b.appearances)).slice(0, 20);
  const topCards = [...enrichedPlayers].filter(p => n(p.yellow_cards) + n(p.red_cards) > 0).sort((a, b) => (n(b.yellow_cards) + n(b.red_cards) * 2) - (n(a.yellow_cards) + n(a.red_cards) * 2)).slice(0, 20);
  const topPenalties = [...enrichedPlayers].filter(p => n(p.penalties) > 0).sort((a, b) => n(b.penalties) - n(a.penalties)).slice(0, 20);

  // Best player from MOTM
  const motmMap = {};
  allMatches.forEach(m => { if (m.man_of_match_name) motmMap[m.man_of_match_name] = (motmMap[m.man_of_match_name] || 0) + 1; });
  const bestPlayerList = Object.entries(motmMap).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

  const StatRow = ({ player, i, statValue, statLabel, icon }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: `1px solid ${S.bdr}` }}>
      <span style={{ width: 26, fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: i < 3 ? accentColor : S.w4, textAlign: "center" }}>{i + 1}</span>
      <div style={{ width: 40, height: 40, borderRadius: "50%", background: S.surf2, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
        {player.photo_url ? <img src={player.photo_url} alt={player.display_name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: 14, fontWeight: 700, color: S.w4 }}>{(player.display_name || "P")[0]}</span>}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Link to={`/players/${player.public_slug || player.slug || player.player_id || player.id}`} style={{ fontSize: 14, fontWeight: 700, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display:"block", textDecoration:"none" }}>{player.display_name}</Link>
        <p style={{ fontSize: 11, color: S.w4 }}>{player.team_name || player.club_name || "Club not assigned"}</p>
      </div>
      <div style={{ textAlign: "center", minWidth: 48 }}>
        <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 22, color: i === 0 ? accentColor : "#fff", lineHeight: 1 }}>{statValue} {icon}</p>
        <p style={{ fontSize: 9, color: S.w3, fontWeight: 700, textTransform: "uppercase" }}>{statLabel}</p>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Sub-tabs */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setPlayerTab(t.id)}
            style={{ background: playerTab === t.id ? accentColor : S.surf, color: playerTab === t.id ? "#0D1117" : S.w6, border: `1px solid ${playerTab === t.id ? accentColor : S.bdr}`, borderRadius: 999, padding: "6px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            {t.label}
          </button>
        ))}
      </div>

      {playerTab === "cleansheets" && (
        <SurfCard title="TEAM CLEAN SHEETS" icon="🛡️">
          {teamCleanSheets.length === 0 ? <EmptyMsg>No team has kept a clean sheet yet.</EmptyMsg> : teamCleanSheets.map((t, i) => (
            <div key={t.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: `1px solid ${S.bdr}` }}>
              <span style={{ width: 26, fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: i < 3 ? accentColor : S.w4, textAlign: "center" }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</p>
                <p style={{ fontSize: 11, color: S.w4 }}>{t.played} played · {t.conceded} conceded · {(t.conceded / t.played).toFixed(1)} per game</p>
              </div>
              <div style={{ textAlign: "center", minWidth: 48 }}>
                <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 22, color: i === 0 ? accentColor : "#fff", lineHeight: 1 }}>{t.cs}</p>
                <p style={{ fontSize: 9, color: S.w3, fontWeight: 700, textTransform: "uppercase" }}>Clean sheets</p>
              </div>
            </div>
          ))}
        </SurfCard>
      )}
      {playerTab === "cleansheets" && (
        <SurfCard title="GOALKEEPER CLEAN SHEETS" icon="🧤">
          {topKeepers.length === 0 ? <EmptyMsg>No clean sheets yet. A keeper is credited when their team concedes nothing and they are the starting goalkeeper in the submitted lineup.</EmptyMsg>
            : topKeepers.map((p, i) => <StatRow key={p.id || i} player={p} i={i} statValue={n(p.clean_sheets)} statLabel="Clean sheets" icon="" />)}
        </SurfCard>
      )}

      {playerTab === "scorers" && (
        <SurfCard title="TOP SCORERS" icon="⚽">
          {topScorers.length === 0 ? <EmptyMsg>No goal data yet — goals are logged during match events.</EmptyMsg>
            : topScorers.map((p, i) => <StatRow key={p.id || i} player={p} i={i} statValue={n(p.goals)} statLabel="Goals" icon="" />)}
        </SurfCard>
      )}

      {playerTab === "assists" && (
        <SurfCard title="TOP ASSISTS" icon="🅰️">
          {topAssists.length === 0 ? <EmptyMsg>No assist data yet.</EmptyMsg>
            : topAssists.map((p, i) => <StatRow key={p.id || i} player={p} i={i} statValue={n(p.assists)} statLabel="Assists" icon="🅰️" />)}
        </SurfCard>
      )}

      {playerTab === "cards" && (
        <SurfCard title="CARDS" icon="🟨">
          {topCards.length === 0 ? <EmptyMsg>No card data yet.</EmptyMsg> : topCards.map((p, i) => (
            <div key={p.id || i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: `1px solid ${S.bdr}` }}>
              <span style={{ width: 26, fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: i < 3 ? accentColor : S.w4, textAlign: "center" }}>{i + 1}</span>
              <div style={{ width: 40, height: 40, borderRadius: "50%", background: S.surf2, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: S.w4 }}>{(p.display_name || "P")[0]}</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{p.display_name}</p>
                <p style={{ fontSize: 11, color: S.w4 }}>{p.team_name || p.club_name || "Club not assigned"}</p>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                {n(p.yellow_cards) > 0 && <span style={{ fontSize: 13, fontWeight: 700, color: "#fbbf24" }}>{n(p.yellow_cards)} 🟨</span>}
                {n(p.red_cards) > 0 && <span style={{ fontSize: 13, fontWeight: 700, color: "#ef4444" }}>{n(p.red_cards)} 🟥</span>}
              </div>
            </div>
          ))}
        </SurfCard>
      )}

      {playerTab === "penalties" && (
        <SurfCard title="PENALTY SCORERS" icon="🎯">
          {topPenalties.length === 0 ? <EmptyMsg>No penalty data yet.</EmptyMsg>
            : topPenalties.map((p, i) => <StatRow key={p.id || i} player={p} i={i} statValue={n(p.penalties)} statLabel="Pens" icon="🎯" />)}
        </SurfCard>
      )}

      {playerTab === "best" && (
        <SurfCard title="BEST PLAYER (MOTM AWARDS)" icon="⭐">
          {bestPlayerList.length === 0 ? <EmptyMsg>No Man of the Match awards recorded yet.</EmptyMsg> : bestPlayerList.map((p, i) => (
            <div key={p.name} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: `1px solid ${S.bdr}` }}>
              <span style={{ width: 26, fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: i < 3 ? accentColor : S.w4, textAlign: "center" }}>{i + 1}</span>
              <div style={{ width: 40, height: 40, borderRadius: "50%", background: S.surf2, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: S.w4 }}>{p.name[0]}</span>
              </div>
              <div style={{ flex: 1 }}><p style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{p.name}</p></div>
              <div style={{ textAlign: "center" }}>
                <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 22, color: i === 0 ? accentColor : "#fff", lineHeight: 1 }}>{p.count} ⭐</p>
                <p style={{ fontSize: 9, color: S.w3, fontWeight: 700, textTransform: "uppercase" }}>MOTM</p>
              </div>
            </div>
          ))}
        </SurfCard>
      )}

      {playerTab === "all" && (
        <SurfCard title={`ALL REGISTERED PLAYERS (${registeredPlayers.length})`} icon="👤">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10, marginTop: 8 }}>
            {registeredPlayers.slice(0, 40).map((p, i) => (
              <div key={p.id || i} style={{ background: S.surf2, borderRadius: 12, padding: "12px", display: "flex", gap: 10, alignItems: "center" }}>
                <div style={{ width: 36, height: 36, borderRadius: "50%", background: S.surf, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                  {p.photo_url ? <img src={p.photo_url} alt={p.display_name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: 12, fontWeight: 700, color: S.w4 }}>{(p.display_name || "P")[0]}</span>}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 12, fontWeight: 700, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.display_name}</p>
                  <p style={{ fontSize: 10, color: S.w4 }}>{p.team_name || p.club_name || "Club not assigned"} {p.jersey_number ? `#${p.jersey_number}` : ""}</p>
                </div>
              </div>
            ))}
          </div>
          {registeredPlayers.length > 40 && <p style={{ textAlign: "center", marginTop: 14, fontSize: 12, color: S.w4 }}>+{registeredPlayers.length - 40} more players</p>}
        </SurfCard>
      )}
    </div>
  );
}

function InfoItem({ label, value, link }) {
  return (
    <div style={{ background: S.surf2, borderRadius: 10, padding: 12 }}>
      <p style={{ fontSize: 10, fontWeight: 800, color: S.w3, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 3 }}>{label}</p>
      {link ? <a href={link} target="_blank" rel="noreferrer" style={{ fontSize: 13, fontWeight: 700, color: S.ac, textDecoration: "none" }}>{value}</a> : <p style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{value}</p>}
    </div>
  );
}
