import { supabase } from '@/lib/supabase';
import { compressImage } from '@/lib/imageCompress';

// Main-site media (photos and video links) for matches, competitions, clubs and players. Table public.skor_media.
const BUCKET = 'skor-media';
const COLS = 'id,kind,url,thumb_url,width,height,caption,credit,video_provider,match_id,tournament_id,competition_id,club_id,player_profile_ids,created_at';
export const MAX_FILES_PER_BATCH = 30;

/** scope: { matchId, tournamentId, competitionId, clubId, playerId } (any one is enough). */
export async function listMedia(scope, limit = 60) {
  let q = supabase.from('skor_media').select(COLS).eq('status', 'published').order('created_at', { ascending: false }).limit(limit);
  if (scope.matchId) q = q.eq('match_id', scope.matchId);
  else if (scope.tournamentId) q = q.eq('tournament_id', scope.tournamentId);
  else if (scope.competitionId) q = q.eq('competition_id', scope.competitionId);
  else if (scope.clubId) q = q.eq('club_id', scope.clubId);
  else if (scope.playerId) q = q.contains('player_profile_ids', [String(scope.playerId)]);
  else return [];
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function canUploadMedia(scope) {
  const { data: s } = await supabase.auth.getSession();
  if (!s?.session || !(scope.matchId || scope.tournamentId || scope.competitionId || scope.clubId)) return false;
  const { data, error } = await supabase.rpc('skor_media_can_upload', {
    p_match_id: scope.matchId || null, p_tournament_id: scope.tournamentId || null, p_competition_id: scope.competitionId || null, p_club_id: scope.clubId || null,
  });
  return !error && data === true;
}

const toScope = (scope) => ({ match_id: scope.matchId || null, tournament_id: scope.tournamentId || null, competition_id: scope.competitionId || null, club_id: scope.clubId || null });
const ext = (type) => (type === 'image/webp' ? 'webp' : 'jpg');
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Compresses and uploads photos, then registers them on the page.
 * onProgress({ done, total, saved }) after each photo; saved = bytes avoided by compression so far.
 */
export async function uploadPhotos(scope, files, { caption = '', credit = '', onProgress } = {}) {
  const { data: s } = await supabase.auth.getSession();
  const uid = s?.session?.user?.id;
  if (!uid) throw new Error('Sign in to upload photos');
  const list = [...files].slice(0, MAX_FILES_PER_BATCH);
  const items = []; let saved = 0;
  for (let i = 0; i < list.length; i += 1) {
    const file = list[i];
    const full = await compressImage(file, { maxEdge: 1600, quality: 0.8, maxBytes: 950 * 1024 });
    const thumb = await compressImage(file, { maxEdge: 480, quality: 0.72, maxBytes: 120 * 1024 });
    const day = new Date().toISOString().slice(0, 10);
    const id = rid();
    const path = `${uid}/${day}/${id}.${ext(full.type)}`;
    const thumbPath = `${uid}/${day}/${id}-t.${ext(thumb.type)}`;
    const up = await supabase.storage.from(BUCKET).upload(path, full.blob, { contentType: full.type, cacheControl: '31536000', upsert: false });
    if (up.error) throw up.error;
    const upT = await supabase.storage.from(BUCKET).upload(thumbPath, thumb.blob, { contentType: thumb.type, cacheControl: '31536000', upsert: false });
    saved += Math.max(0, (file.size || 0) - full.blob.size);
    items.push({ kind: 'photo', storage_path: path, thumb_path: upT.error ? null : thumbPath, width: full.width, height: full.height, bytes: full.blob.size, original_bytes: file.size || null, caption, credit });
    onProgress?.({ done: i + 1, total: list.length, saved });
  }
  const { data, error } = await supabase.rpc('skor_media_add', { p_scope: toScope(scope), p_items: items });
  if (error) {
    await supabase.storage.from(BUCKET).remove(items.flatMap((x) => [x.storage_path, x.thumb_path].filter(Boolean)));
    throw error;
  }
  return { added: data?.added || items.length, saved };
}

export async function addVideoLink(scope, url, caption = '') {
  const { data, error } = await supabase.rpc('skor_media_add', { p_scope: toScope(scope), p_items: [{ kind: 'video', url, caption }] });
  if (error) throw error;
  return data;
}

export async function updateMedia(id, action, caption) {
  const { data, error } = await supabase.rpc('skor_media_update', { p_id: id, p_action: action, p_caption: caption ?? null });
  if (error) throw error;
  if (action === 'delete' && data?.storage_path) {
    const p = data.storage_path;
    await supabase.storage.from(BUCKET).remove([p, p.replace(/\.(webp|jpg)$/, '-t.$1')]).catch(() => {});
  }
  return data;
}

/** Embeddable URL for a video link, or null (then the link opens in a new tab). */
export function videoEmbed(url) {
  const yt = String(url).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/i);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  return null;
}
