import { uploadLibraryImage, attachLibraryPhoto } from './mediaLibrary';
import { supabase } from '@/lib/supabase';

// Main-site media (photos and video links) for matches, competitions, clubs and players. Table public.skor_media.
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
/**
 * Compresses and uploads photos, then registers them on the page.
 * onProgress({ done, total, saved }) after each photo; saved = bytes avoided by compression so far.
 */
export async function uploadPhotos(scope, files, { caption = '', credit = '', onProgress } = {}) {
  const list = [...files].slice(0, MAX_FILES_PER_BATCH);
  let saved=0, added=0;
  for (let i=0;i<list.length;i++) {
    const photo=await uploadLibraryImage(list[i]);
    const result=await attachLibraryPhoto(photo,scope,{caption,credit});
    if(!result.reused)added++;
    saved+=photo.saved||0;
    onProgress?.({done:i+1,total:list.length,saved});
  }
  return {added,saved};
}

export async function addVideoLink(scope, url, caption = '') {
  const { data, error } = await supabase.rpc('skor_media_add', { p_scope: toScope(scope), p_items: [{ kind: 'video', url, caption }] });
  if (error) throw error;
  return data;
}

export async function updateMedia(id, action, caption) {
  const { data, error } = await supabase.rpc('skor_media_update', { p_id: id, p_action: action, p_caption: caption ?? null });
  if (error) throw error;
  // Removing a gallery placement retains its reusable file in the media library.
  return data;
}

/** Embeddable URL for a video link, or null (then the link opens in a new tab). */
export function videoEmbed(url) {
  const yt = String(url).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/i);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  return null;
}
