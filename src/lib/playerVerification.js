// Verified badge: the player uploads an ID to a PRIVATE bucket; an admin approves or rejects; the file is deleted after review.
import { supabase } from '@/lib/supabase';

const BUCKET = 'player-verification';
export const DOCUMENT_TYPES = [
  ['national_id', 'National ID (NIN slip or card)'], ['passport', 'International passport'], ['drivers_licence', "Driver's licence"],
  ['voters_card', "Voter's card"], ['school_id', 'School ID card'], ['birth_certificate', 'Birth certificate'],
];
export const documentLabel = (t) => (DOCUMENT_TYPES.find(([k]) => k === t) || [t, t])[1];
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

const call = async (name, params) => { const { data, error } = await supabase.rpc(name, params); if (error) throw error; return data; };

export function checkDocumentFile(file) {
  if (!file) throw new Error('Add a photo or scan of the document');
  if (!ALLOWED.includes(file.type)) throw new Error('Use a JPG, PNG, WEBP photo or a PDF');
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('The file must be smaller than 5 MB');
}

export async function requestVerification({ profileId, legalName, dateOfBirth, documentType, file }) {
  checkDocumentFile(file);
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth?.user?.id;
  if (!uid) throw new Error('Sign in first');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
  const path = `${uid}/${profileId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  try {
    return await call('skor_request_player_verification', { p_profile_id: profileId, p_legal_name: legalName, p_date_of_birth: dateOfBirth, p_document_type: documentType, p_document_path: path });
  } catch (err) {
    await supabase.storage.from(BUCKET).remove([path]).catch(() => {});
    throw err;
  }
}

export const myVerification = (profileId) => call('skor_my_player_verification', { p_profile_id: profileId });
export const verificationQueue = (status = 'pending') => call('skor_player_verification_queue', { p_status: status });

export async function documentLink(path) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

/** Approve or reject, then delete the ID file (kept only while the request is pending). */
export async function reviewVerification(id, approve, reason) {
  const res = await call('skor_review_player_verification', { p_request_id: id, p_approve: approve, p_reason: reason || null });
  if (res?.document_path) {
    const { error } = await supabase.storage.from(BUCKET).remove([res.document_path]);
    if (!error) await call('skor_mark_verification_document_deleted', { p_request_id: id }).catch(() => {});
  }
  return res;
}
