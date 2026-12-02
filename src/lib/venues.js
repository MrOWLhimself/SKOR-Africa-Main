// Venues are shared places (no accounts). Matches link to a place automatically when their venue text matches the
// place name or one of its known spellings, so picking a suggestion is enough.
import { supabase } from '@/lib/supabase';

const call = async (name, params) => { const { data, error } = await supabase.rpc(name, params); if (error) throw error; return data; };

export const SURFACES = [['grass', 'Natural grass'], ['artificial', 'Artificial turf'], ['indoor', 'Indoor hall'], ['sand', 'Sand'], ['concrete', 'Concrete'], ['hard_court', 'Hard court'], ['clay', 'Clay'], ['track', 'Athletics track']];
export const surfaceLabel = (s) => (SURFACES.find(([k]) => k === s) || [s, s ? String(s).replace(/_/g, ' ') : ''])[1];

export const searchVenues = (q, limit = 30) => call('skor_venue_search', { p_q: q || null, p_limit: limit });
export const addVenue = (p) => call('skor_add_venue', { p });
export const updateVenue = (id, p) => call('skor_update_venue', { p_id: id, p });
export const venuePage = (slug) => call('skor_venue_page', { p_slug: slug });
export const mapsLink = (v) => (v?.latitude != null && v?.longitude != null
  ? `https://www.google.com/maps/search/?api=1&query=${v.latitude},${v.longitude}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([v?.name, v?.address, v?.city, v?.state, 'Nigeria'].filter(Boolean).join(', '))}`);
