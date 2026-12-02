// V74.6.14 Organizer hardening helpers.
// Keep operator decisions simple while preserving canonical SKOR identities and records.
export const TERMINAL_MATCH_STATUSES = new Set(['completed','finished','full time','full-time','full_time','ft','ended']);
export const LIVE_MATCH_STATUSES = new Set(['live','first half','second half','half time','extra time','penalties']);

export function normalizeOperatorError(error, fallback = 'Something went wrong. Please try again.') {
  const raw = String(error?.message || error?.details || error?.hint || error || '').trim();
  const lower = raw.toLowerCase();
  if (!raw) return fallback;
  if (lower.includes('duplicate') || lower.includes('unique constraint') || lower.includes('already exists')) return 'This record already exists. Refresh the page instead of creating it again.';
  if (lower.includes('foreign key')) return 'One of the selected clubs, players or competition records is no longer available. Refresh and select it again.';
  if (lower.includes('row-level security') || lower.includes('permission denied') || lower.includes('not authorized')) return 'Your account does not have permission to perform this action.';
  if (lower.includes('network') || lower.includes('fetch')) return 'SKOR could not reach the server. Check your connection and retry.';
  if (lower.includes('fixture') && lower.includes('exist')) return 'Fixtures have already been generated for this stage.';
  return raw.length > 180 ? fallback : raw;
}

export function canonicalEntityKey(row = {}) {
  return row.club_id || row.profile_id || row.player_profile_id || row.id || null;
}

export function dedupeCanonicalEntities(rows = []) {
  const seen = new Set();
  return rows.filter(row => {
    const key = canonicalEntityKey(row);
    if (!key || seen.has(String(key))) return false;
    seen.add(String(key));
    return true;
  });
}

export function operatorRole({ user, competition, accessRows = [] } = {}) {
  if (!user) return 'viewer';
  if (['admin','super_admin'].includes(String(user.role || '').toLowerCase())) return 'owner';
  if ([competition?.created_by, competition?.owner_email].filter(Boolean).includes(user.email) || competition?.created_by_id === user.id) return 'owner';
  const row = accessRows.find(r => r.user_id === user.id || (user.email && String(r.email || '').toLowerCase() === String(user.email).toLowerCase()));
  const role = String(row?.role || row?.access_role || '').toLowerCase();
  if (['owner','admin','organizer'].includes(role)) return 'admin';
  if (['match_operator','operator','referee'].includes(role)) return 'match_operator';
  if (['club_manager','team_manager'].includes(role)) return 'club_manager';
  if (['media','media_operator'].includes(role)) return 'media';
  return 'viewer';
}

export function operatorCapabilities(role = 'viewer') {
  return {
    canManageCompetition: ['owner','admin'].includes(role),
    canManageSquads: ['owner','admin','club_manager'].includes(role),
    canOperateMatch: ['owner','admin','match_operator'].includes(role),
    canPublishMedia: ['owner','admin','media'].includes(role),
    canView: true,
  };
}
