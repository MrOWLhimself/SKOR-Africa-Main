// ============================================================
// SKOR Africa — Unified Permission + Role Engine
// Phase 3/5: Security enforcement layer
// Frontend uses this for UI gating; backend enforces independently.
// ============================================================

export const SYSTEM_ADMIN_ROLES = new Set([
  "admin",
  "super_admin",
  "superadmin",
]);
export const MASTER_ADMIN_EMAILS = new Set(); // V45: no email-based admin bypass. Roles must be assigned server-side.

// ── Role permission maps ─────────────────────────────────────

export const COMPETITION_ROLE_PERMISSIONS = {
  owner: ["*"],
  organizer: [
    "manage_competition",
    "manage_seasons",
    "manage_teams",
    "manage_players",
    "manage_matches",
    "manage_payments",
    "manage_history",
    "manage_staff",
    "publish_site",
    "manage_knockout",
    "manage_groups",
  ],
  moderator: [
    "manage_teams",
    "manage_players",
    "manage_matches",
    "manage_history",
    "manage_knockout",
    "manage_groups",
  ],
  staff: ["manage_matches", "manage_players"],
  media: ["manage_media", "publish_site", "view_analytics"],
  finance: ["manage_payments", "view_analytics"],
  scout: ["view_scout", "view_players", "view_analytics"],
  referee: [], // Core Simplified: referee is assignment/history only; no match mutation
};

export const CLUB_ROLE_PERMISSIONS = {
  owner: ["*"],
  manager: [
    "manage_club",
    "manage_squad",
    "manage_players",
    "manage_staff",
    "manage_registration",
    "manage_lineup",
    "manage_trials",
    "manage_transfers",
    "manage_media",
    "manage_site",
    "manage_sponsors",
    "manage_external",
    "manage_analysis",
    "publish_news",
    "view_analytics",
    "transfer_role",
  ],
  team_manager: [
    "manage_squad",
    "manage_players",
    "manage_registration",
    "manage_lineup",
    "manage_external",
    "manage_analysis",
    "view_analytics",
  ],
  coach: [
    "manage_squad",
    "manage_players",
    "manage_lineup",
    "manage_trials",
    "manage_analysis",
    "view_analytics",
  ],
  assistant_coach: [
    "manage_squad",
    "manage_lineup",
    "manage_analysis",
    "view_analytics",
  ],
  media_officer: [
    "manage_media",
    "publish_news",
    "manage_site",
    "view_analytics",
  ],
  medical_officer: ["view_players", "manage_medical", "view_fixtures"],
  finance: ["manage_sponsors", "view_commercial", "view_analytics"],
  staff: ["manage_squad", "manage_players"],
  scout: ["view_scout", "view_players", "manage_trials"],
  read_only: ["view_players", "view_fixtures", "view_analytics"],
};

// Roles that are allowed to edit match scores/events
export const MATCH_EDIT_ROLES = new Set([
  "admin",
  "super_admin",
  "organizer",
  "owner",
  "staff",
  "moderator",
]);

// ── Helpers ──────────────────────────────────────────────────

export function normalizeEmail(email) {
  return String(email || "")
    .trim()
    .toLowerCase();
}

export function isSuperAdmin(user) {
  if (!user) return false;
  return SYSTEM_ADMIN_ROLES.has(String(user.role || "").toLowerCase());
}

export function isOrganizer(user) {
  if (!user) return false;
  return (
    String(user.role || "").toLowerCase() === "organizer" || isSuperAdmin(user)
  );
}

export function createdByMatches(user, entity = {}) {
  if (!user) return false;
  const userEmail = normalizeEmail(user.email);
  const userId = String(user.id || "");
  const values = [
    entity.created_by,
    entity.owner_email,
    entity.manager_email,
    entity.created_by_email,
    entity.organizer_email,
  ]
    .filter(Boolean)
    .map((v) => String(v));
  return values.some((v) => normalizeEmail(v) === userEmail || v === userId);
}

export function rowIsActive(row) {
  return String(row?.status || "active").toLowerCase() === "active";
}

function unique(list) {
  return [...new Set((list || []).filter(Boolean))];
}

