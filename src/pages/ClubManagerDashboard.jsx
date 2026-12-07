import CoachRequestsTask from "@/components/organizer/CoachRequestsTask";
import { clubCompetitionEntries } from "@/lib/clubCompetitionEntries";
import { readClubFixtures } from "@/lib/clubManagerFixtures";
import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import AlertsNudge from "@/components/notifications/AlertsNudge";
import { toast } from "sonner";
import {
  Building2,
  Users,
  Trophy,
  Calendar,
  TrendingUp,
  Edit2,
  Upload,
  Shield,
  CheckCircle2,
  Clock,
  Star,
  Copy,
  ExternalLink,
  Link2,
  LayoutDashboard,
  AlertTriangle,
  Bell,
  BarChart3,
  BriefcaseBusiness,
  Images,
  KeyRound,
  UserRoundCog,
  UsersRound,
  ListChecks,
  Globe2,
  FileText,
  Newspaper,
  Mail,
  ShieldCheck,
  CreditCard,
  Users2,
  Crown,
  MoreHorizontal,
  ShieldAlert,
  Loader2,
} from "lucide-react";
import CompetitionRegistrationCard from "@/components/club/CompetitionRegistrationCard";
import ClubPlayerRosterFlow from "@/components/club/ClubPlayerRosterFlow";
import ClubTournamentTransferPanel from "@/components/transfers/ClubTournamentTransferPanel";
import ClubMatchdayWorkspace from "@/components/club/ClubMatchdayWorkspace";
import ClubPlatformPanel from "@/components/club/ClubPlatformPanel";
import ClubPassesLinks from "@/components/club/ClubPassesLinks";
import ClubRegisterPlayer from "@/components/club/ClubRegisterPlayer";
import TeamCrest from "@/components/team/TeamCrest";
import { clubAccessService } from "@/lib/clubAccessService";
import { clubPlatformService } from "@/lib/clubPlatformService";
import { getClubAccess } from "@/lib/permissionEngine";
import {
  ClubAnalyticsPanel,
  ClubIdentityReview,
  ClubMediaPanel,
  ClubNotificationPanel,
  ClubSponsorPanel,
  ClubStaffPanel,
} from "@/components/club/ClubOperationsSuite";

const safe = (p, f = []) => p.catch(() => f);
const TeamDisciplinePanel = React.lazy(() => import("@/components/discipline/TeamDisciplinePanel"));

