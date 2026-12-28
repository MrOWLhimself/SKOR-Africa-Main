import { loadOptionalModule } from "@/lib/optionalModule";
import OptionalIntegrationBoundary from "@/components/system/OptionalIntegrationBoundary";
import React from "react";
import { canRenderBeforeAuth } from "@/lib/publicBootRoutes";
import OAuthConsent from "@/pages/OAuthConsent";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { queryClientInstance } from "@/lib/query-client";
import {
  BrowserRouter as Router,
  Route,
  Routes,
  Navigate,
  useLocation,
  useParams,
} from "react-router-dom";
import PageNotFound from "./lib/PageNotFound";
import { skor } from "@/api/skorClient";
import { AuthProvider, useAuth } from "@/lib/AuthContext";
import UserNotRegisteredError from "@/components/UserNotRegisteredError";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import {
  SubdomainNotFound,
  SubdomainPrivate,
  CustomDomainNotConfigured,
} from "@/components/subdomain/SubdomainPages";
import {
  classifyHostname,
  resolveSkorSubdomain,
  resolveSkorCustomDomain,
} from "@/lib/subdomainEngine";
import { isSuperAdmin } from "@/lib/permissionEngine";
import CookieConsent from "@/components/privacy/CookieConsent";
import GlobalSEO from "@/components/seo/GlobalSEO";
import { canonicalPath } from "@/lib/siteUrl";

const AnalyticsTracker = React.lazy(
  () => loadOptionalModule(() => import("@/components/analytics/AnalyticsTracker"), "analytics"),
);
const DailyStreakPrompt = React.lazy(
  () => loadOptionalModule(() => import("@/components/fan/DailyStreakPrompt"), "daily-streak"),
);
const PredictionResultCelebration = React.lazy(
  () => loadOptionalModule(() => import("@/components/predict/PredictionResultCelebration"), "prediction-celebration"),
);
const TrackingIntegrations = React.lazy(
  () => loadOptionalModule(() => import("@/components/analytics/TrackingIntegrations"), "tracking"),
);

// Mounts its children once the browser is idle after the first load (or after 2.5 s at the latest).
function AfterIdle({ children }) {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    let done = false;
    const go = () => { if (!done) { done = true; setReady(true); } };
    const start = () => {
      if ("requestIdleCallback" in window) window.requestIdleCallback(go, { timeout: 2500 });
      else setTimeout(go, 1200);
    };
    if (document.readyState === "complete") start(); else window.addEventListener("load", start, { once: true });
    const cap = setTimeout(go, 4000);
    return () => { done = true; clearTimeout(cap); window.removeEventListener("load", start); };
  }, []);
  return ready ? children : null;
}

// Old newsroom addresses move to SKOR News (/news). The server sends the same 301s; these cover in-app links.
function AuthorToNews() {
  const { author } = useParams();
  return <Navigate to={`/news/author/${encodeURIComponent(author)}`} replace />;
}
function OldNewsroom() {
  const { search } = useLocation();
  const p = new URLSearchParams(search);
  const edition = p.get("edition");
  const q = p.get("q");
  if (edition === "magazine" || edition === "analysis") return <Navigate to={`/news/${edition}`} replace />;
  return <Navigate to={q ? `/news/search?q=${encodeURIComponent(q)}` : "/news"} replace />;
}
function OldNewsroomPath({ prefix = "" }) {
  const params = useParams();
  const rest = params["*"] || params.slug || "";
  const { search } = useLocation();
  return <Navigate to={`/news${prefix}${rest ? `/${rest}` : ""}${search}`} replace />;
}
function ReportsRoute() {
  const { search } = useLocation();
  if (new URLSearchParams(search).has("tournament")) return <TournamentReports />;
  return <Navigate to={`/news/reports${search}`} replace />;
}

function LegacyCompetitionRedirect() {
  const { slug } = useParams();
  return <Navigate to={canonicalPath(`/competition/${slug || ""}`)} replace />;
}

function ClubAliasRedirect() {
  const { slug } = useParams();
  const { search, hash } = useLocation();
  return <Navigate to={`/club/${encodeURIComponent(slug || "")}${search}${hash}`} replace />;
}

// One club dashboard: the old simple "My Club" page now opens the Club Manager Dashboard (same ?club=).
// One player page: /player?id=… shows the new page; the owner's editing tools stay at /player?id=…&manage=1
// (and /player with no id, which opens your own profile).
function PlayerRoute() {
  const { search } = useLocation();
  const q = new URLSearchParams(search);
  return q.get("id") && q.get("manage") !== "1" ? <PlayerPage profileRef={q.get("id")} /> : <PlayerProfile />;
}

function MyClubRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/club-manager-dashboard${search}`} replace />;
}

function LegacyNewhopeClubRedirect() {
  return <Navigate to="/club/newhope-naija-football-club" replace />;
}

function LegacyMatchCentrePathRedirect() {
  const { matchId } = useParams();
  return (
    <Navigate
      to={matchId ? `/matches/${encodeURIComponent(matchId)}` : "/match-centre"}
      replace
    />
  );
}

function LegacyMatchQueryRedirect() {
  const location = useLocation();
  const matchId = new URLSearchParams(location.search).get("match");
  return (
    <Navigate
      to={matchId ? `/matches/${encodeURIComponent(matchId)}` : "/match-centre"}
      replace
    />
  );
}

function LegacyRefereeMatchRedirect() {
  const { matchId } = useParams();
  return (
    <Navigate
      to={
        matchId
          ? `/matches/${encodeURIComponent(matchId)}`
          : "/referee-dashboard"
      }
      replace
    />
  );
}

function LegacyMatchStatisticsRedirect() {
  const { matchId } = useParams();
  return (
    <Navigate
      to={
        matchId
          ? `/matches/${encodeURIComponent(matchId)}/statistics`
          : "/match-centre"
      }
      replace
    />
  );
}

function LegacyMatchReviewRedirect() {
  const { matchId } = useParams();
  return (
    <Navigate
      to={
        matchId
          ? `/matches/${encodeURIComponent(matchId)}/statistics`
          : "/match-centre"
      }
      replace
    />
  );
}

function LegacyOrganizerCompetitionRedirect() {
  const location = useLocation();
  return (
    <Navigate to={`/organizer/competition${location.search || ""}`} replace />
  );
}

function SeasonToTournamentRedirect() {
  const location = useLocation();
  const seasonId = new URLSearchParams(location.search).get("id");
  const { data: season, isLoading } = useQuery({
    queryKey: ["season-tournament-redirect", seasonId],
    queryFn: () => skor.entities.Season.filter({ id: seasonId }).then((rows) => rows?.[0] || null),
    enabled: !!seasonId,
  });
  if (!seasonId) return <Navigate to="/dashboard" replace />;
  if (isLoading) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Opening tournament…</div>;
  if (season?.competition_id) return <Navigate to={`/organizer/competition?id=${encodeURIComponent(season.competition_id)}&season=${encodeURIComponent(season.id)}`} replace />;
  if (season?.tournament_id) return <Navigate to={`/organizer/tournament?id=${encodeURIComponent(season.tournament_id)}`} replace />;
  return <SeasonManage />;
}

function LegacyTournamentDashboardRedirect() {
  const location = useLocation();
  return (
    <Navigate to={`/organizer/tournament${location.search || ""}`} replace />
  );
}

function LegacyAdminMatchLabRedirect() {
  const location = useLocation();
  const matchId = new URLSearchParams(location.search).get("match");
  return (
    <Navigate
      to={
        matchId
          ? `/admin/intelligence/match-lab/${encodeURIComponent(matchId)}`
          : "/admin"
      }
      replace
    />
  );
}

const AnimatedRoutesWrapper = () => {
  const { needsRoleSelection, isAuthenticated } = useAuth();
  const location = useLocation();

  // Redirect to role selection if user just logged in via social
  if (
    isAuthenticated &&
    needsRoleSelection &&
    ![
      "/select-role",
      "/join/team",
      "/auth/callback",
      "/gatig/registration-complete",
      "/gatig/school-registration-complete",
    ].includes(location.pathname)
  ) {
    return <Navigate to="/select-role" replace />;
  }

  return (
    <>
      <PWASplashScreen />
      <React.Suspense fallback={<RouteLoadingFallback />}>
        <AnimatedRoutes />
      </React.Suspense>
      <AfterIdle><React.Suspense fallback={null}><AppSetupSheet /></React.Suspense></AfterIdle>
      <AppFeel />
    </>
  );
};

// Shown briefly while a page's code is being fetched on-demand (see the
// React.lazy() page imports below). Pages are no longer all bundled into
// one giant file, so most navigations are instant after the first visit,
// but the very first time a given page is opened this fallback covers
// the short gap while its code downloads -- important on mobile networks.
function RouteLoadingFallback({ message = "Loading this page..." }) {
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => { const timer = window.setTimeout(() => setSlow(true), 10000); return () => window.clearTimeout(timer); }, []);
  return <main className="min-h-screen flex items-center justify-center px-6" style={{ background: "#0D1117", color: "#fff" }}><section className="max-w-sm text-center"><div aria-hidden="true" className="mx-auto w-8 h-8 border-2 border-white/10 border-t-primary rounded-full animate-spin"/><p role="status" className="mt-4 text-sm">{message}</p>{slow && <><p className="mt-3 text-sm text-white/60">This is taking longer than usual. Check your connection, then try again.</p><button type="button" onClick={() => window.location.reload()} className="mt-4 min-h-11 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-black">Try again</button></>}</section></main>;
}

// Pages
const GamesEditionPublic = React.lazy(() => import("@/pages/GamesEditionPublic"));
const Landing = React.lazy(() => import("@/pages/Landing"));
const Login = React.lazy(() => import("@/pages/Login"));
const Register = React.lazy(() => import("@/pages/Register"));
const AuthCallback = React.lazy(() => import("@/pages/AuthCallback"));
const ForgotPassword = React.lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = React.lazy(() => import("@/pages/ResetPassword"));
const SelectRole = React.lazy(() => import("@/pages/SelectRole"));
const Discover = React.lazy(() => import("@/pages/Discover"));
const SearchResults = React.lazy(() => import("@/pages/SearchResults"));
const TournamentView = React.lazy(() => import("@/pages/TournamentView"));
const Dashboard = React.lazy(() => import("@/pages/Dashboard"));
const FamilyAdsPreview = React.lazy(() => import("@/pages/FamilyAdsPreview"));
const Profile = React.lazy(() => import("@/pages/Profile"));
const PublicUserProfile = React.lazy(() => import("@/pages/PublicUserProfile"));
const Scout = React.lazy(() => import("@/pages/ScoutingPro"));
const Graphics = React.lazy(() => import("@/pages/Graphics"));
const TournamentRegister = React.lazy(
  () => import("@/pages/TournamentRegister"),
);
const Admin = React.lazy(() => import("@/pages/Admin"));
const AdminDataRepair = React.lazy(() => import("@/pages/AdminDataRepair"));
const AdminClubDataRepair = React.lazy(
  () => import("@/pages/AdminClubDataRepair"),
);
const PlayerProfile = React.lazy(() => import("@/pages/PlayerProfile"));
const PlayerIdentityHubV39 = React.lazy(
  () => import("@/pages/PlayerIdentityHubV39.jsx"),
);
const PlayerClaimAdminV39 = React.lazy(
  () => import("@/pages/PlayerClaimAdminV39.jsx"),
);
const NewsHub = React.lazy(() => import("@/pages/news/NewsHub"));
const NewsSlug = React.lazy(() => import("@/pages/news/NewsSlug"));
const NewsList = React.lazy(() => import("@/pages/news/NewsList"));
const NewsArticle = React.lazy(() => import("@/pages/news/NewsArticle"));
const RatingsExplainer = React.lazy(() => import("@/pages/news/RatingsExplainer"));
const CastOverlay = React.lazy(() => import("@/pages/CastOverlay"));
const SkorCastHelp = React.lazy(() => import("@/pages/SkorCastHelp"));
const AdminAds = React.lazy(() => import("@/pages/AdminAds"));
const PrivacyPolicy = React.lazy(() => import("@/pages/PrivacyPolicy"));
const TermsAndConditions = React.lazy(
  () => import("@/pages/TermsAndConditions"),
);
const About = React.lazy(() => import("@/pages/About"));
const Contact = React.lazy(() => import("@/pages/Contact"));
const EditorialPolicy = React.lazy(() => import("@/pages/EditorialPolicy"));
const WriteForSkor = React.lazy(() => import("@/pages/WriteForSkor"));
const CampusReps = React.lazy(() => import("@/pages/CampusReps"));
const AdminApplications = React.lazy(() => import("@/pages/AdminApplications"));
const HowItWorks = React.lazy(() => import("@/pages/HowItWorks.jsx"));
const HelpCentre = React.lazy(() => import("@/pages/HelpCentre"));
const CommunityGuidelines = React.lazy(
  () => import("@/pages/CommunityGuidelines"),
);
const ReportError = React.lazy(() => import("@/pages/ReportError"));
const CookiePolicy = React.lazy(() => import("@/pages/CookiePolicy"));
const OrganizerTerms = React.lazy(() => import("@/pages/OrganizerTerms"));
const CopyrightPolicy = React.lazy(() => import("@/pages/CopyrightPolicy"));
const MatchDay = React.lazy(() => import("@/pages/MatchDay"));
const MatchCentre = React.lazy(() => import("@/pages/MatchCentre"));
const MatchStatistics = React.lazy(() => import("@/pages/MatchStatistics"));
const CompareCentre = React.lazy(() => import("@/pages/CompareCentre"));
const CompetitionPlayerRankings = React.lazy(
  () => import("@/pages/CompetitionPlayerRankings"),
);
const RatingEngineAdmin = React.lazy(() => import("@/pages/RatingEngineAdmin"));
const CompetitionSyncManager = React.lazy(
  () => import("@/pages/CompetitionSyncManager"),
);
// The old manual check-in page is replaced by the match day gate.
function LegacyCheckInRedirect() {
  const location = useLocation();
  const match = new URLSearchParams(location.search).get("match");
  return <Navigate to={match ? `/gate?match=${encodeURIComponent(match)}` : "/dashboard"} replace />;
}
const SquadSubmit = React.lazy(() => import("@/pages/SquadSubmit"));
const OrganizerLineupReview = React.lazy(
  () => import("@/pages/OrganizerLineupReview"),
);
const MatchDocuments = React.lazy(() => import("@/pages/MatchDocuments"));
const PaperSheetEntry = React.lazy(() => import("@/pages/PaperSheetEntry"));
const PollPage = React.lazy(() => import("@/pages/PollPage"));
const FantasyPage = React.lazy(() => import("@/pages/FantasyPage"));
const TeamOfWeekPage = React.lazy(() => import("@/pages/TeamOfWeekPage"));
const PlayerPassPage = React.lazy(() => import("@/pages/PlayerPassPage"));
const MatchGatePage = React.lazy(() => import("@/pages/MatchGatePage"));
const FanCheckinPage = React.lazy(() => import("@/pages/FanCheckinPage"));
const CheckinPosterPage = React.lazy(() => import("@/pages/CheckinPosterPage"));
const PrintPassesPage = React.lazy(() => import("@/pages/PrintPassesPage"));
const AwardsPage = React.lazy(() => import("@/pages/AwardsPage"));
const FanProfilePage = React.lazy(() => import("@/pages/FanProfilePage"));
const SkorMatchDesk = React.lazy(() => import("@/pages/SkorMatchDesk"));
const AnalystVideoTagger = React.lazy(() => import("@/pages/AnalystVideoTagger"));
const DeskAccessGate = React.lazy(() => import("@/components/matchday/DeskAccessGate"));
const AdvancedMatchAnalystConsole = React.lazy(
  () => import("@/pages/AdvancedMatchAnalystConsole"),
);
const DocumentVerify = React.lazy(() => import("@/pages/DocumentVerify"));
const TournamentSettings = React.lazy(
  () => import("@/pages/TournamentSettings"),
);
const TournamentDashboard = React.lazy(
  () => import("@/pages/TournamentDashboard"),
);
const JoinTournament = React.lazy(() => import("@/pages/JoinTournament"));
const JoinTeam = React.lazy(() => import("@/pages/JoinTeam"));
const ClaimProfile = React.lazy(() => import("@/pages/ClaimProfile"));
const InstitutionAthleteRegistration = React.lazy(
  () => import("@/pages/InstitutionAthleteRegistration"),
);
const InstitutionClaim = React.lazy(() => import("@/pages/InstitutionClaim"));
const InstitutionCommand = React.lazy(
  () => import("@/pages/InstitutionCommand"),
);
const InstitutionDirectors = React.lazy(() => import("@/pages/InstitutionDirectors.jsx"));
const InstitutionDirectorProfile = React.lazy(() => import("@/pages/InstitutionDirectorProfile.jsx"));
const BabcockSportsPortal = React.lazy(() => import("@/pages/BabcockSportsPortal"));
const InstitutionPublic = React.lazy(() => import("@/pages/InstitutionPublic"));
const InstitutionAnnualReport = React.lazy(() => import("@/pages/InstitutionAnnualReport"));
const InstitutionFollowerOnboarding = React.lazy(() => import("@/pages/InstitutionFollowerOnboarding"));
const InstitutionGamesDestination = React.lazy(() => import("@/pages/InstitutionGamesDestination"));
const InstitutionHistory = React.lazy(
  () => import("@/pages/InstitutionHistory"),
);
const InstitutionSport = React.lazy(() => import("@/pages/InstitutionSport"));
const InstitutionAwards = React.lazy(() => import("@/pages/InstitutionAwards"));
const CommercialProducts = React.lazy(
  () => import("@/pages/CommercialProducts"),
);
const NetworkExperience = React.lazy(() => import("@/pages/NetworkExperience"));
const NetworkEmbed = React.lazy(() => import("@/pages/NetworkEmbed"));
const NetworkIntelligenceAdmin = React.lazy(
  () => import("@/pages/NetworkIntelligenceAdmin"),
);
const InstitutionBilling = React.lazy(
  () => import("@/pages/InstitutionBilling"),
);
const Pricing = React.lazy(() => import("@/pages/Pricing"));
const ClubPricing = React.lazy(
  () => import("@/components/club/ClubPricingPlans"),
);
const ClubProWelcome = React.lazy(() => import("@/pages/ClubProWelcome"));
const CompetitionHallOfFame = React.lazy(
  () => import("@/pages/CompetitionHallOfFame"),
);
const CompetitionIntelligence = React.lazy(
  () => import("@/pages/CompetitionIntelligence"),
);
const ClubJoin = React.lazy(() => import("@/pages/ClubJoin"));
const CompetitionClubJoin = React.lazy(
  () => import("@/pages/CompetitionClubJoin"),
);
const CompetitionSite = React.lazy(() => import("@/pages/CompetitionSite"));
// CompetitionSite also used by SubdomainSiteRouter for competition microsite routing
const Wallet = React.lazy(() => import("@/pages/Wallet"));
const ScoutDashboard = React.lazy(
  () => import("@/pages/PlayerIntelligenceDashboard"),
);
const SkorID = React.lazy(() => import("@/pages/SkorID"));
const CompetitionDashboard = React.lazy(
  () => import("@/pages/CompetitionDashboard"),
);
const SeasonManage = React.lazy(() => import("@/pages/SeasonManage"));
const AthleticsMeet = React.lazy(() => import("@/pages/AthleticsMeet"));
const AthleticsManage = React.lazy(() => import("@/pages/AthleticsManage"));
const AthleticsEvent = React.lazy(() => import("@/pages/AthleticsEvent"));
const AthleticsRegister = React.lazy(() => import("@/pages/AthleticsRegister"));
const AthleticsAthlete = React.lazy(() => import("@/pages/AthleticsAthlete"));
const BasketballTournament = React.lazy(
  () => import("@/pages/BasketballTournament"),
);
const BasketballManage = React.lazy(() => import("@/pages/BasketballManage"));
const BasketballGame = React.lazy(() => import("@/pages/BasketballGame"));
const BasketballBoxScorePrint = React.lazy(() => import("@/pages/BasketballBoxScorePrint"));
const BasketballStatDeskPage = React.lazy(() => import("@/pages/BasketballStatDeskPage"));
const SetSportStatDeskPage = React.lazy(() => import("@/pages/SetSportStatDeskPage"));
const SetSportReport = React.lazy(() => import("@/pages/SetSportReport"));
const AthleteEntry = React.lazy(() => import("@/pages/AthleteEntry"));
const TieConsolePage = React.lazy(() => import("@/pages/TieConsolePage"));
const TieReport = React.lazy(() => import("@/pages/TieReport"));
const AthleticsReport = React.lazy(() => import("@/pages/AthleticsReport"));
const SportsHub = React.lazy(() => import("@/pages/SportsHub"));
const SportEnginePage = React.lazy(() => import("@/pages/SportEnginePage"));
const DemoCentre = React.lazy(() => import("@/pages/DemoCentre"));
const ReportsLibrary = React.lazy(() => import("@/pages/ReportsLibrary"));
const ReportViewer = React.lazy(() => import("@/pages/ReportViewer"));
const DemoSportPage = React.lazy(() => import("@/pages/DemoCentre").then((m) => ({ default: m.DemoSportPage })));
const RecordsHub = React.lazy(() => import("@/pages/RecordsHub"));
const CaseStudies = React.lazy(() => import("@/pages/CaseStudies"));
const SportEmbed = React.lazy(() => import("@/pages/SportEmbed"));
const WidgetBuilder = React.lazy(() => import("@/pages/WidgetBuilder"));
const Developers = React.lazy(() => import("@/pages/Developers"));
const CardStudio = React.lazy(() => import("@/pages/CardStudio"));
const ShareCardPage = React.lazy(() => import("@/pages/ShareCardPage"));
const MyCards = React.lazy(() => import("@/pages/MyCards"));
const SocialDesk = React.lazy(() => import("@/pages/SocialDesk"));
const Ambassadors = React.lazy(() => import("@/pages/Ambassadors"));
const AthleteEntriesReview = React.lazy(() => import("@/pages/AthleteEntriesReview"));
const MyTeams = React.lazy(() => import("@/pages/MyTeams"));
const OrganizerEarnings = React.lazy(() => import("@/pages/OrganizerEarnings"));
const OrganizerAcquisition = React.lazy(
  () => import("@/pages/OrganizerAcquisition"),
);
const OrganizerReferralDashboard = React.lazy(
  () => import("@/pages/OrganizerReferralDashboard"),
);
const TournamentAnalytics = React.lazy(
  () => import("@/pages/TournamentAnalytics"),
);
const AdvancedFeaturesDemo = React.lazy(
  () => import("@/pages/AdvancedFeaturesDemo"),
);
const CreateSingleMatch = React.lazy(() => import("@/pages/CreateSingleMatch"));
const SingleMatchEvent = React.lazy(() => import("@/pages/SingleMatchEvent"));
const SingleMatchManage = React.lazy(() => import("@/pages/SingleMatchManage"));
const RankingsCentre = React.lazy(() => import("@/pages/RankingsCentre"));
const SponsorPortal = React.lazy(() => import("@/pages/SponsorPortal"));
const Partnerships = React.lazy(() => import("@/pages/Partnerships"));
const SponsorCommandCenter = React.lazy(
  () => import("@/pages/SponsorCommandCenter"),
);
const SponsorReport = React.lazy(() => import("@/pages/SponsorReport"));
const IdentityCommandCenter = React.lazy(
  () => import("@/pages/IdentityCommandCenter"),
);
const FootballCommand = React.lazy(() => import("@/pages/FootballCommand"));
const AdminPlayerRepair = React.lazy(() => import("@/pages/AdminPlayerRepair"));
const FanZone = React.lazy(() => import("@/pages/FanZone"));
const Players = React.lazy(() => import("@/pages/Players"));
const Clubs = React.lazy(() => import("@/pages/Clubs"));
const AppSetupSheet = React.lazy(() => import("@/components/pwa/AppSetupSheet"));
const GetApp = React.lazy(() => import("@/pages/GetApp.jsx"));
const Plans = React.lazy(() => import("@/pages/Plans.jsx"));
import PWASplashScreen from "@/components/pwa/PWASplashScreen";
import AppFeel from "@/components/pwa/AppFeel";
const ClubManagerDashboard = React.lazy(
  () => import("@/pages/ClubManagerDashboard"),
);
const ClubAnalysisReport = React.lazy(
  () => import("@/pages/ClubAnalysisReport"),
);
const TeamPublicRedirect = React.lazy(
  () => import("@/pages/TeamPublicRedirect"),
);
const PlayerTransferConsent = React.lazy(
  () => import("@/pages/PlayerTransferConsent"),
);
const ClubOSWorkspace = React.lazy(() => import("@/pages/ClubOSWorkspace.jsx"));
const ClubGrowthWorkspaceV37 = React.lazy(
  () => import("@/pages/ClubGrowthWorkspaceV37.jsx"),
);
const ClubGovernanceV38 = React.lazy(
  () => import("@/pages/ClubGovernanceV38.jsx"),
);
const ClubTrialsDiscoveryV38 = React.lazy(
  () => import("@/pages/ClubTrialsDiscoveryV38.jsx"),
);
const PlayerMovementVerificationV38 = React.lazy(
  () => import("@/pages/PlayerMovementVerificationV38.jsx"),
);
const ClubEmbedV37 = React.lazy(() => import("@/pages/ClubEmbedV37.jsx"));
const ClubTrialsPublicV37 = React.lazy(
  () => import("@/pages/ClubTrialsPublicV37.jsx"),
);
const ClubPublicSiteV36 = React.lazy(
  () => import("@/pages/ClubPublicSiteV36.jsx"),
);
const ClubVerificationAdminV36 = React.lazy(
  () => import("@/pages/ClubVerificationAdminV36.jsx"),
);
const ClubCommercialAdminV7210 = React.lazy(
  () => import("@/pages/ClubCommercialAdminV7210.jsx"),
);
const PlatformCapabilities = React.lazy(
  () => import("@/pages/PlatformCapabilities.jsx"),
);
const TelegramMiniAppV41 = React.lazy(
  () => import("@/pages/TelegramMiniAppV41.jsx"),
);
const AfricaReadinessAdminV43 = React.lazy(
  () => import("@/pages/AfricaReadinessAdminV43.jsx"),
);
const GatigEventDayControl = React.lazy(
  () => import("@/pages/GatigEventDayControl"),
);
const ClubAcademyOS = React.lazy(() => import("@/pages/ClubAcademyOS.jsx"));
const OrganizerReport = React.lazy(() => import("@/pages/OrganizerReport"));
const OrganizerHub = React.lazy(() => import("@/pages/OrganizerHub"));
const EmailLogs = React.lazy(() => import("@/pages/EmailLogs"));
const AdminNewsroom = React.lazy(() => import("@/pages/AdminNewsroom"));
const NewsroomDeskGate = React.lazy(() => import("@/components/newsroom/NewsroomDeskGate"));
const AdminSystemHealth = React.lazy(() => import("@/pages/AdminSystemHealth"));
const AdminIntegrityOperations = React.lazy(() => import("@/pages/AdminIntegrityOperations"));
const MatchDataIntegrity = React.lazy(
  () => import("@/pages/MatchDataIntegrity"),
);
const SupportAccessDiagnostics = React.lazy(
  () => import("@/pages/SupportAccessDiagnostics"),
);
const PlatformDataConsistency = React.lazy(
  () => import("@/pages/PlatformDataConsistency"),
);
const SportPredictions = React.lazy(() => import("@/pages/SportPredictions.jsx"));
const PredictionCenter = React.lazy(
  () => import("@/pages/PredictionCenter.jsx"),
);
const FanLeaderboard = React.lazy(() => import("@/pages/FanLeaderboard.jsx"));
const FanLeaguePage = React.lazy(() => import("@/pages/FanLeaguePage.jsx"));
const FanLeagueHub = React.lazy(() => import("@/pages/FanLeagueHub.jsx"));
const FanLeagueCheckin = React.lazy(() => import("@/pages/FanLeagueCheckin.jsx"));
const PlayerPage = React.lazy(() => import("@/pages/PlayerPage.jsx"));
const PlayerCV = React.lazy(() => import("@/pages/PlayerCV.jsx"));
const AdminPlayerVerification = React.lazy(() => import("@/pages/AdminPlayerVerification.jsx"));
const CertificateVerify = React.lazy(() => import("@/pages/CertificateVerify.jsx"));
const CertificateGift = React.lazy(() => import("@/pages/CertificateGift.jsx"));
const MyCertificates = React.lazy(() => import("@/pages/MyCertificates.jsx"));
const CompleteProfile = React.lazy(() => import("@/pages/CompleteProfile.jsx"));
const AdminPrintOrders = React.lazy(() => import("@/pages/AdminPrintOrders.jsx"));
const BallersHome = React.lazy(() => import("@/pages/BallersHome.jsx"));
const StreetSetPage = React.lazy(() => import("@/pages/StreetSetPage.jsx"));
const OrganizerMatchDay = React.lazy(() => import("@/pages/OrganizerMatchDay.jsx"));
const FanMissions = React.lazy(() => import("@/pages/FanMissions.jsx"));
const RewardsMarketplace = React.lazy(
  () => import("@/pages/RewardsMarketplace.jsx"),
);
const SkorPulse = React.lazy(() => import("@/pages/SkorPulse.jsx"));
const BrandConsoleV50 = React.lazy(() => import("@/pages/BrandConsoleV50.jsx"));
const NotificationsV51 = React.lazy(
  () => import("@/pages/NotificationsV51.jsx"),
);
const FanLeaderboardsV51 = React.lazy(
  () => import("@/pages/FanLeaderboardsV51.jsx"),
);
const CompetitionAutomationV51 = React.lazy(
  () => import("@/pages/CompetitionAutomationV51.jsx"),
);
const AccountSecurityV51 = React.lazy(
  () => import("@/pages/AccountSecurityV51.jsx"),
);
const ClubCommercialV51 = React.lazy(
  () => import("@/pages/ClubCommercialV51.jsx"),
);
const PlatformReadinessV51 = React.lazy(
  () => import("@/pages/PlatformReadinessV51.jsx"),
);
const PredictionShareLanding = React.lazy(
  () => import("@/pages/PredictionShareLanding.jsx"),
);
const PredictionInfluenceLeaderboard = React.lazy(
  () => import("@/pages/PredictionInfluenceLeaderboard.jsx"),
);
const PredictionGrowthAnalytics = React.lazy(
  () => import("@/pages/PredictionGrowthAnalytics.jsx"),
);
const GatigHub = React.lazy(() => import("@/pages/GatigHub.jsx"));
const GatigHistory = React.lazy(() => import("@/pages/GatigHistory.jsx"));
const GatigResultsCentre = React.lazy(
  () => import("@/pages/GatigResultsCentre.jsx"),
);
const GatigAthletes = React.lazy(() => import("@/pages/GatigAthletes.jsx"));
const GatigRecords = React.lazy(() => import("@/pages/GatigRecords.jsx"));
const GatigAwards = React.lazy(() => import("@/pages/GatigAwards.jsx"));
const GatigPlayerOfMatch = React.lazy(
  () => import("@/pages/GatigPlayerOfMatch.jsx"),
);
const GatigAthleteCareer = React.lazy(
  () => import("@/pages/GatigAthleteCareer.jsx"),
);
const GatigAwardsAdmin = React.lazy(
  () => import("@/pages/GatigAwardsAdmin.jsx"),
);
const Eko2026Portal = React.lazy(() => import("@/pages/Eko2026Portal.jsx"));
const Eko2026CommandCenter = React.lazy(
  () => import("@/pages/Eko2026CommandCenter.jsx"),
);
const Eko2026PitchEntry = React.lazy(
  () => import("@/pages/Eko2026PitchEntry.jsx"),
);
const Eko2026Presentation = React.lazy(
  () => import("@/pages/Eko2026Presentation.jsx"),
);
const FasuPhaseOne = React.lazy(() => import("@/pages/FasuPhaseOne.jsx"));
const Waug2026Portal = React.lazy(() => import("@/pages/Waug2026Portal.jsx"));
const Nuga28Portal = React.lazy(() => import("@/pages/Nuga28Portal.jsx"));
const Nuga28CommandCenter = React.lazy(
  () => import("@/pages/Nuga28CommandCenter.jsx"),
);
const Nuga28PitchEntry = React.lazy(
  () => import("@/pages/Nuga28PitchEntry.jsx"),
);
const Nuga28Presentation = React.lazy(
  () => import("@/pages/Nuga28Presentation.jsx"),
);
const NpflPartnership = React.lazy(() => import("@/pages/NpflPartnership.jsx"));
const NpflLeaguePortal = React.lazy(
  () => import("@/pages/NpflLeaguePortal.jsx"),
);
const NpflMatchCentre = React.lazy(() => import("@/pages/NpflMatchCentre.jsx"));
const NpflSeasonArchive = React.lazy(
  () => import("@/pages/NpflSeasonArchive.jsx"),
);
const NpflPitch = React.lazy(() => import("@/pages/NpflPitch.jsx"));
const SlpluPartnership = React.lazy(
  () => import("@/pages/SlpluPartnership.jsx"),
);
const SlpluPitch = React.lazy(() => import("@/pages/SlpluPitch.jsx"));
const Nuga28PilotScope = React.lazy(
  () => import("@/pages/Nuga28PilotScope.jsx"),
);
const Nuga28MeetingKit = React.lazy(
  () => import("@/pages/Nuga28MeetingKit.jsx"),
);
const GatigSport = React.lazy(() => import("@/pages/GatigSport.jsx"));
const GatigInstitutionMedals = React.lazy(
  () => import("@/pages/GatigInstitutionMedals.jsx"),
);
const GatigCommandCenter = React.lazy(
  () => import("@/pages/GatigCommandCenter.jsx"),
);
const GatigDataControl = React.lazy(
  () => import("@/pages/GatigDataControl.jsx"),
);
const GatigSportStatistics = React.lazy(
  () => import("@/pages/GatigSportStatistics.jsx"),
);
const GatigAnalytics = React.lazy(() => import("@/pages/GatigAnalytics.jsx"));
const GatigFanZone = React.lazy(() => import("@/pages/GatigFanZone.jsx"));
const GatigMOTM = React.lazy(() => import("@/pages/GatigMOTM.jsx"));
const GatigOfficialDataOnboarding = React.lazy(
  () => import("@/pages/GatigOfficialDataOnboarding.jsx"),
);
const GatigRegistrationCenter = React.lazy(
  () => import("@/pages/GatigRegistrationCenter.jsx"),
);
const GatigResultsMedals = React.lazy(
  () => import("@/pages/GatigResultsMedals.jsx"),
);
const GatigSportEngineCenter = React.lazy(
  () => import("@/pages/GatigSportEngineCenter.jsx"),
);
const GatigSportRuntimeManage = React.lazy(
  () => import("@/pages/GatigSportRuntimeManage.jsx"),
);
const SportEngineRegistry = React.lazy(
  () => import("@/pages/SportEngineRegistry.jsx"),
);
const SportEngineTournamentManage = React.lazy(
  () => import("@/pages/SportEngineTournamentManage.jsx"),
);
const UniversalSportEngineConsole = React.lazy(
  () => import("@/pages/UniversalSportEngineConsole.jsx"),
);
const UniversalSportEventCentre = React.lazy(
  () => import("@/pages/UniversalSportEventCentre.jsx"),
);
const CompetitionWizard = React.lazy(
  () => import("@/pages/CompetitionWizard.jsx"),
);
const SportRulesRegistry = React.lazy(
  () => import("@/pages/SportRulesRegistry.jsx"),
);
const SportDrawCenter = React.lazy(() => import("@/pages/SportDrawCenter.jsx"));
const SportHistoryCenter = React.lazy(
  () => import("@/pages/SportHistoryCenter.jsx"),
);
const PlayerIdentityHealth = React.lazy(
  () => import("@/pages/PlayerIdentityHealth.jsx"),
);
const GatigScheduleOperations = React.lazy(
  () => import("@/pages/GatigScheduleOperations.jsx"),
);
const GatigAthleteRegistration = React.lazy(
  () => import("@/pages/GatigAthleteRegistration.jsx"),
);
const GatigRegistrationComplete = React.lazy(
  () => import("@/pages/GatigRegistrationComplete.jsx"),
);
const GatigAthleteSelfService = React.lazy(
  () => import("@/pages/GatigAthleteSelfService.jsx"),
);
const GatigSchoolRoom = React.lazy(() => import("@/pages/GatigSchoolRoom.jsx"));
const GatigSchoolRegister = React.lazy(
  () => import("@/pages/GatigSchoolRegister.jsx"),
);
const GatigSchoolRegistrationComplete = React.lazy(
  () => import("@/pages/GatigSchoolRegistrationComplete.jsx"),
);
const GatigSchoolAccess = React.lazy(
  () => import("@/pages/GatigSchoolAccess.jsx"),
);
const GatigAccreditationCenter = React.lazy(
  () => import("@/pages/GatigAccreditationCenter.jsx"),
);
const GatigAccreditationVerify = React.lazy(
  () => import("@/pages/GatigAccreditationVerify.jsx"),
);
const CompetitionOperations = React.lazy(
  () => import("@/pages/CompetitionOperations.jsx"),
);
const CredentialVerify = React.lazy(
  () => import("@/pages/CredentialVerify.jsx"),
);
const MediaCommandCenter = React.lazy(
  () => import("@/pages/MediaCommandCenter.jsx"),
);
const ContributorStudio = React.lazy(
  () => import("@/pages/ContributorStudio.jsx"),
);
const MediaMarketplace = React.lazy(
  () => import("@/pages/MediaMarketplace.jsx"),
);
const MediaOAuthCallback = React.lazy(
  () => import("@/pages/MediaOAuthCallback.jsx"),
);
const AthleteMediaDiscovery = React.lazy(
  () => import("@/pages/AthleteMediaDiscovery.jsx"),
);
const MediaLicenseVerify = React.lazy(
  () => import("@/pages/MediaLicenseVerify.jsx"),
);
const ProductionSecurityCenter = React.lazy(
  () => import("@/pages/ProductionSecurityCenter.jsx"),
);
const PartnerGrowthCenter = React.lazy(
  () => import("@/pages/PartnerGrowthCenter.jsx"),
);
const DataDistributionCenter = React.lazy(
  () => import("@/pages/DataDistributionCenter.jsx"),
);
const PlatformControlV31 = React.lazy(
  () => import("@/pages/PlatformControlV31.jsx"),
);
const CompetitionRegistryAdminV33 = React.lazy(
  () => import("@/pages/CompetitionRegistryAdminV33.jsx"),
);
const UniversalCompetitionPortalV33 = React.lazy(
  () => import("@/pages/UniversalCompetitionPortalV33.jsx"),
);
const EmbedWidgetV31 = React.lazy(() => import("@/pages/EmbedWidgetV31.jsx"));
const PartnerDemoV31 = React.lazy(() => import("@/pages/PartnerDemoV31.jsx"));
const PartnerActivationV32 = React.lazy(
  () => import("@/pages/PartnerActivationV32.jsx"),
);
const GatigBackupCenter = React.lazy(
  () => import("@/pages/GatigBackupCenter.jsx"),
);
const GatigPredictions = React.lazy(
  () => import("@/pages/GatigPredictions.jsx"),
);
const GatigPredictionControl = React.lazy(
  () => import("@/pages/GatigPredictionControl.jsx"),
);
const GatigGraphicsCenter = React.lazy(
  () => import("@/pages/GatigGraphicsCenter.jsx"),
);
const GatigOfficialReport = React.lazy(
  () => import("@/pages/GatigOfficialReport.jsx"),
);
const GatigQAConsole = React.lazy(() => import("@/pages/GatigQAConsole.jsx"));
const GatigIntegrationsCenter = React.lazy(
  () => import("@/pages/GatigIntegrationsCenter.jsx"),
);
const Referees = React.lazy(() => import("@/pages/Referees"));
const RefereeProfilePublic = React.lazy(() => import("@/pages/RefereeProfile"));
const RefereeDashboard = React.lazy(() => import("@/pages/RefereeDashboard"));
const RefereeOnboarding = React.lazy(() => import("@/pages/RefereeOnboarding"));
const RefereeMatchConsole = React.lazy(() => import("@/pages/RefereeMatchConsole"));
const RefereeReport = React.lazy(() => import("@/pages/RefereeReport"));
const RefereeRecords = React.lazy(() => import("@/pages/RefereeRecords"));
const StationDesk = React.lazy(() => import("@/pages/StationDesk"));
const RefereeCredentials = React.lazy(() => import("@/pages/RefereeCredentials"));
const MatchAssessment = React.lazy(() => import("@/pages/MatchAssessment"));
const CommissionerReport = React.lazy(() => import("@/pages/CommissionerReport"));
const AssociationWorkspace = React.lazy(() => import("@/pages/AssociationWorkspace"));
const ConfirmOfficial = React.lazy(() => import("@/pages/ConfirmOfficial"));
const AdminAssociations = React.lazy(() => import("@/pages/AdminAssociations"));
const AdminMatchAnalysts = React.lazy(() => import("@/pages/AdminMatchAnalysts"));
const AdminCompetitionLeads = React.lazy(() => import("@/pages/AdminCompetitionLeads"));
const TournamentReports = React.lazy(() => import("@/pages/TournamentReports"));
const CompetitionReportPublic = React.lazy(
  () => import("@/pages/CompetitionReportPublic"),
);
const Coaches = React.lazy(() => import("@/pages/Coaches"));
const CoachCV = React.lazy(() => import("@/pages/CoachCV"));
const CoachHub = React.lazy(() => import("@/pages/CoachHub"));
const OpponentReport = React.lazy(() => import("@/pages/OpponentReport"));
const CoachSquad = React.lazy(() => import("@/pages/CoachSquad"));
const CoachMatchReport = React.lazy(() => import("@/pages/CoachMatchReport"));
const Venues = React.lazy(() => import("@/pages/Venues"));
const VenuePage = React.lazy(() => import("@/pages/VenuePage"));
const MOTMRecords = React.lazy(() => import("@/pages/MOTMRecords"));
const ScoutingPro = React.lazy(() => import("@/pages/ScoutingPro"));
const SeasonReview = React.lazy(() => import("@/pages/SeasonReview"));
const ShareCentre = React.lazy(() => import("@/pages/ShareCentre"));
const DigitalIdentity = React.lazy(() => import("@/pages/DigitalIdentity"));
const SocialMetadataControl = React.lazy(
  () => import("@/pages/SocialMetadataControl"),
);

const AnimatedRoutes = () => {
  const { user } = useAuth();
  const location = useLocation();

  return (
    // Routes render directly. The previous keyed AnimatePresence wrapper
    // remounted the whole layout on every navigation and added ~600ms of
    // exit/enter animation before each page appeared.
    <>
        <Routes location={location}>
          {/* Auth pages — no layout */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/oauth/consent" element={<OAuthConsent />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/select-role" element={<SelectRole />} />

          {/* Keyless sport widget for partner sites: no navbar, framing allowed under /embed/. */}
          <Route path="/embed/sport" element={<SportEmbed />} />
          {/* Skor Cast OBS overlay: transparent, no layout. */}
          <Route path="/cast/:matchId" element={<CastOverlay />} />

          {/* Public pages with layout */}
          <Route element={<AppLayout />}>
            <Route path="/" element={<Landing />} />
            <Route path="/discover" element={<Discover />} />
            <Route
              path="/institutions"
              element={<NetworkExperience mode="institutions" />}
            />
            <Route
              path="/institution-compare"
              element={<NetworkExperience mode="compare" />}
            />
            <Route
              path="/sports-schedule"
              element={<NetworkExperience mode="schedule" />}
            />
            <Route path="/live" element={<NetworkExperience mode="live" />} />
            <Route
              path="/results"
              element={<NetworkExperience mode="results" />}
            />
            <Route
              path="/athletes"
              element={<NetworkExperience mode="athletes" />}
            />
            <Route
              path="/institution-rankings"
              element={<NetworkExperience mode="rankings" />}
            />
            <Route
              path="/institution-leaderboards"
              element={<NetworkExperience mode="leaders" />}
            />
            <Route
              path="/trending-athletes"
              element={<NetworkExperience mode="trending" />}
            />
            <Route
              path="/opportunities"
              element={<NetworkExperience mode="opportunities" />}
            />
            <Route path="/my-skor" element={<NetworkExperience mode="my" />} />
            <Route
              path="/sports-search"
              element={<NetworkExperience mode="search" />}
            />
            <Route path="/embed/network" element={<NetworkEmbed />} />
            <Route path="/manager" element={<Navigate to="/" replace />} />
            <Route
              path="/competitions"
              element={<Navigate to="/discover" replace />}
            />
            <Route
              path="/competitions/:slug"
              element={<LegacyCompetitionRedirect />}
            />
            <Route
              path="/competition/gatig-2026"
              element={<Navigate to="/gatig" replace />}
            />
            <Route
              path="/competition/nuga-unical-2026"
              element={<Navigate to="/nuga28" replace />}
            />
            <Route
              path="/competition/:slug"
              element={<UniversalCompetitionPortalV33 />}
            />
            <Route path="/search" element={<SearchResults />} />
            <Route path="/report/:slug" element={<CompetitionReportPublic />} />
            <Route path="/tournament" element={<TournamentView />} />
            <Route path="/tournament/:slug" element={<TournamentView />} />
            <Route path="/poll/:code" element={<PollPage />} />
            <Route path="/fantasy/:tournamentId" element={<FantasyPage />} />
            <Route path="/team-of-the-week/:tournamentId" element={<TeamOfWeekPage />} />
            <Route path="/pass/:code" element={<PlayerPassPage />} />
            <Route path="/gate" element={<MatchGatePage />} />
            <Route path="/checkin/:matchId" element={<FanCheckinPage />} />
            <Route path="/checkin-poster/:matchId" element={<CheckinPosterPage />} />
            <Route path="/passes" element={<PrintPassesPage />} />
            <Route path="/awards/:tournamentId" element={<AwardsPage />} />
            <Route path="/fan" element={<FanProfilePage />} />
            <Route path="/scout" element={<Scout />} />
            <Route
              path="/tournament/register"
              element={<TournamentRegister />}
            />
            <Route
              path="/competition/:slug/register"
              element={<TournamentRegister />}
            />
            <Route path="/player" element={<PlayerRoute />} />
            <Route path="/player/cv" element={<PlayerCV />} />
            <Route path="/player/cv/:slug" element={<PlayerCV />} />
            <Route path="/blog" element={<OldNewsroom />} />
            <Route path="/blog/:slug" element={<OldNewsroomPath />} />
            <Route path="/newsroom/preview/:slug" element={<OldNewsroomPath prefix="/preview" />} />
            <Route path="/about" element={<About />} />
            <Route path="/platform" element={<PlatformCapabilities />} />
            <Route path="/telegram-app" element={<TelegramMiniAppV41 />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/editorial-policy" element={<EditorialPolicy />} />
            <Route path="/write-for-skor" element={<WriteForSkor />} />
            <Route path="/campus-reps" element={<CampusReps />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/help" element={<HelpCentre />} />
            <Route path="/help-centre" element={<Navigate to="/help" replace />} />
            <Route
              path="/community-guidelines"
              element={<CommunityGuidelines />}
            />
            <Route path="/report-error" element={<ReportError />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsAndConditions />} />
            <Route path="/cookies" element={<CookiePolicy />} />
            <Route path="/organizer-terms" element={<OrganizerTerms />} />
            <Route path="/copyright" element={<CopyrightPolicy />} />
            <Route path="/fixtures" element={<Navigate to="/match-centre" replace />} />
            <Route path="/explore" element={<Navigate to="/discover" replace />} />
            <Route path="/reports" element={<ReportsRoute />} />
            <Route path="/reports/:slug" element={<OldNewsroomPath prefix="/reports" />} />
            <Route path="/match-centre" element={<MatchCentre />} />
            <Route
              path="/match-centre/:matchId"
              element={<LegacyMatchCentrePathRedirect />}
            />
            <Route
              path="/matches"
              element={<Navigate to="/match-centre" replace />}
            />
            <Route path="/matches/:matchId" element={<MatchDay />} />
            <Route
              path="/matches/:matchId/statistics"
              element={<MatchStatistics />}
            />
            <Route
              path="/match/:matchId/statistics"
              element={<LegacyMatchStatisticsRedirect />}
            />
            <Route
              path="/competition/:tournamentId/player-rankings"
              element={<CompetitionPlayerRankings />}
            />
            <Route
              path="/admin/player-rating-engine"
              element={
                isSuperAdmin(user) ? (
                  <ProtectedRoute>
                    <RatingEngineAdmin />
                  </ProtectedRoute>
                ) : (
                  <PageNotFound />
                )
              }
            />
            <Route
              path="/match/:matchId/review"
              element={<LegacyMatchReviewRedirect />}
            />
            <Route path="/rankings" element={<RankingsCentre />} />
            <Route path="/compare" element={<CompareCentre />} />
            <Route path="/referees" element={<Referees />} />
            <Route path="/referee/:id" element={<RefereeProfilePublic />} />
            <Route path="/coaches" element={<Coaches />} />
            <Route path="/coach" element={<ProtectedRoute><CoachHub /></ProtectedRoute>} />
            <Route path="/certificate/:code" element={<CertificateVerify />} />
            <Route path="/certificates" element={<ProtectedRoute><MyCertificates /></ProtectedRoute>} />
            <Route path="/certificates/orders" element={<ProtectedRoute><MyCertificates /></ProtectedRoute>} />
            <Route path="/certificates/:id" element={<ProtectedRoute><CertificateGift /></ProtectedRoute>} />
            <Route path="/profile/complete" element={<ProtectedRoute><CompleteProfile /></ProtectedRoute>} />
            <Route path="/coach/report" element={<ProtectedRoute><OpponentReport /></ProtectedRoute>} />
            <Route path="/coach/squad" element={<ProtectedRoute><CoachSquad /></ProtectedRoute>} />
            <Route path="/coach/match-report" element={<ProtectedRoute><CoachMatchReport /></ProtectedRoute>} />
            <Route path="/coach/:id" element={<CoachCV />} />
            <Route path="/venues" element={<Venues />} />
            <Route path="/venue/:slug" element={<VenuePage />} />
            <Route path="/records" element={<RecordsHub />} />
            <Route path="/app" element={<GetApp />} />
            <Route path="/plans" element={<Plans />} />
            <Route path="/premium" element={<Navigate to="/plans" replace />} />
            <Route path="/download" element={<Navigate to="/app" replace />} />
            <Route path="/install" element={<Navigate to="/app" replace />} />
            <Route path="/records/motm" element={<MOTMRecords />} />
            <Route path="/sport-history" element={<SportHistoryCenter />} />
            <Route path="/season-review" element={<SeasonReview />} />
            <Route path="/share-centre" element={<ShareCentre />} />
            <Route path="/id/:type/:id" element={<DigitalIdentity />} />
            <Route path="/sponsor-portal" element={<SponsorPortal />} />
            <Route path="/partnerships" element={<Partnerships />} />
            <Route path="/ads/family" element={<FamilyAdsPreview />} />
            <Route path="/sponsor-report" element={<SponsorReport />} />
            <Route path="/identity" element={<IdentityCommandCenter />} />
            <Route path="/football-command" element={<FootballCommand />} />

            <Route path="/fans" element={<Navigate to="/fan-zone" replace />} />
            <Route path="/fan-zone" element={<FanZone />} />
            <Route path="/predict" element={<PredictionCenter />} />
            <Route path="/predict/sports" element={<SportPredictions />} />
            <Route path="/p/:token" element={<PredictionShareLanding />} />
            <Route
              path="/prediction-influence"
              element={<PredictionInfluenceLeaderboard />}
            />
            <Route path="/babcock/*" element={<BabcockSportsPortal />} />
            <Route path="/fasu/*" element={<FasuPhaseOne />} />
            {/* Exact Games routes must outrank generic institution routes such as /:institutionSlug/medals. */}
            {['/waug2026', '/competition/waug-2026'].flatMap((base) =>
              ['', '/schedule', '/results', '/live', '/sports', '/sports/:sportSlug', '/medals', '/institutions', '/institutions/:institutionSlug', '/athletes', '/athletes/:athleteId', '/events/:eventId', '/records', '/news', '/about', '/admin', '/admin/:module', '/*'].map((suffix) => (
                <Route key={base + suffix} path={base + suffix} element={<Waug2026Portal />} />
              )),
            )}
            <Route path="/waug" element={<Waug2026Portal />} />
            <Route path="/waug/*" element={<Navigate to="/waug2026" replace />} />
            <Route path="/games/:slug" element={<GamesEditionPublic />} />
            <Route path="/gatig" element={<GatigHub />} />
            <Route path="/gatig/history" element={<GatigHistory />} />
            <Route path="/gatig/results" element={<GatigResultsCentre />} />
            <Route path="/gatig/athletes" element={<GatigAthletes />} />
            <Route path="/gatig/records" element={<GatigRecords />} />
            <Route path="/gatig/awards" element={<GatigAwards />} />
            <Route
              path="/gatig/player-of-the-match"
              element={<GatigPlayerOfMatch />}
            />
            <Route
              path="/gatig/athlete/:athleteId"
              element={<GatigAthleteCareer />}
            />
            <Route path="/nuga28/*" element={<Nuga28Portal />} />
            <Route path="/nuga28/command" element={<Nuga28CommandCenter />} />
            <Route path="/nuga28/pitch" element={<Nuga28PitchEntry />} />
            <Route
              path="/nuga28/presentation"
              element={<Nuga28Presentation />}
            />
            <Route path="/nuga28/pilot" element={<Nuga28PilotScope />} />
            <Route path="/nuga28/meeting" element={<Nuga28MeetingKit />} />
            <Route
              path="/nuga2026"
              element={<Navigate to="/nuga28" replace />}
            />
            <Route path="/npfl" element={<NpflLeaguePortal />} />
            <Route path="/npfl/partnership" element={<NpflPartnership />} />
            <Route path="/npfl/pitch" element={<NpflPitch />} />
            <Route path="/nfpl" element={<Navigate to="/npfl" replace />} />
            <Route path="/slplu" element={<SlpluPartnership />} />
            <Route path="/slplu/pitch" element={<SlpluPitch />} />
            <Route
              path="/sierra-leone-premier-league-updates"
              element={<Navigate to="/slplu" replace />}
            />
            <Route path="/eko2026/*" element={<Eko2026Portal />} />
            <Route path="/competition/eko-2026/*" element={<Eko2026Portal />} />
            <Route path="/eko2026/command" element={<Eko2026CommandCenter />} />
            <Route path="/eko2026/pitch" element={<Eko2026PitchEntry />} />
            <Route
              path="/eko2026/presentation"
              element={<Eko2026Presentation />}
            />
            <Route
              path="/eko-2026"
              element={<Navigate to="/eko2026" replace />}
            />
            <Route
              path="/gatig-2026"
              element={<Navigate to="/gatig" replace />}
            />
            <Route path="/gatig/sport/:sportSlug" element={<GatigSport />} />
            <Route
              path="/gatig/institution/:institutionSlug"
              element={<GatigInstitutionMedals />}
            />
            <Route
              path="/gatig/institution/:institutionSlug/medals"
              element={<GatigInstitutionMedals />}
            />
            <Route
              path="/gatig/register"
              element={<GatigAthleteRegistration />}
            />
            <Route
              path="/gatig/register/:institutionSlug"
              element={<GatigAthleteRegistration />}
            />
            <Route
              path="/gatig/registration-complete"
              element={<GatigRegistrationComplete />}
            />
            <Route
              path="/gatig/upload-photo"
              element={<GatigAthleteSelfService />}
            />
            <Route
              path="/gatig/school-register"
              element={<GatigSchoolRegister />}
            />
            <Route
              path="/gatig/school-access"
              element={<GatigSchoolAccess />}
            />
            <Route
              path="/gatig/school-registration-complete"
              element={<GatigSchoolRegistrationComplete />}
            />
            <Route path="/gatig/predict" element={<GatigPredictions />} />
            <Route path="/gatig/fans" element={<GatigFanZone />} />
            <Route path="/gatig/motm" element={<GatigMOTM />} />
            <Route
              path="/gatig/accreditation/:code"
              element={<GatigAccreditationVerify />}
            />
            <Route path="/credential/:code" element={<CredentialVerify />} />
            <Route path="/verify/:code" element={<DocumentVerify />} />
            <Route
              path="/contributor-studio"
              element={
                <ProtectedRoute>
                  <ContributorStudio />
                </ProtectedRoute>
              }
            />
            <Route path="/fan-leaderboard" element={<FanLeaderboard />} />
            <Route path="/fan-league" element={<FanLeaguePage />} />
            <Route path="/fan-league/:slug" element={<FanLeagueHub />} />
            <Route path="/fan-league/:slug/check-in" element={<FanLeagueCheckin />} />
            <Route path="/ballers" element={<BallersHome />} />
            <Route path="/ballers/:slug" element={<StreetSetPage />} />
            {/* Old Street Set links keep working. */}
            <Route path="/street" element={<Navigate to="/ballers" replace />} />
            <Route path="/street/:slug" element={<StreetSetPage />} />
            <Route path="/fan-missions" element={<FanMissions />} />
            <Route path="/rewards" element={<RewardsMarketplace />} />
            <Route path="/pulse" element={<SkorPulse />} />
            <Route path="/brand-console" element={<BrandConsoleV50 />} />
            <Route path="/news" element={<NewsHub />} />
            <Route path="/news/magazine" element={<NewsList kind="magazine" />} />
            <Route path="/news/archive" element={<NewsList kind="archive" />} />
            <Route path="/news/search" element={<NewsList kind="search" />} />
            <Route path="/news/competition/:hub" element={<NewsList kind="competition" />} />
            <Route path="/news/tag/:tag" element={<NewsList kind="tag" />} />
            <Route path="/news/author/:author" element={<NewsList kind="author" />} />
            <Route path="/news/reports" element={<ReportsLibrary />} />
            <Route path="/news/reports/:slug" element={<ReportViewer />} />
            <Route path="/news/preview/:slug" element={<NewsArticle preview />} />
            <Route path="/news/how-skor-ratings-work" element={<RatingsExplainer />} />
            <Route path="/help/skor-cast" element={<SkorCastHelp />} />
            <Route path="/news/:slug" element={<NewsSlug />} />
            <Route path="/newsroom" element={<OldNewsroom />} />
            <Route path="/newsroom/archive/*" element={<Navigate to="/news/archive" replace />} />
            <Route path="/newsroom/*" element={<OldNewsroomPath />} />
            <Route path="/author/:author" element={<AuthorToNews />} />
            <Route path="/admin/ads" element={<ProtectedRoute allowedRoles={["admin", "super_admin"]}><AdminAds /></ProtectedRoute>} />
            <Route path="/media" element={<MediaMarketplace />} />
            <Route
              path="/media/athlete/:skorId"
              element={<AthleteMediaDiscovery />}
            />
            <Route
              path="/media/license/:code"
              element={<MediaLicenseVerify />}
            />
            <Route
              path="/media/oauth/callback"
              element={<MediaOAuthCallback />}
            />
            <Route path="/players" element={<Players />} />
            <Route
              path="/players/:slug"
              element={<PlayerPage />}
            />
            <Route
              path="/athlete/:slug"
              element={<PlayerPage />}
            />
            <Route
              path="/athlete/:slug/:tab"
              element={<PlayerPage />}
            />
            <Route path="/user/:slug" element={<PublicUserProfile />} />
            <Route path="/clubs" element={<Clubs />} />
            <Route path="/clubs/:slug/join" element={<ClubJoin />} />
            <Route
              path="/join/competition/:slug"
              element={<CompetitionClubJoin />}
            />
            <Route
              path="/clubs/newhope-naija-football-club-u17"
              element={<LegacyNewhopeClubRedirect />}
            />
            <Route
              path="/clubs/newhope-naija-football-club-u19"
              element={<LegacyNewhopeClubRedirect />}
            />
            <Route
              path="/club/newhope-naija-football-club-u17"
              element={<LegacyNewhopeClubRedirect />}
            />
            <Route
              path="/club/newhope-naija-football-club-u19"
              element={<LegacyNewhopeClubRedirect />}
            />
            <Route path="/clubs/:slug" element={<ClubAliasRedirect />} />
            <Route path="/teams/:id" element={<TeamPublicRedirect />} />
            <Route path="/club/:slug" element={<ClubPublicSiteV36 />} />
            <Route
              path="/club/:slug/trials"
              element={<ClubTrialsPublicV37 />}
            />
            <Route path="/trials" element={<ClubTrialsDiscoveryV38 />} />
            <Route path="/club-embed/:key" element={<ClubEmbedV37 />} />
            <Route path="/match-day" element={<LegacyMatchQueryRedirect />} />
            <Route
              path="/match-operator"
              element={
                <ProtectedRoute>
                  <LegacyMatchQueryRedirect />
                </ProtectedRoute>
              }
            />
            <Route
              path="/match-video"
              element={
                isSuperAdmin(user) ? (
                  <ProtectedRoute>
                    <LegacyAdminMatchLabRedirect />
                  </ProtectedRoute>
                ) : (
                  <PageNotFound />
                )
              }
            />
            <Route
              path="/analyst-dashboard"
              element={
                isSuperAdmin(user) ? (
                  <Navigate to="/admin" replace />
                ) : (
                  <PageNotFound />
                )
              }
            />
            <Route
              path="/analyst/matches/:matchId"
              element={
                isSuperAdmin(user) ? (
                  <Navigate
                    to={`/admin/intelligence/match-lab/${location.pathname.split("/").pop()}`}
                    replace
                  />
                ) : (
                  <PageNotFound />
                )
              }
            />
            <Route
              path="/analyst/video"
              element={<ProtectedRoute><AnalystVideoTagger /></ProtectedRoute>}
            />
            <Route
              path="/admin/match-desk"
              element={
                <ProtectedRoute><DeskAccessGate fallback={<PageNotFound />}><SkorMatchDesk /></DeskAccessGate></ProtectedRoute>
              }
            />
            <Route
              path="/admin/match-desk/:matchId"
              element={
                <ProtectedRoute><DeskAccessGate fallback={<PageNotFound />}><SkorMatchDesk /></DeskAccessGate></ProtectedRoute>
              }
            />
            <Route
              path="/admin/intelligence/match-lab/:matchId"
              element={
                isSuperAdmin(user) ? (
                  <ProtectedRoute>
                    <AdvancedMatchAnalystConsole />
                  </ProtectedRoute>
                ) : (
                  <PageNotFound />
                )
              }
            />
            <Route path="/match-event" element={<SingleMatchEvent />} />
            <Route path="/npfl/match/:matchId" element={<NpflMatchCentre />} />
            <Route
              path="/npfl/season/:seasonSlug"
              element={<NpflSeasonArchive />}
            />
            <Route path="/match/:slug" element={<SingleMatchEvent />} />
            <Route path="/squad" element={<SquadSubmit />} />
            <Route path="/check-in" element={<LegacyCheckInRedirect />} />
            <Route path="/settings" element={<TournamentSettings />} />
            <Route
              path="/organizer/tournament"
              element={<TournamentDashboard />}
            />
            <Route
              path="/tournament-dashboard"
              element={<LegacyTournamentDashboardRedirect />}
            />
            <Route path="/join" element={<JoinTournament />} />
            <Route path="/join/team" element={<JoinTeam />} />
            <Route path="/claim" element={<ClaimProfile />} />
            <Route
              path="/institution/:institutionSlug/register"
              element={<InstitutionAthleteRegistration />}
            />
            <Route
              path="/institution/:institutionSlug/history"
              element={<InstitutionHistory />}
            />
            <Route
              path="/institution/:institutionSlug/records"
              element={<InstitutionHistory />}
            />
            <Route
              path="/institution/:institutionSlug/h2h"
              element={<InstitutionHistory />}
            />
            <Route
              path="/institution/:institutionSlug"
              element={<InstitutionPublic />}
            />
            <Route
              path="/institution/:institutionSlug/unit/:unitSlug"
              element={<InstitutionPublic />}
            />
            <Route
              path="/institutions/olabisi-onabanjo-university"
              element={<Navigate to="/oou" replace />}
            />
            <Route
              path="/institutions/olabisi-onabanjo-university/records"
              element={<Navigate to="/oou/records" replace />}
            />
            <Route
              path="/institutions/olabisi-onabanjo-university/history"
              element={<Navigate to="/oou/history" replace />}
            />
            <Route
              path="/institutions/olabisi-onabanjo-university/awards"
              element={<Navigate to="/oou/honours" replace />}
            />
            <Route
              path="/institutions/:institutionSlug"
              element={<InstitutionPublic />}
            />
            <Route
              path="/institutions/:institutionSlug/sport/:sportSlug"
              element={<InstitutionSport />}
            />
            <Route
              path="/institutions/:institutionSlug/awards"
              element={<InstitutionAwards />}
            />
            <Route
              path="/institutions/:institutionSlug/history"
              element={<InstitutionHistory />}
            />
            <Route
              path="/institutions/:institutionSlug/:unitSlug"
              element={<InstitutionPublic />}
            />
            <Route path="/oou" element={<InstitutionPublic />} />
            <Route path="/oou/register" element={<InstitutionAthleteRegistration />} />
            <Route path="/oou/join" element={<InstitutionFollowerOnboarding />} />
            <Route path="/oou/sug-games" element={<InstitutionGamesDestination />} />
            <Route path="/oou/sug/:unitSlug/*" element={<InstitutionPublic />} />
            <Route path="/oou/colleges/:unitSlug/*" element={<InstitutionPublic />} />
            <Route
              path="/oou/sports/:sportSlug"
              element={<InstitutionSport />}
            />
            <Route
              path="/oou/faculties/:unitSlug/*"
              element={<InstitutionPublic />}
            />
            <Route
              path="/oou/departments/:unitSlug/*"
              element={<InstitutionPublic />}
            />
            <Route path="/oou/records" element={<InstitutionHistory />} />
            <Route path="/oou/medals" element={<InstitutionHistory />} />
            <Route path="/oou/honours" element={<InstitutionHistory />} />
            <Route path="/oou/leaderboards" element={<InstitutionHistory />} />
            <Route path="/oou/history" element={<InstitutionHistory />} />
            <Route path="/oou/representing" element={<InstitutionHistory />} />
            <Route
              path="/oou/external-competitions"
              element={<InstitutionHistory />}
            />
            <Route
              path="/oou/gatig"
              element={<GatigInstitutionMedals overrideSlug="oou" />}
            />
            <Route path="/oou/:publicSection" element={<InstitutionPublic />} />
            <Route
              path="/:institutionSlug/sports/:sportSlug"
              element={<InstitutionSport />}
            />
            <Route path="/:institutionSlug/register" element={<InstitutionAthleteRegistration />} />
            <Route path="/:institutionSlug/join" element={<InstitutionFollowerOnboarding />} />
            <Route path="/:institutionSlug/sug-games" element={<InstitutionGamesDestination />} />
            <Route path="/:institutionSlug/directors" element={<InstitutionDirectors />} />
            <Route path="/:institutionSlug/annual-report" element={<InstitutionAnnualReport />} />
            <Route path="/:institutionSlug/directors/:directorSlug" element={<InstitutionDirectorProfile />} />
            <Route path="/:institutionSlug/colleges/:unitSlug/*" element={<InstitutionPublic />} />
            <Route
              path="/:institutionSlug/faculties/:unitSlug/*"
              element={<InstitutionPublic />}
            />
            <Route
              path="/:institutionSlug/departments/:unitSlug/*"
              element={<InstitutionPublic />}
            />
            <Route
              path="/:institutionSlug/records"
              element={<InstitutionHistory />}
            />
            <Route
              path="/:institutionSlug/medals"
              element={<InstitutionHistory />}
            />
            <Route
              path="/:institutionSlug/honours"
              element={<InstitutionHistory />}
            />
            <Route
              path="/:institutionSlug/leaderboards"
              element={<InstitutionHistory />}
            />
            <Route
              path="/:institutionSlug/history"
              element={<InstitutionHistory />}
            />
            <Route
              path="/:institutionSlug/representing"
              element={<InstitutionHistory />}
            />
            <Route
              path="/:institutionSlug/external-competitions"
              element={<InstitutionHistory />}
            />
            <Route
              path="/:institutionSlug/:publicSection"
              element={<InstitutionPublic />}
            />
            <Route path="/products" element={<CommercialProducts />} />
            <Route path="/institution/claim" element={<InstitutionClaim />} />
            <Route path="/club-pricing" element={<ClubPricing />} />
            <Route path="/club-pro/welcome" element={<ClubProWelcome />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/organizers" element={<OrganizerAcquisition />} />
            <Route
              path="/organizers/:segment"
              element={<OrganizerAcquisition />}
            />
            <Route
              path="/book-demo"
              element={<Navigate to="/organizers#book-demo" replace />}
            />
            <Route path="/hall-of-fame" element={<CompetitionHallOfFame />} />
            <Route
              path="/competition-intelligence"
              element={<CompetitionIntelligence />}
            />
            <Route path="/site/club/:slug" element={<ClubAliasRedirect />} />
            <Route
              path="/site/competition/:slug"
              element={<LegacyCompetitionRedirect />}
            />
            <Route path="/skor-id" element={<SkorID />} />
            <Route path="/athletics" element={<AthleticsMeet />} />
            <Route path="/athletics/event" element={<AthleticsEvent />} />
            <Route path="/athletics/register" element={<AthleticsRegister />} />
            <Route path="/athletics/athlete" element={<AthleticsAthlete />} />
            <Route path="/basketball" element={<BasketballTournament />} />
            <Route path="/basketball/game" element={<BasketballGame />} />
            <Route path="/basketball/box-score" element={<BasketballBoxScorePrint />} />
            <Route path="/match-desk/basketball/:matchId" element={<ProtectedRoute><BasketballStatDeskPage /></ProtectedRoute>} />
            <Route path="/match-desk/sport/:matchId" element={<ProtectedRoute><SetSportStatDeskPage /></ProtectedRoute>} />
            <Route path="/sport/report" element={<SetSportReport />} />
            <Route path="/register/athlete" element={<AthleteEntry />} />
            <Route path="/match-desk/tie/:matchId" element={<ProtectedRoute><TieConsolePage /></ProtectedRoute>} />
            <Route path="/sport/tie-report" element={<TieReport />} />
            <Route path="/athletics/report" element={<AthleticsReport />} />
            <Route path="/sports" element={<SportsHub />} />
            <Route path="/sports/:slug" element={<SportEnginePage />} />
            <Route path="/demo" element={<DemoCentre />} />
            <Route path="/demo/:sport" element={<DemoSportPage />} />
            <Route path="/case-studies" element={<CaseStudies />} />
            <Route path="/widgets" element={<WidgetBuilder />} />
            <Route path="/developers" element={<Developers />} />
            <Route path="/card/:id" element={<ShareCardPage />} />
            <Route path="/confirm-official/:token" element={<ConfirmOfficial />} />
            <Route path="/ambassadors" element={<Ambassadors />} />
            <Route path="/organizer/athlete-entries" element={<ProtectedRoute><AthleteEntriesReview /></ProtectedRoute>} />

            <Route path="/embed/:key" element={<EmbedWidgetV31 />} />
            <Route path="/partner-demo/:slug" element={<PartnerDemoV31 />} />

            {/* Protected pages */}
            <Route
              element={
                <ProtectedRoute
                  unauthenticatedElement={<Navigate to="/login" replace />}
                />
              }
            >
              <Route
                path="/institutions/:institutionSlug/billing"
                element={<InstitutionBilling />}
              />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route
                path="/institution/:institutionSlug/command"
                element={<InstitutionCommand />}
              />
              <Route
                path="/institution-console/:institutionSlug"
                element={<InstitutionCommand />}
              />
              <Route path="/oou/admin" element={<Navigate to="/institution-console/oou" replace />} />
              <Route path="/match-documents" element={<MatchDocuments />} />
              <Route path="/match-sheet-entry" element={<PaperSheetEntry />} />
              <Route
                path="/match-preparation"
                element={<LegacyMatchQueryRedirect />}
              />
              <Route path="/player-hub" element={<PlayerIdentityHubV39 />} />
              <Route
                path="/player-transfer-consent"
                element={<PlayerTransferConsent />}
              />
              <Route
                path="/admin/print-orders"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <AdminPrintOrders />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/player-verification"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <AdminPlayerVerification />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/player-claims"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <PlayerClaimAdminV39 />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/africa-readiness"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <AfricaReadinessAdminV43 />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/security"
                element={<Navigate to="/production-security" replace />}
              />
              <Route
                path="/admin/production-readiness"
                element={<Navigate to="/production-security" replace />}
              />
              <Route path="/my-club" element={<MyClubRedirect />} />
              <Route path="/club-os" element={<ClubOSWorkspace />} />
              <Route
                path="/club-os/growth"
                element={<ClubGrowthWorkspaceV37 />}
              />
              <Route
                path="/club-os/governance"
                element={<ClubGovernanceV38 />}
              />
              <Route
                path="/admin/player-movement-verification"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <PlayerMovementVerificationV38 />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/club-verification"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <ClubVerificationAdminV36 />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/club-commercial"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <ClubCommercialAdminV7210 />
                  </ProtectedRoute>
                }
              />
              <Route path="/referee-dashboard" element={<RefereeDashboard />} />
              <Route path="/referee/onboarding" element={<RefereeOnboarding />} />
              <Route path="/referee/match/:matchId" element={<RefereeMatchConsole />} />
              <Route path="/referee/report/:matchId" element={<RefereeReport />} />
              <Route path="/referee/records" element={<RefereeRecords />} />
              <Route path="/match-desk/:matchId" element={<StationDesk />} />
              <Route path="/referee/credentials" element={<RefereeCredentials />} />
              <Route path="/referee/assess/:matchId" element={<MatchAssessment />} />
              <Route path="/referee/commissioner/:matchId" element={<CommissionerReport />} />
              <Route path="/association/:id" element={<AssociationWorkspace />} />
              <Route
                path="/referee/matches/:matchId"
                element={<LegacyRefereeMatchRedirect />}
              />
              <Route path="/match/create" element={<CreateSingleMatch />} />
              <Route path="/match/manage" element={<SingleMatchManage />} />
              <Route
                path="/organizer/competition"
                element={<CompetitionDashboard />}
              />
              <Route path="/organizer/match-day" element={<OrganizerMatchDay />} />
              <Route
                path="/competition"
                element={<LegacyOrganizerCompetitionRedirect />}
              />
              <Route
                path="/competition-flow"
                element={<Navigate to="/dashboard" replace />}
              />
              <Route path="/season" element={<SeasonToTournamentRedirect />} />
              <Route path="/athletics/manage" element={<AthleticsManage />} />
              <Route path="/basketball/manage" element={<BasketballManage />} />
              <Route path="/profile" element={<Profile />} />
              <Route
                path="/account-security"
                element={<AccountSecurityV51 />}
              />
              <Route
                path="/fan-leaderboards"
                element={<FanLeaderboardsV51 />}
              />
              <Route path="/notifications" element={<NotificationsV51 />} />
              <Route
                path="/competition-automation"
                element={<CompetitionAutomationV51 />}
              />
              <Route
                path="/club-os/commercial"
                element={<ClubCommercialV51 />}
              />
              <Route
                path="/admin/v51-readiness"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <PlatformReadinessV51 />
                  </ProtectedRoute>
                }
              />
              <Route path="/graphics" element={<Graphics />} />
              <Route path="/organizer/cards" element={<CardStudio />} />
              <Route path="/my-cards" element={<MyCards />} />
              <Route path="/admin/social-desk" element={<ProtectedRoute allowedRoles={["admin", "super_admin"]}><SocialDesk /></ProtectedRoute>} />
              <Route path="/admin/associations" element={<ProtectedRoute allowedRoles={["admin", "super_admin"]}><AdminAssociations /></ProtectedRoute>} />
              <Route path="/admin/match-analysts" element={<ProtectedRoute allowedRoles={["admin", "super_admin"]}><AdminMatchAnalysts /></ProtectedRoute>} />
              <Route path="/admin/competition-leads" element={<ProtectedRoute allowedRoles={["admin", "super_admin"]}><AdminCompetitionLeads /></ProtectedRoute>} />
              <Route path="/admin/applications" element={<ProtectedRoute allowedRoles={["admin", "super_admin"]}><AdminApplications /></ProtectedRoute>} />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <Admin />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/data-repair"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <AdminDataRepair />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/club-data-repair"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <AdminClubDataRepair />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/player-repair"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <AdminPlayerRepair />
                  </ProtectedRoute>
                }
              />
              <Route path="/my-teams" element={<MyTeams />} />
              <Route path="/team-dashboard" element={<MyTeams />} />
              <Route path="/earnings" element={<OrganizerEarnings />} />
              <Route
                path="/organizer/referrals"
                element={<OrganizerReferralDashboard />}
              />
              <Route path="/analytics" element={<TournamentAnalytics />} />
              <Route
                path="/prediction-growth"
                element={<PredictionGrowthAnalytics />}
              />
              <Route path="/gatig-command" element={<GatigCommandCenter />} />
              <Route
                path="/gatig-command/data-control"
                element={
                  <ProtectedRoute allowedRoles={["admin", "organizer"]}>
                    <GatigDataControl />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/gatig-command/statistics"
                element={
                  <ProtectedRoute allowedRoles={["admin", "organizer"]}>
                    <GatigSportStatistics />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/gatig-command/awards"
                element={
                  <ProtectedRoute allowedRoles={["admin", "organizer"]}>
                    <GatigAwardsAdmin />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/gatig-command/predictions"
                element={<GatigPredictionControl />}
              />
              <Route
                path="/gatig-command/analytics"
                element={<GatigAnalytics />}
              />
              <Route
                path="/competition-operations"
                element={<CompetitionOperations />}
              />
              <Route
                path="/competition-operations/lineups"
                element={<OrganizerLineupReview />}
              />
              <Route path="/media-command" element={<MediaCommandCenter />} />
              <Route
                path="/production-security"
                element={<ProductionSecurityCenter />}
              />
              <Route path="/partner-growth" element={<PartnerGrowthCenter />} />
              <Route
                path="/admin/competition-registry"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <CompetitionRegistryAdminV33 />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/competition-sync"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <CompetitionSyncManager />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/partner-activation"
                element={<PartnerActivationV32 />}
              />
              <Route
                path="/data-distribution"
                element={<DataDistributionCenter />}
              />
              <Route
                path="/platform-control"
                element={<PlatformControlV31 />}
              />
              <Route path="/gatig/school-room" element={<GatigSchoolRoom />} />
              <Route
                path="/gatig-command/registration"
                element={<GatigRegistrationCenter />}
              />
              <Route
                path="/gatig-command/official-data"
                element={<GatigOfficialDataOnboarding />}
              />
              <Route
                path="/gatig-command/results"
                element={<GatigResultsMedals />}
              />
              <Route
                path="/gatig-command/sports"
                element={<GatigSportEngineCenter />}
              />
              <Route
                path="/gatig-command/sport/:sportSlug"
                element={<GatigSportRuntimeManage />}
              />
              <Route
                path="/gatig-command/schedule"
                element={<GatigScheduleOperations />}
              />
              <Route
                path="/gatig-command/event-day"
                element={<GatigEventDayControl />}
              />
              <Route
                path="/gatig-command/accreditation"
                element={<GatigAccreditationCenter />}
              />
              <Route
                path="/gatig-command/backups"
                element={<GatigBackupCenter />}
              />
              <Route
                path="/gatig-command/graphics"
                element={<GatigGraphicsCenter />}
              />
              <Route
                path="/gatig-command/report"
                element={<GatigOfficialReport />}
              />
              <Route path="/gatig-command/qa" element={<GatigQAConsole />} />
              <Route
                path="/gatig-command/integrations"
                element={<GatigIntegrationsCenter />}
              />
              <Route
                path="/sport-engine/manage"
                element={<SportEngineTournamentManage />}
              />
              <Route
                path="/sport-engine/console"
                element={<UniversalSportEngineConsole />}
              />
              <Route
                path="/sport-event/:sourceType/:sourceId"
                element={<UniversalSportEventCentre />}
              />
              <Route path="/sport-engine/draw" element={<SportDrawCenter />} />
              <Route
                path="/create/competition"
                element={<CompetitionWizard />}
              />
              <Route
                path="/admin/sport-rules"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <SportRulesRegistry />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/sport-engines"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <SportEngineRegistry />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/player-identities"
                element={
                  isSuperAdmin(user) ? (
                    <PlayerIdentityHealth />
                  ) : (
                    <PageNotFound />
                  )
                }
              />
              <Route
                path="/sponsor-command"
                element={<SponsorCommandCenter />}
              />
              <Route path="/organizer-report" element={<OrganizerReport />} />
              <Route path="/organizer-hub" element={<OrganizerHub />} />
              <Route path="/wallet" element={<Wallet />} />
              <Route path="/scout-dashboard" element={<ScoutDashboard />} />
              <Route path="/scouting-pro" element={<ScoutingPro />} />
              <Route
                path="/lineup-dashboard"
                element={<Navigate to="/club-manager-dashboard" replace />}
              />
              <Route
                path="/advanced-features"
                element={
                  isSuperAdmin(user) ? (
                    <AdvancedFeaturesDemo />
                  ) : (
                    <PageNotFound />
                  )
                }
              />
              <Route
                path="/club-manager-dashboard"
                element={<ClubManagerDashboard />}
              />
              <Route
                path="/club-analysis/:id"
                element={<ClubAnalysisReport />}
              />
              <Route
                path="/admin/club-academy-os"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <ClubAcademyOS />
                  </ProtectedRoute>
                }
              />
              <Route path="/email-logs" element={<EmailLogs />} />
              <Route
                path="/admin/newsroom"
                element={
                  <ProtectedRoute>
                    <NewsroomDeskGate>
                      <AdminNewsroom />
                    </NewsroomDeskGate>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/integrity-operations"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <AdminIntegrityOperations />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/system-health"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <AdminSystemHealth />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/network-intelligence"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <NetworkIntelligenceAdmin />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/match-data-integrity"
                element={
                  isSuperAdmin(user) ? <MatchDataIntegrity /> : <PageNotFound />
                }
              />
              <Route path="/operations" element={<Navigate to="/dashboard?choose=1" replace />} />
              <Route path="/operations/assignments" element={<Navigate to="/dashboard?choose=1" replace />} />
              <Route
                path="/support/access-diagnostics"
                element={<SupportAccessDiagnostics />}
              />
              <Route
                path="/admin/data-consistency"
                element={
                  isSuperAdmin(user) ? (
                    <PlatformDataConsistency />
                  ) : (
                    <PageNotFound />
                  )
                }
              />
              <Route
                path="/admin/social-metadata"
                element={
                  <ProtectedRoute allowedRoles={["admin", "super_admin"]}>
                    <SocialMetadataControl />
                  </ProtectedRoute>
                }
              />
            </Route>
          </Route>

          <Route path="/:institutionSlug" element={<InstitutionPublic />} />
          <Route path="*" element={<PageNotFound />} />
        </Routes>
    </>
  );
};

function MicrositeLoading() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0D1117",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: 32,
          height: 32,
          border: "2px solid rgba(191,254,0,0.3)",
          borderTopColor: "#BFFE00",
          borderRadius: "50%",
          animation: "spin 0.8s linear infinite",
        }}
      />
    </div>
  );
}

function SubdomainSiteRouter({ subdomain }) {
  const { data: resolved, isLoading } = useQuery({
    queryKey: ["phase6-subdomain-resolver", subdomain],
    queryFn: () => resolveSkorSubdomain(skor, subdomain),
    staleTime: 60000,
    retry: 1,
  });

  if (isLoading) return <MicrositeLoading />;

  if (!resolved || resolved.status === "not_found") {
    return <SubdomainNotFound subdomain={subdomain} />;
  }

  if (resolved.status === "private") {
    return <SubdomainPrivate name={resolved.record?.name} />;
  }

  if (resolved.type === "competition") {
    return (
      <CompetitionSite overrideSlug={resolved.canonicalSlug || subdomain} />
    );
  }

  if (resolved.type === "club") {
    return (
      <ClubPublicSiteV36
        overrideSlug={
          resolved.canonicalSlug || resolved.record?.slug || resolved.record?.id
        }
      />
    );
  }

  return <SubdomainNotFound subdomain={subdomain} />;
}

function CustomDomainRouter({ hostname }) {
  const { data: resolved, isLoading } = useQuery({
    queryKey: ["phase6-custom-domain-resolver", hostname],
    queryFn: () => resolveSkorCustomDomain(skor, hostname),
    staleTime: 60000,
    retry: 1,
  });

  if (isLoading) return <MicrositeLoading />;

  if (!resolved || resolved.status === "not_found") {
    return <CustomDomainNotConfigured hostname={hostname} />;
  }

  if (resolved.status === "private") {
    return <SubdomainPrivate name={resolved.record?.name} />;
  }

  if (resolved.type === "competition") {
    return (
      <CompetitionSite
        overrideSlug={resolved.canonicalSlug || resolved.record?.id}
      />
    );
  }

  if (resolved.type === "club") {
    return (
      <ClubPublicSiteV36
        overrideSlug={
          resolved.canonicalSlug || resolved.record?.slug || resolved.record?.id
        }
      />
    );
  }

  return <CustomDomainNotConfigured hostname={hostname} />;
}

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } =
    useAuth();

  const { pathname } = useLocation();
  const publicBoot = canRenderBeforeAuth(pathname);
  if (!publicBoot && (isLoadingPublicSettings || isLoadingAuth)) {
    return (
      <RouteLoadingFallback message="Checking your account..." />
    );
  }

  // Microsites: <name>.skor.africa opens the competition or club site at "/".
  // Every other path on those hosts is the normal SKOR app, so links inside a microsite keep working.
  // Needs wildcard DNS + SSL for *.skor.africa on the host; skor.africa and www are never affected.
  const host = typeof window !== "undefined" ? classifyHostname(window.location.hostname) : { type: "main" };
  if (pathname === "/" && host.type === "subdomain") return <SubdomainSiteRouter subdomain={host.subdomain} />;
  // Custom domains (CustomDomainRouter) stay off until the first one is verified in institution_custom_domain_mappings.

  if (authError && !publicBoot) {
    if (authError.type === "user_not_registered") {
      return <UserNotRegisteredError />;
    } else if (authError.type === "auth_required") {
      navigateToLogin();
      return null;
    }
  }

  return <AnimatedRoutesWrapper />;
};

// The Skor Cast overlay is captured by OBS: no banners, prompts, ads or toasts on top of it.
const IS_CAST = typeof window !== "undefined" && window.location.pathname.startsWith("/cast/");

function App() {
  if (IS_CAST) {
    return (
      <Router>
        <QueryClientProvider client={queryClientInstance}>
          <React.Suspense fallback={null}>
            <Routes><Route path="/cast/:matchId" element={<CastOverlay />} /></Routes>
          </React.Suspense>
        </QueryClientProvider>
      </Router>
    );
  }
  return (
    <Router>
      <QueryClientProvider client={queryClientInstance}>
        <AuthProvider>
          <CookieConsent />
          <GlobalSEO />
          {/* Analytics, ads and engagement prompts load after the page is interactive, so they never compete with
              the first screen on slow phones. */}
          <AfterIdle><OptionalIntegrationBoundary><React.Suspense fallback={null}>
            <TrackingIntegrations />
            <AnalyticsTracker />
            <PredictionResultCelebration />
            <DailyStreakPrompt />
          </React.Suspense></OptionalIntegrationBoundary></AfterIdle>
          <AuthenticatedApp />
          <Toaster />
          <SonnerToaster />
        </AuthProvider>
      </QueryClientProvider>
    </Router>
  );
}

export default App;