function permissionsForRole(role, roleMap) {
  return roleMap[String(role || "").toLowerCase()] || [];
}

export function permissionSetForRows(rows = [], roleMap = {}) {
  const perms = [];
  rows.filter(rowIsActive).forEach((row) => {
    perms.push(...permissionsForRole(row.role, roleMap));
    if (Array.isArray(row.permissions)) perms.push(...row.permissions);
  });
  return unique(perms);
}

export function hasPermission(perms = [], needed) {
  if (!needed) return true;
  return perms.includes("*") || perms.includes(needed);
}

// ── Competition Access ────────────────────────────────────────

export function getCompetitionAccess({ user, competition, accessRows = [] }) {
  const activeRows = (accessRows || []).filter(rowIsActive);
  const email = normalizeEmail(user?.email);
  const userId = String(user?.id || "");

  const isDirectOwner = !!(
    user &&
    competition &&
    ((email && normalizeEmail(competition.created_by) === email) ||
      (email && normalizeEmail(competition.owner_email) === email) ||
      (email && normalizeEmail(competition.organizer_email) === email) ||
      (userId &&
        competition.owner_id &&
        String(competition.owner_id) === userId) ||
      (userId &&
        competition.created_by &&
        String(competition.created_by) === userId))
  );

  const role = isSuperAdmin(user)
    ? "admin"
    : isDirectOwner
      ? "owner"
      : activeRows[0]?.role || "viewer";

  const permissions =
    isSuperAdmin(user) || role === "owner"
      ? ["*"]
      : permissionSetForRows(activeRows, COMPETITION_ROLE_PERMISSIONS);

  const hasManagementPerm =
    isSuperAdmin(user) ||
    role === "owner" ||
    permissions.some((p) => p === "*" || String(p).startsWith("manage_"));

  return {
    role,
    isAdmin: isSuperAdmin(user),
    isOwner: role === "owner" || isSuperAdmin(user),
    canManage: hasManagementPerm,
    permissions,
    can: (permission) =>
      isSuperAdmin(user) ||
      role === "owner" ||
      hasPermission(permissions, permission),
  };
}

// ── Club Access ───────────────────────────────────────────────

export function getClubAccess({ user, club, claimRows = [], roleRows = [] }) {
  const email = normalizeEmail(user?.email);
  const approvedClaim = (claimRows || []).find(
    (c) =>
      email && c.club_id === club?.id &&
      normalizeEmail(c.claimant_email) === email &&
      String(c.status || "").toLowerCase() === "approved",
  );
  const activeRoleRows = (roleRows || []).filter(r => rowIsActive(r) && r.club_id === club?.id);
  const direct = !!(
    user &&
    ((email && (normalizeEmail(club?.owner_email) === email ||
      normalizeEmail(club?.manager_email) === email)) ||
      (user.id && (club?.owner_user_id === user.id || club?.manager_user_id === user.id)))
  );
  const role = isSuperAdmin(user)
    ? "admin"
    : direct
      ? "owner"
      : approvedClaim?.role || activeRoleRows[0]?.role || "viewer";
  const permissions =
    isSuperAdmin(user) || role === "owner"
      ? ["*"]
      : permissionSetForRows(
          activeRoleRows.length
            ? activeRoleRows
            : approvedClaim
              ? [{ ...approvedClaim, status: "active" }]
              : [],
          CLUB_ROLE_PERMISSIONS,
        );
  return {
    role,
    isAdmin: isSuperAdmin(user),
    isOwner: role === "owner" || isSuperAdmin(user),
    canManage:
      isSuperAdmin(user) ||
      role === "owner" ||
      !!approvedClaim ||
      activeRoleRows.length > 0,
    permissions,
    can: (permission) =>
      isSuperAdmin(user) ||
      role === "owner" ||
      hasPermission(permissions, permission),
  };
}

// ── Match Edit Access ─────────────────────────────────────────

