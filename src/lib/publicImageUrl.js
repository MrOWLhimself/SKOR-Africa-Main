// Retired storage URLs are retained in the database for recovery, but must not
// trigger repeated DNS failures in public pages. Never guess a replacement URL.
export function publicImageUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value, 'https://skor.africa');
    return url.hostname === 'tgcsbtpvxmnnltmvkysv.supabase.co' ? null : value;
  } catch { return null; }
}
export function readableEntityImages(row) {
  if (!row || typeof row !== 'object') return row;
  const result = { ...row };
  for (const key of ['logo_url', 'home_team_logo', 'away_team_logo', 'home_team_logo_url', 'away_team_logo_url', 'photo_url']) {
    if (key in result) result[key] = publicImageUrl(result[key]);
  }
  return result;
}
