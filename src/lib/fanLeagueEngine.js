// SKOR Fan League (per competition): join, reusable-QR check-in, predictions, leaderboards, organiser tools.
import { supabase } from '@/lib/supabase';

const rpc = async (name, args = {}) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };

export const flGet = (ref) => rpc('skor_fl_get', { p_ref: ref });
export const flSave = (tournamentId, patch) => rpc('skor_fl_save', { p_tournament: tournamentId, p_patch: patch });
export const flJoin = (leagueId, displayName, groupId, accept) => rpc('skor_fl_join', { p_league: leagueId, p_display: displayName, p_group: groupId || null, p_accept: !!accept });
export const flCheckinOptions = (leagueId) => rpc('skor_fl_checkin_options', { p_league: leagueId });
export const flCheckin = (leagueId, matchId, pos, code = null) => rpc('skor_fl_checkin', { p_league: leagueId, p_match: matchId, p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_acc: pos?.acc ?? null, p_code: code || null });
export const flCodes = (leagueId) => rpc('skor_fl_codes', { p_league: leagueId });
export const flCheckinReview = (leagueId, ids, approve, note = null) => rpc('skor_fl_checkin_review', { p_league: leagueId, p_ids: ids, p_approve: approve, p_note: note });
export const flWeekClose = (leagueId, week) => rpc('skor_fl_week_close', { p_league: leagueId, p_week: week });
export const flWeekPublish = (leagueId, week) => rpc('skor_fl_week_publish', { p_league: leagueId, p_week: week });
export const GROUP_LABELS = ['Team', 'Hostel', 'Department', 'Faculty', 'Club', 'Community', 'School'];
export const CHECKIN_METHODS = [
  ['location', 'Location only', 'Fans check in on their phone when they are inside the venue area. Nothing to show at the ground.'],
  ['location_code', 'Location + matchday code', 'Fans also enter a 4-digit code that changes every minute. The organiser or a match official reads it out or shows it on their phone.'],
];
export const flFixtures = (leagueId) => rpc('skor_fl_fixtures', { p_league: leagueId });
export const flPredict = async (leagueId, matchId, home, away) => { const r = await rpc('skor_fl_predict', { p_league: leagueId, p_match: matchId, p_home: Number(home), p_away: Number(away) }); import('@/components/analytics/AnalyticsTracker').then((t) => t.trackCustomEvent('prediction_submit', { match_id: String(matchId), source: 'fan_league' })).catch(() => null); return r; };
export const flLeaderboard = (leagueId, scope = 'season', week = null) => rpc('skor_fl_leaderboard', { p_league: leagueId, p_scope: scope, p_week: week });
export const flMyPoints = (leagueId) => rpc('skor_fl_my_points', { p_league: leagueId });
export const flAdmin = (leagueId) => rpc('skor_fl_admin', { p_league: leagueId });
export const flAttendance = (leagueId, matchId = null) => rpc('skor_fl_attendance', { p_league: leagueId, p_match: matchId });
export const flMembers = (leagueId, q = null) => rpc('skor_fl_members', { p_league: leagueId, p_q: q });
export const flAction = (leagueId, action, payload = {}) => rpc('skor_fl_admin_action', { p_league: leagueId, p_action: action, p_payload: payload });

export const checkinUrl = (slug) => `${globalThis.location?.origin || 'https://skor.africa'}/fan-league/${slug}/check-in`;
export const leagueUrl = (slug) => `${globalThis.location?.origin || 'https://skor.africa'}/fan-league/${slug}`;

/** Phone location for check-in. Resolves null if denied, unavailable or slow (the check-in then goes to the organiser for approval). */
export function getPosition(timeout = 6000) {
  return new Promise((resolve) => {
    const geo = globalThis.navigator?.geolocation;
    if (!geo) { resolve(null); return; }
    const t = globalThis.setTimeout(() => resolve(null), timeout + 500);
    geo.getCurrentPosition(
      (p) => { globalThis.clearTimeout(t); resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); },
      () => { globalThis.clearTimeout(t); resolve(null); },
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    );
  });
}

export function toCsv(rows, columns) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [columns.map(([, label]) => esc(label)).join(','), ...rows.map((r) => columns.map(([key]) => esc(typeof key === 'function' ? key(r) : r[key])).join(','))].join('\n');
}
export function downloadText(text, filename, type = 'text/csv') {
  const { document: doc, URL: U, Blob: B } = globalThis;
  const a = doc.createElement('a'); a.href = U.createObjectURL(new B([text], { type })); a.download = filename; a.click();
  globalThis.setTimeout(() => U.revokeObjectURL(a.href), 4000);
}

// ---------- Banta ----------
export const flFeed = (leagueId, { kind = null, team = null, match = null, sort = 'latest', before = null } = {}) =>
  rpc('skor_fl_feed', { p_league: leagueId, p_kind: kind, p_team: team, p_match: match, p_sort: sort, p_before: before });
