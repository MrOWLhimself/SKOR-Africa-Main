// My Club hub: data access + small pure helpers (tested in tests/unit/clubHub.test.mjs).
import { supabase } from '@/lib/supabase';
import { normalizeMobile, MOBILE_HINT } from '@/lib/phone';
export * from '@/lib/clubHubRules';

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || 'Request failed');
  return data;
};

export const fetchMyClubs = async () => {
  const data = await rpc('skor_my_clubs');
  return Array.isArray(data) ? data : [];
};
export const fetchClubHub = (clubId) => rpc('skor_club_hub', { p_club_id: clubId });

export async function addClubPlayer(clubId, form) {
  const name = String(form.name || '').trim();
  if (name.length < 2) throw new Error('Enter the player’s full name');
  const phone = normalizeMobile(form.phone);
  if (!phone) throw new Error(`WhatsApp number is required. ${MOBILE_HINT}`);
  const email = String(form.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) throw new Error('A valid email address is required');
  if (!form.photo) throw new Error('A player photo is required');
  const jersey = form.jersey === '' || form.jersey == null ? null : Number(form.jersey);
  if (jersey != null && (!Number.isInteger(jersey) || jersey < 0 || jersey > 99)) throw new Error('Shirt number must be 0-99');
  return rpc('skor_club_add_player', { p_club_id: clubId, p_name: name, p_phone: phone, p_position: form.position || null, p_jersey: jersey, p_email: email, p_photo: form.photo });
}

export const updateClubPlayer = (clubId, playerId, patch) => rpc('skor_club_update_player', {
  p_club_id: clubId, p_player_id: playerId,
  p_jersey: patch.jersey === '' || patch.jersey == null ? null : Number(patch.jersey),
  p_position: patch.position || null, p_status: patch.status || null,
});

