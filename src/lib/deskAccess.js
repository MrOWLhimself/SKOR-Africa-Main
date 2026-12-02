// Who may open the SKOR Match Desk: SKOR admins, and Match Desk analysts (for their competitions only).
import { supabase } from '@/lib/supabase';

const rpc = async (fn, args = {}) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw new Error(error.message); return data; };
export const getDeskAccess = () => rpc('skor_desk_access').catch(() => ({ admin: false, analyst: false, tournaments: [], matches: [] }));
export const listDeskAnalysts = () => rpc('skor_desk_analysts');
/** Competition-wide (tournamentId), specific fixtures (matchIds), or everything (neither). */
export const grantDeskAnalyst = (email, tournamentId, matchIds = null, note = null) => rpc('skor_desk_analyst_grant', { p_email: email, p_tournament: tournamentId || null, p_matches: matchIds?.length ? matchIds : null, p_note: note || null });
export const revokeDeskAnalyst = (id) => rpc('skor_desk_analyst_revoke', { p_id: id });
