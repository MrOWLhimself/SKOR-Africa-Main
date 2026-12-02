// Card discipline: team view (club dashboard) and organiser card fines.
import { supabase } from '@/lib/supabase';

const rpc = async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw new Error(error.message); return data; };
export const getTeamDiscipline = (teamIds) => rpc('skor_team_discipline', { p_team_ids: teamIds });
export const getOrgCardFines = (tournamentId) => rpc('skor_org_card_fines', { p_tournament_id: tournamentId });
export const saveCardFineSettings = (tournamentId, settings) => rpc('skor_card_fine_settings_save', { p_tournament_id: tournamentId, p_settings: settings });
export const updateCardFine = (id, status, amount = null, note = null) => rpc('skor_card_fine_update', { p_id: id, p_status: status, p_amount: amount, p_note: note });
export const money = (v, cur = 'NGN') => (v == null || v === '' ? '' : `${cur === 'NGN' ? '₦' : `${cur} `}${Number(v).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`);