export const flPostCreate = (leagueId, { kind, body = null, photo = null, thumb = null, video = null, match = null }) =>
  rpc('skor_fl_post_create', { p_league: leagueId, p_kind: kind, p_body: body, p_photo: photo, p_thumb: thumb, p_video: video, p_match: match });
export const flReact = (postId) => rpc('skor_fl_post_react', { p_post: postId });
export const flComment = (postId, body, replyTo = null) => rpc('skor_fl_comment', { p_post: postId, p_body: body, p_reply: replyTo });
export const flComments = (postId) => rpc('skor_fl_comments', { p_post: postId });
export const flReport = (postId, reason) => rpc('skor_fl_post_report', { p_post: postId, p_reason: reason });
export const flModerate = (postId, action, reason = null) => rpc('skor_fl_moderate', { p_post: postId, p_action: action, p_reason: reason });

// ---------- Weekly awards ----------
export const AWARDS = [
  ['fan_of_week', 'Fan of the Week', 'Highest points this week'],
  ['prediction_champion', 'Prediction Champion', 'Best prediction points this week'],
  ['most_active', 'Most Active Fan', 'Most verified activities this week'],
  ['creator_of_week', 'Fan Creator of the Week', 'Best photos, videos and reports'],
  ['best_group', 'Best Supported Team', "Highest supporters' points this week"],
];
export const flAwardCandidates = (leagueId, week = null) => rpc('skor_fl_award_candidates', { p_league: leagueId, p_week: week });
export const flAwardSave = (leagueId, payload) => rpc('skor_fl_award_save', { p_league: leagueId, p: payload });
export const flAwards = (leagueId) => rpc('skor_fl_awards', { p_league: leagueId });

// ---------- Challenges & voting ----------
export const flChallenges = (leagueId) => rpc('skor_fl_challenges', { p_league: leagueId });
export const flChallengeSave = (leagueId, payload) => rpc('skor_fl_challenge_save', { p_league: leagueId, p: payload });
export const flChallengeEnter = (challengeId, payload) => rpc('skor_fl_challenge_enter', { p_challenge: challengeId, p: payload });
export const flChallengeEntries = (challengeId) => rpc('skor_fl_challenge_entries', { p_challenge: challengeId });
export const flChallengeWinner = (challengeId, userId) => rpc('skor_fl_challenge_winner', { p_challenge: challengeId, p_user: userId });
export const flPlayers = (leagueId, q = null) => rpc('skor_fl_players', { p_league: leagueId, p_q: q });

/**
 * Photo pipeline (on the device, before anything is stored): accept JPEG/PNG/WebP up to 10 MB, resize to max 1600px on the
 * longest side, re-encode to WebP (quality stepped down until ~500 KB), and make a 480px thumbnail. Re-drawing on a
 * canvas drops all EXIF metadata, including GPS. Then uploads both to SKOR storage under the user's folder.
 */
export async function processAndUploadPhoto(file) {
  const okTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!file || !okTypes.includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP photo');
  if (file.size > 10 * 1024 * 1024) throw new Error('Photo is larger than 10 MB');
  const doc = globalThis.document;
  const bitmap = await (globalThis.createImageBitmap ? globalThis.createImageBitmap(file).catch(() => null) : null)
    || await new Promise((resolve, reject) => { const img = new globalThis.Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('This photo could not be read')); img.src = globalThis.URL.createObjectURL(file); });
  const encode = (maxSide, quality, type = 'image/webp') => new Promise((resolve) => {
    const w0 = bitmap.width, h0 = bitmap.height, scale = Math.min(1, maxSide / Math.max(w0, h0));
    const c = doc.createElement('canvas'); c.width = Math.round(w0 * scale); c.height = Math.round(h0 * scale);
    c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
    c.toBlob((b) => resolve(b), type, quality);
  });
  // WebP where the browser can encode it; older iPhone Safari can't, so fall back to a compressed JPEG (still resized
  // and stripped of EXIF/GPS) instead of failing the upload.
  const probe = await encode(16, 0.8);
  const type = probe?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const ext = type === 'image/webp' ? 'webp' : 'jpg';
  let main = null;
  for (const q of [0.82, 0.74, 0.66, 0.58, 0.5]) { main = await encode(1600, q, type); if (main && main.size <= 500 * 1024) break; }
  if (!main) throw new Error('This photo could not be processed. Try another photo.');
  const thumb = await encode(480, 0.7, type);
  const { skor } = await import('@/api/skorClient');
  const File = globalThis.File;
  const [{ file_url: photo }, { file_url: thumbUrl }] = await Promise.all([
    skor.integrations.Core.UploadFile({ file: new File([main], `fan-photo.${ext}`, { type }) }),
    skor.integrations.Core.UploadFile({ file: new File([thumb], `fan-photo-thumb.${ext}`, { type }) }),
  ]);
  return { photo, thumb: thumbUrl, bytes: main.size, format: ext };
}
