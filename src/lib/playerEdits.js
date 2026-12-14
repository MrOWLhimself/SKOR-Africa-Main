// Re-editing player registrations: club squad entries and competition entries (with organiser change requests).
import { supabase } from '@/lib/supabase';
import { skor } from '@/api/skorClient';
import { compressImage } from '@/lib/mediaUtils';

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || 'Request failed');
  return data;
};

export const POSITIONS = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'];
export const FIELD_LABELS = { display_name: 'Name', position: 'Position', jersey_number: 'Shirt', player_phone: 'WhatsApp', photo_url: 'Photo', player_email: 'Email', status: 'Status' };

export async function uploadPlayerPhoto(file) {
  if (!file) return null;
  if (!/^image\//.test(file.type)) throw new Error('Choose a photo (JPG or PNG)');
  if (file.size > 15 * 1024 * 1024) throw new Error('Photo must be under 15 MB');
  const small = await compressImage(file, 900, 0.85);
  const { file_url } = await skor.integrations.Core.UploadFile({ file: small });
  return file_url;
}

export const editClubPlayer = (clubId, playerId, changes, syncCompetitions = true) =>
  rpc('skor_club_edit_player', { p_club_id: clubId, p_player_id: playerId, p_changes: changes, p_sync_competitions: syncCompetitions });
export const markPastPlayers = (clubId, playerIds, reason) =>
  rpc('skor_club_mark_past_players', { p_club_id: clubId, p_player_ids: playerIds, p_reason: reason });
export const editCompetitionEntry = (playerId, changes, reason = null) =>
  rpc('skor_edit_competition_entry', { p_player_id: playerId, p_changes: changes, p_reason: reason });
export const listChangeRequests = (tournamentId, teamId = null, status = 'pending') =>
  rpc('skor_competition_change_requests', { p_tournament_id: tournamentId, p_team_id: teamId, p_status: status });
export const reviewChangeRequest = (requestId, decision, note = null) =>
  rpc('skor_review_competition_change', { p_request_id: requestId, p_decision: decision, p_note: note });

// Only the fields that differ from the original, so unchanged values never trigger a request.
export function diffFields(original, form, keys) {
  const out = {};
  for (const k of keys) {
    const a = original?.[k] ?? '';
    const b = form?.[k] ?? '';
    if (String(a).trim() !== String(b).trim()) out[k] = typeof b === 'string' ? b.trim() : b;
  }
  return out;
}

export function describeChange(key, value) {
  if (key === 'photo_url') return 'New photo';
  if (value === null || value === '') return `${FIELD_LABELS[key] || key}: (blank)`;
  return `${FIELD_LABELS[key] || key}: ${value}`;
}