export function matchEditAccess({
  user,
  tournament,
  competition,
  match,
  competitionAccessRows = [],
}) {
  if (!user)
    return { canEdit: false, role: "viewer", reason: "Not authenticated" };
  if (isSuperAdmin(user))
    return { canEdit: true, role: "admin", reason: "Admin" };
  if (tournament && createdByMatches(user, tournament))
    return { canEdit: true, role: "owner", reason: "Tournament creator" };
  if (competition && createdByMatches(user, competition))
    return { canEdit: true, role: "owner", reason: "Competition creator" };
  if (match) {
    const userId = String(user.id || "");
    const userEmail = normalizeEmail(user.email);
    if (
      (match.source_type === "single_match" && userId && String(match.organizer_id || "") === userId) ||
      (userId && String(match.created_by_id || "") === userId) ||
      (userEmail &&
        normalizeEmail(match.organizer_email || "") === userEmail) ||
      (userEmail && normalizeEmail(match.created_by || "") === userEmail)
    ) {
      return { canEdit: true, role: "owner", reason: "Match creator" };
    }
  }
  const perms = permissionSetForRows(
    competitionAccessRows,
    COMPETITION_ROLE_PERMISSIONS,
  );
  const canEdit =
    hasPermission(perms, "manage_matches") ||
    hasPermission(perms, "manage_match_events");
  return {
    canEdit,
    role: competitionAccessRows?.[0]?.role || "viewer",
    reason: canEdit ? "Competition staff" : "Insufficient permissions",
  };
}

// ── Team Edit Access ──────────────────────────────────────────

export function teamEditAccess({
  user,
  team,
  tournament,
  competitionAccessRows = [],
}) {
  if (!user) return { canEdit: false, reason: "Not authenticated" };
  if (isSuperAdmin(user)) return { canEdit: true, reason: "Admin" };
  if (tournament && createdByMatches(user, tournament))
    return { canEdit: true, reason: "Tournament creator" };
  if (team && createdByMatches(user, team))
    return { canEdit: true, reason: "Team creator" };
  const perms = permissionSetForRows(
    competitionAccessRows,
    COMPETITION_ROLE_PERMISSIONS,
  );
  const canEdit = hasPermission(perms, "manage_teams");
  return {
    canEdit,
    reason: canEdit ? "Competition staff" : "Insufficient permissions",
  };
}

// ── Player Edit Access ────────────────────────────────────────

export function playerEditAccess({
  user,
  player,
  tournament,
  competitionAccessRows = [],
}) {
  if (!user) return { canEdit: false, reason: "Not authenticated" };
  if (isSuperAdmin(user)) return { canEdit: true, reason: "Admin" };
  if (tournament && createdByMatches(user, tournament))
    return { canEdit: true, reason: "Tournament creator" };
  // Player can edit their own profile fields
  const playerEmail = normalizeEmail(player?.player_email || "");
  const playerUserId = String(player?.user_id || player?.profile_id || "");
  const userEmail = normalizeEmail(user.email);
  const userId = String(user.id || "");
  if (
    (playerEmail && playerEmail === userEmail) ||
    (playerUserId && playerUserId === userId)
  ) {
    return { canEdit: true, reason: "Own profile" };
  }
  const perms = permissionSetForRows(
    competitionAccessRows,
    COMPETITION_ROLE_PERMISSIONS,
  );
  const canEdit = hasPermission(perms, "manage_players");
  return {
    canEdit,
    reason: canEdit ? "Competition staff" : "Insufficient permissions",
  };
}

// ── Standings/Leaderboard Rule ────────────────────────────────
// These are server-calculated — never allow direct frontend writes.

export function canWriteStandings(user) {
  // Standings must only be written by backend functions (service role).
  // Frontend should only trigger a recalculation, not write directly.
  return false; // always false — enforce via backend only
}

// ── Feature gates ─────────────────────────────────────────────

export function canAccessAdminPanel(user) {
  return isSuperAdmin(user);
}

export function canAccessOrganizerHub(user) {
  return isSuperAdmin(user) || isOrganizer(user);
}

export function canDeleteTournament(user, tournament) {
  if (!user || !tournament) return false;
  return isSuperAdmin(user) || createdByMatches(user, tournament);
}

export function canRebuildStats(user) {
  return isSuperAdmin(user);
}