export default function ClubManagerDashboard() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const [selectedClubId, setSelectedClubId] = useState(
    searchParams.get("club"),
  );
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);
  const SECTION_ALIASES = { "club-platform": "growth", home: "overview" };
  const [activeSection, setActiveSectionState] = useState(() => { const v = searchParams.get("section"); return SECTION_ALIASES[v] || v || "overview"; });
  const setActiveSection = (id) => {
    setActiveSectionState(id);
    setSearchParams((prev) => { const next = new URLSearchParams(prev); if (id === "overview") next.delete("section"); else next.set("section", id); return next; }, { replace: true });
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch { /* old browsers */ }
  };

  // Get approved claims for this user
  const { data: claims = [], isLoading: loadingClaims } = useQuery({
    queryKey: ["manager-claims", user?.email],
    queryFn: () =>
      safe(
        skor.entities.ClubClaim.filter(
          { claimant_email: user.email },
          "-created_date",
          20,
        ),
        [],
      ),
    enabled: !!user?.email,
  });

  const approvedClaims = claims.filter((c) => c.status === "approved");
  const pendingClaims = claims.filter((c) => c.status === "pending");

  const { data: myClubRoles = [], isLoading: loadingRoles } = useQuery({
    queryKey: ["manager-club-roles", user?.id, user?.email],
    queryFn: async () => {
      const rows = await Promise.all([
        user?.id ? skor.entities.ClubRole.filter({ user_id: user.id }) : [],
        user?.email ? skor.entities.ClubRole.filter({ user_email: String(user.email).trim().toLowerCase() }) : [],
      ]);
      return [...new Map(rows.flat().map(row => [row.id, row])).values()];
    },
    enabled: !!user?.id || !!user?.email,
  });
  const activeClubRoles = myClubRoles.filter(
    (r) => String(r.status).toLowerCase() === "active",
  );
  const pendingClubRoles = myClubRoles.filter(
    (r) => String(r.status).toLowerCase() === "pending",
  );
  const { data: myClubInvitations = [] } = useQuery({
    queryKey: ["manager-club-invitations", user?.email],
    queryFn: () =>
      safe(
        skor.entities.AccessInvitation.filter(
          {
            email: String(user.email).trim().toLowerCase(),
            scope_type: "club",
            status: "pending",
          },
          "-invited_at",
          50,
        ),
        [],
      ),
    enabled: !!user?.email && pendingClubRoles.length > 0,
  });

  // Load all managed clubs: (1) approved claims + (2) clubs owned directly by this user
  const { data: managedClubs = [], isLoading: loadingClubs } = useQuery({
    queryKey: [
      "manager-clubs",
      user?.id,
      user?.email,
      approvedClaims.map((c) => c.club_id).join(","),
      activeClubRoles.map((r) => r.club_id).join(","),
    ],
    queryFn: async () => {
      const [claimClubs, roleClubs, ownedByUserId, ownedByEmail, serverClubs] =
        await Promise.all([
          // Clubs via approved claims
          Promise.all(
            approvedClaims.map((c) =>
              skor.entities.Club.filter({ id: c.club_id })
                .then((r) => r[0])
                .catch(() => null),
            ),
          ),
          Promise.all(
            activeClubRoles.map((r) =>
              skor.entities.Club.filter({ id: r.club_id })
                .then((rows) => rows[0])
                .catch(() => null),
            ),
          ),
          // Clubs where user is direct owner by user ID
          user?.id
            ? safe(
                skor.entities.Club.filter(
                  { owner_user_id: user.id },
                  "name",
                  50,
                ),
                [],
              )
            : Promise.resolve([]),
          // Clubs where user is direct owner by email
          user?.email
            ? safe(
                skor.entities.Club.filter(
                  { owner_email: user.email },
                  "name",
                  50,
                ),
                [],
              )
            : Promise.resolve([]),
          // Server-side rule (also covers manager_user_id / manager_email, which the queries above miss)
          skor.supabase
            .rpc("skor_my_clubs")
            .then(({ data }) =>
              Promise.all(
                (Array.isArray(data) ? data : []).map((c) =>
                  skor.entities.Club.filter({ id: c.id })
                    .then((r) => r[0])
                    .catch(() => null),
                ),
              ),
            )
            .catch(() => []),
        ]);

      // Merge and deduplicate by id
      const all = [
        ...claimClubs,
        ...roleClubs,
        ...ownedByUserId,
        ...ownedByEmail,
        ...serverClubs,
      ].filter(Boolean);
      const seen = new Set();
      return all.filter((c) => {
        if (seen.has(c.id)) return false;
        seen.add(c.id);
        return true;
      });
    },
    enabled: !!user?.id || !!user?.email,
  });

  const club =
    managedClubs.find((c) => c.id === selectedClubId) || managedClubs[0];
  const clubRoleRows = myClubRoles.filter(
    (r) =>
      r.club_id === club?.id && String(r.status).toLowerCase() === "active",
  );
  const clubAccess = getClubAccess({
    user,
    club,
    claimRows: approvedClaims,
    roleRows: clubRoleRows,
  });

  const { data: clubPlatformOverview = {} } = useQuery({
    queryKey: ["manager-club-platform-entitlement", club?.id],
    queryFn: () => clubPlatformService.overview(club.id),
    enabled: !!club?.id,
    retry: 1,
  });
  const managerPlan =
    clubPlatformOverview?.capabilities?.plan_key ||
    clubPlatformOverview?.entitlement?.plan_key ||
    "club_basic";
  const managerPaid = Boolean(clubPlatformOverview?.capabilities?.is_paid);
  const managerPlus = managerPlan === "club_pro_plus" || managerPlan === "club_enterprise";
  const managerEnterprise = managerPlan === "club_enterprise";

  // Load TeamRegistrations to get only clubs' officially registered tournaments
  const { data: registrationRows = [], isError: registrationsFailed } = useQuery({
    queryKey: ["manager-club-regs", club?.id],
    queryFn: () => skor.entities.TeamRegistration.filter({club_id:club.id}, "-created_date"),
    enabled: !!club?.id,
  });

  // Club membership resolves teams even when a manager was assigned later.
  const { data: allMyTeams = [] } = useQuery({
    queryKey: ["manager-my-teams", club?.id],
    queryFn: () => skor.entities.Team.filter({ club_id: club.id }, "-created_date"),
    enabled: !!club?.id,
  });

  const clubRegistrations = useMemo(() => clubCompetitionEntries(allMyTeams, registrationRows), [allMyTeams, registrationRows]);

  // Only show teams that have a linked TeamRegistration for this club
  const registeredTeamIds = useMemo(
    () => new Set(clubRegistrations.map((r) => r.team_id).filter(Boolean)),
    [clubRegistrations],
  );
  const myTeams = useMemo(
    () =>
      allMyTeams.filter(
        (t) => t.club_id === club?.id || registeredTeamIds.has(t.id),
      ),
    [allMyTeams, club?.id, registeredTeamIds],
  );

  const registrationTeamIds = useMemo(
    () => clubRegistrations.map((r) => r.team_id).filter(Boolean),
    [clubRegistrations],
  );
  const managedTeamIds = useMemo(
    () => [
      ...new Set(
        [...myTeams.map((t) => t.id), ...registrationTeamIds].filter(Boolean),
      ),
    ],
    [myTeams, registrationTeamIds],
  );
  const registeredCompetitionCount = useMemo(
    () =>
      clubRegistrations.filter(
        (r) =>
          !["rejected", "cancelled"].includes(
            String(r.registration_status || r.status || "").toLowerCase(),
          ),
      ).length,
    [clubRegistrations],
  );

  // Load standings for teams
  const { data: standings = [] } = useQuery({
    queryKey: [
      "manager-standings",
      clubRegistrations
        .map((r) => r.tournament_id || r.competition_id)
        .join(","),
    ],
    queryFn: async () => {
      const tournamentIds = [
        ...new Set(
          clubRegistrations.map((r) => r.tournament_id).filter(Boolean),
        ),
      ];
      if (!tournamentIds.length) return [];
      const rows = await Promise.all(
        tournamentIds.map((id) =>
          safe(
            skor.entities.Standing.filter(
              { tournament_id: id },
              "-points",
              100,
            ),
            [],
          ),
        ),
      );
      return rows.flat();
    },
    enabled: clubRegistrations.length > 0,
  });

  const { data: allClubMatches = [], isError: fixturesFailed } = useQuery({
    queryKey: ["manager-upcoming", club?.id, managedTeamIds.slice().sort().join(",")],
    queryFn: () => readClubFixtures(skor.supabase, club.id, managedTeamIds),
    enabled: !!club?.id,
  });

  const upcomingMatches = useMemo(() => {
    const finalStatuses = new Set([
      "completed",
      "finished",
      "full time",
      "full_time",
      "ft",
      "ended",
      "cancelled",
      "abandoned",
    ]);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return allClubMatches
      .filter((match) => {
        if (
          finalStatuses.has(
            String(match.status || "")
              .trim()
              .toLowerCase(),
          )
        )
          return false;
        if (!match.match_date) return true;
        const day = new Date(`${match.match_date}T00:00:00`);
        return Number.isNaN(day.getTime()) || day >= today;
      })
      .sort((a, b) =>
        String(a.match_date || "9999-12-31").localeCompare(
          String(b.match_date || "9999-12-31"),
        ),
      );
  }, [allClubMatches]);

  // Real-time sync: invalidate club players when TeamPlayer changes
  useEffect(() => {
    if (!club?.id) return;
    const unsubTP = skor.entities.TeamPlayer.subscribe(() => {
      qc.invalidateQueries({ queryKey: ["manager-club-players", club.id] });
    });
    return () => unsubTP();
  }, [club?.id]);

  // Load permanent club players (TeamPlayer entity)
  // Merge players by club_id AND by team_id (for legacy records created without club_id)
  const { data: players = [], refetch: refetchPlayers } = useQuery({
    queryKey: [
      "manager-club-players",
      club?.id,
      myTeams.map((t) => t.id).join(","),
    ],
    queryFn: async () => {
      if (!club?.id) return [];
      const teamIds = myTeams.map((t) => t.id).filter(Boolean);
      const [byClub, ...byTeams] = await Promise.all([
        safe(
          skor.entities.TeamPlayer.filter(
            { club_id: club.id },
            "display_name",
            200,
          ),
          [],
        ),
        ...teamIds.map((tid) =>
          safe(
            skor.entities.TeamPlayer.filter(
              { team_id: tid },
              "display_name",
              200,
            ),
            [],
          ),
        ),
      ]);
      const all = [byClub, ...byTeams].flat();
      const seen = new Set();
      return all.filter((p) => {
        if (seen.has(p.id)) return false;
        seen.add(p.id);
        // Permanent club roster only. Tournament assignment belongs in tournament_players.
        return !p.tournament_id || p.club_id === club.id;
      });
    },
    enabled: !!club?.id,
  });

  const topScorers = useMemo(
    () =>
      [...players]
        .sort((a, b) => (b.goals || 0) - (a.goals || 0))
        .filter((p) => (p.goals || 0) > 0)
        .slice(0, 5),
    [players],
  );

  const pendingSquads = clubRegistrations.filter((r) =>
    ["not_submitted", "rejected", ""].includes(
      String(r.squad_submission_status || "").toLowerCase(),
    ),
  ).length;
  const profileCompletion = [
    club?.name,
    club?.description,
    club?.city,
    club?.state,
    club?.logo_url,
    club?.founded_year,
  ].filter(Boolean).length;
  const profilePercent = Math.round((profileCompletion / 6) * 100);
  const basicNavItems = [
    { id: "overview", label: "Home", icon: LayoutDashboard },
    { id: "squad", label: "Squad", icon: Users, permission: "manage_squad", alternative: "view_players" },
    { id: "competitions", label: "Competitions", icon: Trophy, permission: "manage_registration", alternative: "view_fixtures" },
    { id: "matches", label: "Matches", icon: Calendar, permission: "manage_lineup", alternative: "view_fixtures" },
    { id: "matchday", label: "Matchday", icon: ListChecks, permission: "manage_lineup" },
    { id: "discipline", label: "Discipline", icon: ShieldAlert, permission: "manage_squad", alternative: "view_players" },
    { id: "profile", label: "Club Details", icon: Building2, permission: "manage_club" },
    { id: "staff", label: "Staff", icon: UsersRound, permission: "manage_staff" },
    { id: "identity", label: "Identity Review", icon: UserRoundCog, permission: "manage_players" },
    { id: "media", label: "Media", icon: Images, permission: "manage_media" },
    { id: "notifications", label: "Notifications", icon: Bell },
  ];
  const paidNavItems = managerPaid
    ? [
        { id: "external", label: "External Competitions", icon: Globe2 },
        { id: "analysis", label: "Analysis", icon: FileText },
        { id: "news", label: "Club Newsroom", icon: Newspaper },
        { id: "growth", label: "Growth", icon: TrendingUp },
        { id: "communications", label: "Fan Communications", icon: Mail },
        { id: "public-profile", label: "Public Profile Studio", icon: ShieldCheck },
        { id: "billing", label: "Billing", icon: CreditCard },
        ...(managerPlus ? [{ id: "fan-crm", label: "Fan CRM", icon: Users2 }] : []),
        ...(managerEnterprise ? [{ id: "enterprise", label: "Enterprise HQ", icon: Crown }] : []),
      ]
    : [];
  const managementNavItems = managerPaid
    ? [
        { id: "analytics", label: "Analytics", icon: BarChart3, permission: "view_analytics" },
        { id: "sponsors", label: "Sponsors", icon: BriefcaseBusiness, permission: "manage_sponsors" },
      ]
    : [];
  const navItems = [...basicNavItems, ...paidNavItems, ...managementNavItems].filter(
    (item) =>
      !item.permission ||
      clubAccess.can(item.permission) ||
      (item.alternative && clubAccess.can(item.alternative)),
  );


  useEffect(() => {
    if (club && !navItems.some((item) => item.id === activeSection))
      setActiveSection("overview");
  }, [club?.id, clubAccess.role, activeSection, managerPlan]);

  const chooseClub = async (id) => {
    setSelectedClubId(id);
    setSearchParams({ club: id }); setActiveSectionState("overview");
    try {
      await clubPlatformService.setWorkspace("club", id);
    } catch {
      /* Preference is helpful, access itself remains unchanged. */
    }
  };

  const updateClub = async () => {
    if (!club?.id) return;
    setSaving(true);
    try {
      await skor.entities.Club.update(club.id, editForm);
      qc.invalidateQueries({ queryKey: ["manager-clubs"] });
      setEditMode(false);
      toast.success("Club updated!");
    } catch {
      toast.error("Failed to update club");
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !club?.id) return;
    try {
      const { file_url } = await skor.integrations.Core.UploadFile({ file });
      await skor.entities.Club.update(club.id, { logo_url: file_url });
      qc.invalidateQueries({ queryKey: ["manager-clubs"] });
      toast.success("Club logo updated!");
    } catch {
      toast.error("Failed to upload logo");
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">
            Please sign in to access your Club Manager Dashboard.
          </p>
          <Button
            onClick={() => skor.auth.redirectToLogin(window.location.href)}
          >
            Sign In
          </Button>
        </div>
      </div>
    );
  }

  if (loadingClaims || loadingRoles || loadingClubs) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (pendingClubRoles.length > 0 && managedClubs.length === 0) {
    const acceptInvitation = async (invitation) => {
      try {
        await clubAccessService.accept(invitation.id);
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["manager-club-roles"] }),
          qc.invalidateQueries({ queryKey: ["manager-club-invitations"] }),
          qc.invalidateQueries({ queryKey: ["manager-clubs"] }),
        ]);
        toast.success("Club dashboard access activated");
      } catch (error) {
        toast.error(error?.message || "Could not accept invitation");
      }
    };
    return (
      <div className="min-h-screen bg-background px-4 py-16">
        <div className="mx-auto max-w-2xl">
          <div className="rounded-3xl border border-primary/20 bg-card p-6 sm:p-8">
            <KeyRound className="h-12 w-12 text-primary" />
            <p className="mt-5 text-xs font-black uppercase tracking-widest text-primary">
              Club invitation
            </p>
            <h1 className="mt-1 font-heading text-4xl">
              Join the club dashboard
            </h1>
            <p className="mt-2 text-muted-foreground">
              Accept an invitation to activate only the areas assigned to your
              staff role.
            </p>
            <div className="mt-6 space-y-3">
              {pendingClubRoles.map((role) => {
                const invitation = myClubInvitations.find(
                  (i) => i.id === role.invitation_id,
                );
                return (
                  <div
                    key={role.id}
                    className="flex flex-col gap-3 rounded-2xl border border-border p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex-1">
                      <p className="font-bold">
                        {role.invited_name || role.user_email}
                      </p>
                      <p className="text-sm capitalize text-primary">
                        {String(role.role).replaceAll("_", " ")}
                      </p>
                    </div>
                    <Button
                      disabled={!invitation}
                      onClick={() => invitation && acceptInvitation(invitation)}
                    >
                      Accept access
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (claims.length === 0 && managedClubs.length === 0) {
    return (
      <div className="min-h-screen bg-background px-4 py-16">
        <div className="max-w-2xl mx-auto text-center">
          <Building2 className="w-16 h-16 mx-auto text-muted-foreground mb-6" />
          <h1 className="font-heading text-4xl mb-3">No Club Found</h1>
          <p className="text-muted-foreground mb-6">
            Visit a club page and submit a claim request. Once approved by Skôr
            Africa admin, your full Club Manager Dashboard will activate here.
          </p>
          <div className="flex gap-3 justify-center">
            <Button asChild>
              <Link to="/clubs">Browse Clubs</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/dashboard">Dashboard</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (
    pendingClaims.length > 0 &&
    approvedClaims.length === 0 &&
    managedClubs.length === 0
  ) {
    return (
      <div className="min-h-screen bg-background px-4 py-16">
        <div className="max-w-2xl mx-auto text-center">
          <Clock className="w-16 h-16 mx-auto text-amber-400 mb-6" />
          <h1 className="font-heading text-4xl mb-3">Claim Pending Approval</h1>
          <p className="text-muted-foreground mb-4">
            Your claim for <strong>{pendingClaims[0]?.club_name}</strong> is
            under review. The Skôr Africa team will respond within 48 hours.
          </p>
          <div className="bg-card border border-border/50 rounded-xl p-4 mb-6 text-left max-w-sm mx-auto">
            {pendingClaims.map((claim) => (
              <div key={claim.id} className="flex items-center gap-3 py-2">
                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <p className="text-sm font-medium">{claim.club_name}</p>
                  <p className="text-xs text-muted-foreground capitalize">
                    {claim.role?.replace(/_/g, " ")}
                  </p>
                </div>
                <Badge className="ml-auto bg-amber-500/15 text-amber-400 border-amber-500/30">
                  Pending
                </Badge>
              </div>
            ))}
          </div>
          <Button asChild variant="outline">
            <Link to="/dashboard">Back to Dashboard</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      {/* Header: club, role, switcher, public page */}
      <header className="relative overflow-hidden rounded-3xl border border-primary/20 bg-[radial-gradient(circle_at_85%_0%,rgba(191,254,0,.16),transparent_45%),linear-gradient(180deg,#111a14,#0b100d)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-black/30 sm:h-20 sm:w-20">
            {club?.logo_url ? <img src={club.logo_url} alt="" className="h-full w-full object-contain p-1.5" /> : <Building2 className="h-8 w-8 text-primary" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Club dashboard</p>
            <h1 className="truncate font-heading text-3xl leading-tight sm:text-5xl">{club?.name || "My Club"}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline" className="capitalize">{String(clubAccess.role).replaceAll("_", " ")}</Badge>
              <span>{players.length} players</span><span aria-hidden>·</span><span>{registeredCompetitionCount} competitions</span>
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {managedClubs.length > 1 && (
              <select aria-label="Switch club" value={club?.id || ""} onChange={(e) => chooseClub(e.target.value)} className="min-h-10 flex-1 rounded-xl border border-border bg-background px-3 text-sm font-bold sm:flex-none">
                {managedClubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            <Button asChild variant="outline" size="sm" className="min-h-10"><Link to={`/club/${club?.slug || club?.id}`}><ExternalLink className="mr-1.5 h-4 w-4" />Public page</Link></Button>
          </div>
        </div>
      </header>

      <AlertsNudge reason="Get a phone alert when your squad or lineup is approved or sent back." />

      {/* Navigation: the everyday sections, the rest under More */}
      {(() => {
        const PRIMARY = ["overview", "squad", "matches", "matchday", "discipline", "competitions"];
        const main = navItems.filter((n) => PRIMARY.includes(n.id));
        const more = navItems.filter((n) => !PRIMARY.includes(n.id));
        const moreActive = more.find((n) => n.id === activeSection);
        return (
          <nav aria-label="Club sections" className="sticky top-16 z-20 -mx-4 border-y border-border/50 bg-background/95 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80">
            <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
              {main.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" aria-current={activeSection === id ? "page" : undefined} onClick={() => setActiveSection(id)}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-bold transition-colors ${activeSection === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-card hover:text-foreground"}`}>
                  <Icon className="h-4 w-4" />{label}
                </button>
              ))}
              {more.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-bold ${moreActive ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-card hover:text-foreground"}`}>
                      <MoreHorizontal className="h-4 w-4" />{moreActive ? moreActive.label : "More"}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60">
                    {more.map(({ id, label, icon: Icon }) => <DropdownMenuItem key={id} onSelect={() => setActiveSection(id)} className="min-h-10"><Icon className="mr-2 h-4 w-4" />{label}</DropdownMenuItem>)}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </nav>
        );
      })()}

      {/* Home: next match first, then what needs doing, then shortcuts. Full tools live in each section. */}
      {activeSection === "overview" && (() => {
        const next = upcomingMatches[0];
        const nextTeam = next && (myTeams.find((t) => t.id === next.home_team_id || t.id === next.away_team_id)?.id || managedTeamIds.find((id) => id === next.home_team_id || id === next.away_team_id));
        const joinLink = club ? `${window.location.origin}/clubs/${club.slug || club.subdomain || club.id}/join?club_id=${club.id}` : "";
        const todos = [
          pendingSquads > 0 && { tone: "warn", title: `${pendingSquads} squad${pendingSquads > 1 ? "s" : ""} to submit or fix`, text: "Competitions need your player list before you can play.", action: "Open competitions", go: "competitions" },
          next && nextTeam && { tone: "info", title: "Submit your lineup", text: `${next.home_team_name} vs ${next.away_team_name}`, href: `/squad?match=${next.id}&team=${nextTeam}&tournament=${next.tournament_id}`, action: "Submit lineup" },
          profilePercent < 100 && { tone: "info", title: `Club profile ${profilePercent}% complete`, text: "Add your logo, colours and details for fans and sponsors.", action: "Finish profile", go: "profile" },
          players.length === 0 && { tone: "warn", title: "No players yet", text: "Share your join link so players can register themselves.", action: "Add players", go: "squad" },
        ].filter(Boolean);
        return (
          <div className="space-y-5">
            <section className="overflow-hidden rounded-3xl border border-border/60 bg-card">
              <div className="flex items-center justify-between border-b border-border/50 px-5 py-3">
                <p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Next match</p>
                {upcomingMatches.length > 1 && <button type="button" onClick={() => setActiveSection("matches")} className="text-xs font-bold text-muted-foreground hover:text-foreground">All {upcomingMatches.length} fixtures →</button>}
              </div>
              {next ? (
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-heading text-2xl leading-tight sm:text-3xl"><TeamCrest id={next.home_team_id} name={next.home_team_name} size={36} /><span>{next.home_team_name}</span><span className="text-muted-foreground">vs</span><TeamCrest id={next.away_team_id} name={next.away_team_name} size={36} /><span>{next.away_team_name}</span></div>
                    <p className="mt-1 text-sm text-muted-foreground">{[next.match_date || "Date TBA", next.match_time, next.venue, next.round_name || next.stage].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {nextTeam && <Link to={`/squad?match=${next.id}&team=${nextTeam}&tournament=${next.tournament_id}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground"><ListChecks className="h-4 w-4" />Submit lineup</Link>}
                    <Link to={`/matches/${encodeURIComponent(next.id)}`} className="inline-flex min-h-11 items-center rounded-xl border border-border px-4 text-sm font-bold">Match page</Link>
                  </div>
                </div>
              ) : (
                <p className="p-5 text-sm text-muted-foreground">{fixturesFailed ? "Fixtures could not be loaded. Refresh to retry." : "No fixture yet. New fixtures appear here as soon as the organiser publishes them."}</p>
              )}
            </section>

            {todos.length > 0 && (
              <section>
                <h2 className="mb-2 text-sm font-black">To do</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {todos.map((t) => {
                    const body = <><span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${t.tone === "warn" ? "bg-amber-400/15 text-amber-300" : "bg-primary/15 text-primary"}`}>{t.tone === "warn" ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}</span><span className="min-w-0 flex-1"><span className="block text-sm font-bold">{t.title}</span><span className="block text-xs text-muted-foreground">{t.text}</span></span><span className="shrink-0 self-center text-xs font-black text-primary">{t.action} →</span></>;
                    return t.href
                      ? <Link key={t.title} to={t.href} className="flex gap-3 rounded-2xl border border-border/60 bg-card p-4 text-left hover:border-primary/40">{body}</Link>
                      : <button key={t.title} type="button" onClick={() => setActiveSection(t.go)} className="flex gap-3 rounded-2xl border border-border/60 bg-card p-4 text-left hover:border-primary/40">{body}</button>;
                  })}
                </div>
              </section>
            )}
            {todos.length === 0 && <p className="flex items-center gap-2 rounded-2xl border border-green-500/25 bg-green-500/5 p-4 text-sm"><CheckCircle2 className="h-4 w-4 text-green-400" />You're all set. Nothing needs your attention.</p>}

            <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: "Players", value: players.length, icon: Users, go: "squad" },
                { label: "Competitions", value: registeredCompetitionCount, icon: Shield, go: "competitions" },
                { label: "Upcoming", value: upcomingMatches.length, icon: Calendar, go: "matches" },
                { label: "Scorers", value: topScorers.filter((pl) => (pl.goals || 0) > 0).length, icon: Trophy, go: "squad" },
              ].map(({ label, value, icon: Icon, go }) => (
                <button key={label} type="button" onClick={() => setActiveSection(go)} className="rounded-2xl border border-border/50 bg-card p-4 text-left hover:border-primary/40">
                  <Icon className="mb-2 h-4 w-4 text-primary" /><p className="font-heading text-3xl leading-none">{value}</p><p className="mt-1 text-xs text-muted-foreground">{label}</p>
                </button>
              ))}
            </section>

            <ClubPassesLinks entries={clubRegistrations} />

            <section className="rounded-2xl border border-border/50 bg-card p-4">
              <h2 className="mb-3 text-sm font-black">Quick actions</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button type="button" onClick={() => setActiveSection("squad")} className="flex min-h-12 items-center gap-2 rounded-xl bg-secondary/60 px-3 text-sm font-bold"><Users className="h-4 w-4 text-primary" />Register / manage squad</button>
                <button type="button" onClick={() => setActiveSection("competitions")} className="flex min-h-12 items-center gap-2 rounded-xl bg-secondary/60 px-3 text-sm font-bold"><Trophy className="h-4 w-4 text-primary" />Register players</button>
                {joinLink && <button type="button" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Join our club squad on Skôr! Register here: ${joinLink}`)}`, "_blank")} className="flex min-h-12 items-center gap-2 rounded-xl bg-secondary/60 px-3 text-sm font-bold"><Link2 className="h-4 w-4 text-primary" />Invite players</button>}
                {navItems.some((n) => n.id === "staff") && <button type="button" onClick={() => setActiveSection("staff")} className="flex min-h-12 items-center gap-2 rounded-xl bg-secondary/60 px-3 text-sm font-bold"><UsersRound className="h-4 w-4 text-primary" />Staff access</button>}
              </div>
            </section>
          </div>
        );
      })()}

      {/* Player self-registration link (Squad) */}
      {activeSection === "squad" &&
        club &&
        (() => {
          const clubSlug = club.slug || club.subdomain || club.id;
          const joinLink = `${window.location.origin}/clubs/${clubSlug}/join?club_id=${club.id}`;
          return (
            <div className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:flex-row sm:items-center">
              <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-primary sm:mt-0" />
              <div className="min-w-0 flex-1">
                <p className="mb-0.5 text-xs font-bold uppercase tracking-widest text-primary">Player join link</p>
                <p className="truncate text-sm text-muted-foreground">Players open this link and register themselves into your squad.</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" className="min-h-10 gap-1.5 bg-[#25D366] text-[#04210F] hover:bg-[#25D366]/90" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Join our club squad on Skôr! Register here: ${joinLink}`)}`, "_blank")}>WhatsApp</Button>
                <Button size="sm" variant="outline" className="min-h-10 gap-1.5" onClick={() => { navigator.clipboard.writeText(joinLink); toast.success("Join link copied!"); }}><Copy className="h-3.5 w-3.5" />Copy</Button>
                <Button size="sm" variant="outline" className="min-h-10" onClick={() => window.open(joinLink, "_blank")} aria-label="Preview join page"><ExternalLink className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
          );
        })()}

      <div
        className="grid gap-6"
      >
        {/* Club Profile Editor */}
        {activeSection === "profile" && (
          <div className="lg:col-span-1 space-y-4">
            <div className="bg-card border border-border/50 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-heading text-lg">CLUB PROFILE</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditMode(!editMode);
                    setEditForm({
                      name: club?.name || "",
                      description: club?.description || "",
                      city: club?.city || "",
                      state: club?.state || "",
                      founded_year: club?.founded_year || "",
                      institution_name: club?.institution_name || "",
                    });
                  }}
                >
                  <Edit2 className="w-3 h-3 mr-1" />{" "}
                  {editMode ? "Cancel" : "Edit"}
                </Button>
              </div>

              {/* Logo */}
              <div className="relative w-24 h-24 mx-auto mb-4">
                <div className="w-24 h-24 rounded-2xl bg-primary/10 border border-border flex items-center justify-center overflow-hidden">
                  {club?.logo_url ? (
                    <img
                      src={club.logo_url}
                      alt={club.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Shield className="w-10 h-10 text-primary" />
                  )}
                </div>
                <label className="absolute -bottom-1 -right-1 w-8 h-8 bg-primary rounded-full flex items-center justify-center cursor-pointer hover:bg-primary/80 transition-colors shadow-lg">
                  <Upload className="w-3.5 h-3.5 text-primary-foreground" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleLogoUpload}
                  />
                </label>
              </div>

              {editMode ? (
                <div className="space-y-3">
                  {[
                    { key: "name", label: "Club Name" },
                    { key: "city", label: "City" },
                    { key: "state", label: "State" },
                    { key: "institution_name", label: "School / Sponsor" },
                    {
                      key: "founded_year",
                      label: "Founded Year",
                      type: "number",
                    },
                  ].map(({ key, label, type }) => (
                    <div key={key}>
                      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                        {label}
                      </label>
                      <input
                        type={type || "text"}
                        value={editForm[key] || ""}
                        onChange={(e) =>
                          setEditForm((f) => ({ ...f, [key]: e.target.value }))
                        }
                        className="w-full bg-secondary border border-border/50 rounded-lg px-3 py-2 text-sm text-foreground outline-none"
                      />
                    </div>
                  ))}
                  <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                      Description
                    </label>
                    <textarea
                      value={editForm.description || ""}
                      onChange={(e) =>
                        setEditForm((f) => ({
                          ...f,
                          description: e.target.value,
                        }))
                      }
                      rows={3}
                      className="w-full bg-secondary border border-border/50 rounded-lg px-3 py-2 text-sm text-foreground outline-none resize-none"
                    />
                  </div>
                  <Button
                    onClick={updateClub}
                    disabled={saving}
                    className="w-full"
                  >
                    {saving ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-center mb-2">
                    <p className="font-heading text-xl">{club?.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {[club?.city, club?.state].filter(Boolean).join(", ") ||
                        "Location not set"}
                    </p>
                  </div>
                  {club?.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {club.description}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 mt-3 justify-center">
                    {club?.institution_type && (
                      <Badge variant="outline" className="capitalize">
                        {club.institution_type}
                      </Badge>
                    )}
                    {club?.founded_year && (
                      <Badge variant="outline">Est. {club.founded_year}</Badge>
                    )}
                    <Badge className="bg-green-500/15 text-green-400 border-green-500/30">
                      <CheckCircle2 className="w-3 h-3 mr-1" /> Claimed
                    </Badge>
                  </div>
                </div>
              )}
            </div>

            {/* Top Scorers Card */}
            {topScorers.filter((p) => (p.goals || 0) > 0).length > 0 && (
              <div className="bg-card border border-border/50 rounded-xl p-5">
                <h2 className="font-heading text-lg flex items-center gap-2 mb-3">
                  <Star className="w-4 h-4 text-primary" /> TOP SCORERS
                </h2>
                <div className="space-y-2">
                  {topScorers
                    .filter((p) => (p.goals || 0) > 0)
                    .map((p, i) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground w-4">
                            {i + 1}.
                          </span>
                          <div>
                            <p className="text-sm font-medium">
                              {p.display_name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {p.position}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-3 text-sm">
                          <span className="text-primary font-bold">
                            {p.goals || 0}G
                          </span>
                          <span className="text-muted-foreground">
                            {p.assists || 0}A
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Right column */}
        <div
          className="space-y-6"
        >
          {/* Upcoming Matches */}
          {activeSection === "matches" && (
            <div className="bg-card border border-border/50 rounded-xl p-5">
              <h2 className="font-heading text-lg flex items-center gap-2 mb-4">
                <Calendar className="w-4 h-4 text-primary" /> UPCOMING MATCHES
              </h2>
              {upcomingMatches.length === 0 ? (
                <p className="text-muted-foreground text-sm py-4 text-center">
                  {fixturesFailed ? "Fixtures could not be loaded. Please retry." : "No upcoming matches scheduled"}
                </p>
              ) : (
                <div className="space-y-2">
                  {upcomingMatches.slice(0, 6).map((match) => {
                    const matchTeam = myTeams.find(
                      (t) =>
                        t.id === match.home_team_id ||
                        t.id === match.away_team_id,
                    );
                    return (
                      <div
                        key={match.id}
                        className="flex flex-col gap-3 p-3 rounded-lg bg-secondary sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="flex flex-wrap items-center gap-1.5 font-medium text-sm">
                            <TeamCrest id={match.home_team_id} name={match.home_team_name} size={22} />{match.home_team_name} <span className="text-muted-foreground">vs</span> <TeamCrest id={match.away_team_id} name={match.away_team_name} size={22} />{match.away_team_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {match.match_date || "Date TBA"}
                            {match.match_time ? ` · ${match.match_time}` : ""}
                            {match.venue ? ` · ${match.venue}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs shrink-0">
                            {match.round_name || match.stage || "Match"}
                          </Badge>
                          {(matchTeam || managedTeamIds.some(id => id === match.home_team_id || id === match.away_team_id)) && (
                            <Link
                              to={`/squad?match=${match.id}&team=${matchTeam?.id || managedTeamIds.find(id => id === match.home_team_id || id === match.away_team_id)}&tournament=${match.tournament_id}`}
                              className="rounded-lg bg-primary px-3 py-2 text-xs font-black text-primary-foreground"
                            >
                              Submit lineup
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Standings */}
          {activeSection === "matches" &&
            standings.length > 0 && (
              <div className="bg-card border border-border/50 rounded-xl p-5">
                <h2 className="font-heading text-lg flex items-center gap-2 mb-4">
                  <TrendingUp className="w-4 h-4 text-primary" /> STANDINGS
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-muted-foreground border-b border-border/50">
                        <th className="text-left py-2 pr-2">#</th>
                        <th className="text-left py-2">Team</th>
                        <th className="text-center py-2 px-1">P</th>
                        <th className="text-center py-2 px-1">W</th>
                        <th className="text-center py-2 px-1">D</th>
                        <th className="text-center py-2 px-1">L</th>
                        <th className="text-center py-2 px-1">GD</th>
                        <th className="text-center py-2">Pts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {standings.slice(0, 12).map((row, i) => {
                        const isMyTeam = myTeams.some(
                          (t) => t.name === row.team_name,
                        );
                        return (
                          <tr
                            key={row.id}
                            className={`border-b border-border/30 ${isMyTeam ? "text-primary font-bold bg-primary/5" : ""}`}
                          >
                            <td className="py-2 pr-2 text-muted-foreground text-xs">
                              {i + 1}
                            </td>
                            <td className="py-2 font-medium">
                              {row.team_name}
                            </td>
                            <td className="py-2 px-1 text-center">
                              {row.played || 0}
                            </td>
                            <td className="py-2 px-1 text-center">
                              {row.won || 0}
                            </td>
                            <td className="py-2 px-1 text-center">
                              {row.drawn || 0}
                            </td>
                            <td className="py-2 px-1 text-center">
                              {row.lost || 0}
                            </td>
                            <td className="py-2 px-1 text-center">
                              {(row.goal_difference || 0) > 0
                                ? `+${row.goal_difference}`
                                : row.goal_difference || 0}
                            </td>
                            <td className="py-2 text-center font-bold">
                              {row.points || 0}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          {activeSection === "competitions" &&
            (clubAccess.can("manage_transfers") || clubAccess.can("manage_registration")) && (
              <ClubTournamentTransferPanel
                club={club}
                registrations={clubRegistrations}
                canTrade={clubAccess.can("manage_transfers")}
              />
            )}

          {activeSection === "competitions" && <div className="mb-4"><ClubPassesLinks entries={clubRegistrations} /></div>}

          {/* Competition Registrations with Squad Management */}
          {activeSection === "competitions" &&
            (clubAccess.can("manage_registration") ||
              clubAccess.can("view_fixtures")) && (
              <div className="bg-card border border-border/50 rounded-xl p-5">
                <h2 className="font-heading text-lg flex items-center gap-2 mb-4">
                  <Shield className="w-4 h-4 text-primary" /> COMPETITION
                  REGISTRATIONS
                </h2>
                {clubRegistrations.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-6">
                    {registrationsFailed ? "Competition entries could not be loaded. Refresh to retry." : "No competition entries found for this club."}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {clubRegistrations.map((reg) => (
                      <CompetitionRegistrationCard
                        key={reg.id || reg.entry_key}
                        registration={reg}
                        clubId={club?.id}
                        clubPlayers={players}
                        readOnly={!clubAccess.can("manage_registration")}
                        canEditEntries={clubAccess.can("manage_squad")}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

          {/* Permanent Club Player Identity & Roster Flow */}
          {activeSection === "squad" &&
            clubAccess.can("manage_players") && (
              <div className="space-y-4"><ClubRegisterPlayer club={club} /><ClubPlayerRosterFlow club={club} /></div>
            )}
        </div>
      </div>

      {activeSection === "staff" && (
        <div className="space-y-4">
        <CoachRequestsTask teamIds={managedTeamIds} showEmpty />
        <ClubStaffPanel
          club={club}
          canManageAccess={clubAccess.can("manage_staff")}
        />
        </div>
      )}
      {activeSection === "identity" && <ClubIdentityReview players={players} />}
      {activeSection === "media" && <ClubMediaPanel club={club} />}
      {activeSection === "notifications" && (
        <ClubNotificationPanel
          club={club}
          players={players}
          registrations={clubRegistrations}
          upcomingMatches={upcomingMatches}
          profilePercent={profilePercent}
        />
      )}
      {activeSection === "analytics" && (
        <ClubAnalyticsPanel
          club={club}
          players={players}
          registrations={clubRegistrations}
          upcomingMatches={upcomingMatches}
        />
      )}
      {activeSection === "sponsors" && <ClubSponsorPanel club={club} />}
      {activeSection === "discipline" && <React.Suspense fallback={<div className="grid place-items-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>}><TeamDisciplinePanel teamIds={managedTeamIds} /></React.Suspense>}
      {activeSection === "matchday" && (
        <ClubMatchdayWorkspace
          club={club}
          matches={allClubMatches}
          registrations={clubRegistrations}
          managedTeamIds={managedTeamIds}
        />
      )}
      {["external", "analysis", "news", "growth", "communications", "public-profile", "billing", "fan-crm", "enterprise"].includes(activeSection) && managerPaid && (
        <ClubPlatformPanel
          club={club}
          access={clubAccess}
          matches={allClubMatches}
          players={players}
          section={activeSection === "public-profile" ? "profile" : activeSection}
          showNavigation={false}
          showHero={true}
        />
      )}
    </div>
  );
}
