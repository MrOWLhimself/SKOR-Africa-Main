import { normalizeMobile, requireMobile } from './phone.js';
import { validateAgeConsent, saveAgeConsent } from './guardianConsent.js';
/* global indexedDB, Blob, File */
export const normalizeRegistrationEmail = value => String(value || '').trim().toLowerCase();
export function registrationIsOpen(team, tournament, now = Date.now()) {
  if (!team || ['ended', 'completed', 'archived', 'cancelled'].includes(String(tournament?.status || '').toLowerCase())) return false;
  const lock = String(team.player_registration_lock || '').toLowerCase();
  if (['locked', 'global_lock'].includes(lock)) return false;
  if (lock === 'temporarily_reopened') return !!team.player_reg_reopen_until && Date.parse(team.player_reg_reopen_until) > now;
  return lock === 'open' || team.player_registration_open === true;
}
export function validatePlayerRegistration(form) {
  if (!form.display_name?.trim() || !form.position?.trim() || !form.whatsapp?.trim()) throw new Error('Name, position and WhatsApp number are required.');
  requireMobile(form.whatsapp);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeRegistrationEmail(form.email))) throw new Error('Enter a valid email address.');
  if (form.jersey_number !== '' && form.jersey_number != null && (!/^\d+$/.test(String(form.jersey_number)) || Number(form.jersey_number) > 999)) throw new Error('Use a whole shirt number between 0 and 999, or leave it blank.');
  validateAgeConsent(form, { required: !!form.age_required });
}
export function validateRegistrationPhoto(file) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use a JPG, PNG or WEBP photo.');
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('Use a photo smaller than 5 MB.');
}
export function registrationParameters(team, form) {
  validatePlayerRegistration(form);
  return { p_team_id: team.id, p_tournament_id: team.tournament_id, p_name: form.display_name.trim(), p_position: form.position.trim(), p_phone: normalizeMobile(form.whatsapp), p_jersey: form.jersey_number === '' || form.jersey_number == null ? null : Number(form.jersey_number), p_photo_url: form.photo_url || null, p_nickname: form.nickname?.trim() || null };
}
export async function completePlayerRegistration({ db, team, form, photo, upload }) {
  validatePlayerRegistration(form); validateRegistrationPhoto(photo);
  // Upload after authentication. The same URL goes to the profile and squad.
  const photoUrl = photo ? (await upload(photo)).file_url : form.photo_url;
  const { data, error } = await db.rpc('register_my_team_player_v151', registrationParameters(team, { ...form, photo_url: photoUrl }));
  if (error) throw error;
  if (!data?.profile_id || !data?.player_id) throw new Error('Registration could not be confirmed. Please try again.');
  // The squad entry exists now; a consent problem is reported, not thrown, so the player is not asked to register twice.
  if (form.date_of_birth) {
    try { data.age_consent = await saveAgeConsent(db, data.player_id, form); }
    catch (err) { data.consent_error = err?.message || 'The date of birth and consent could not be saved.'; }
  }
  return data;
}
const STORE = 'drafts';
async function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('skor-player-registration', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Your browser could not save this form. Allow site storage and try again.'));
  });
}
async function transaction(key, mode, action) {
  const db = await database();
  try { return await new Promise((resolve, reject) => { const tx=db.transaction(STORE,mode); const request=action(tx.objectStore(STORE),key); let result; request.onsuccess=()=>{result=request.result;}; tx.oncomplete=()=>resolve(result); tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(tx.error||new Error('Could not save this form.')); }); }
  finally { db.close(); }
}
// Persist bytes rather than browser-backed File handles, which can fail with
// InvalidBlob when IndexedDB serializes mobile gallery files.
export async function encodeRegistrationDraft(draft) {
  const { photo, ...rest } = draft;
  if (!photo) return { ...rest, photo: null };
  validateRegistrationPhoto(photo);
  return { ...rest, photo: null, photoBytes: await photo.arrayBuffer(), photoType: photo.type, photoName: photo.name || 'player-photo', photoModified: photo.lastModified || 0 };
}
export function decodeRegistrationDraft(draft) {
  if (!draft?.photoBytes) return draft; // Older drafts stored a File directly.
  const { photoBytes, photoType, photoName, photoModified, ...rest } = draft;
  return { ...rest, photo: new File([photoBytes], photoName, { type: photoType, lastModified: photoModified }) };
}
export async function saveRegistrationDraft(key, draft) {
  const stored = await encodeRegistrationDraft(draft);
  return transaction(key,'readwrite',(store,id)=>store.put({...stored,expiresAt:Date.now()+60*60*1000},id));
}
export const clearRegistrationDraft = key => transaction(key,'readwrite',(store,id)=>store.delete(id));
export async function loadRegistrationDraft(key) {
  const draft=await transaction(key,'readonly',(store,id)=>store.get(id));
  if (draft && draft.expiresAt < Date.now()) { await clearRegistrationDraft(key); return null; }
  return decodeRegistrationDraft(draft) || null;
}
