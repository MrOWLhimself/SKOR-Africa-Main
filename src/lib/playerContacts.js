import { supabase } from '@/lib/supabase';

// Player contact details are private. The database only returns them to:
//   the club that registered the player and SKOR admins (access "full"),
//   the competition organiser (access "masked", e.g. 080•••••123),
//   the player themselves.
// Everyone else gets nothing.

const CHUNK = 1000;

/** Map of id -> { email, phone, access, has_email, has_phone } for rows the signed-in user may see. */
export async function fetchPlayerContacts(kind, ids) {
  const list = [...new Set((ids || []).filter(Boolean).map(String))];
  const out = new Map();
  if (!list.length) return out;
  const { data: session } = await supabase.auth.getSession();
  if (!session?.session) return out;
  for (let i = 0; i < list.length; i += CHUNK) {
    const { data, error } = await supabase.rpc('skor_player_contacts', { p_kind: kind, p_ids: list.slice(i, i + CHUNK) });
    if (error) { console.warn('[SKOR] player contacts unavailable', error.message); return out; }
    for (const r of data || []) out.set(String(r.id), r);
  }
  return out;
}

/** Returns copies of rows with player_email / player_phone / contact_access filled where the user may see them. */
export async function withPlayerContacts(kind, rows) {
  const list = rows || [];
  const contacts = await fetchPlayerContacts(kind, list.map((r) => r?.id));
  return list.map((r) => {
    const c = contacts.get(String(r?.id));
    return c ? { ...r, player_email: c.email || '', player_phone: c.phone || '', contact_access: c.access, contact_on_file: !!(c.has_email || c.has_phone) } : r;
  });
}

/** The signed-in player's own WhatsApp / agent contact from their player profile. */
export async function getMyPlayerContact() {
  const { data: session } = await supabase.auth.getSession();
  if (!session?.session) return {};
  const { data, error } = await supabase.rpc('skor_my_player_contact');
  if (error) return {};
  return data || {};
}

/** The signed-in player's competition registrations (by account link or registration email). */
export async function getMyCompetitionEntries(limit = 50) {
  const { data: session } = await supabase.auth.getSession();
  if (!session?.session) return [];
  const { data, error } = await supabase.rpc('skor_my_competition_entries', { p_limit: limit });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/** Adds the signed-in player's private WhatsApp back onto their own profile rows (for form prefill). */
export async function withMyContact(profiles) {
  const list = profiles || [];
  if (!list.length) return list;
  const mine = await getMyPlayerContact();
  return list.map((p) => (mine?.profile_id && p?.id === mine.profile_id ? { ...p, whatsapp: mine.whatsapp || '', phone_e164: mine.phone_e164 || '' } : p));
}
