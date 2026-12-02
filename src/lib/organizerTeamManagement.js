import { skor } from '@/api/skorClient';
export async function manageOrganizerTeam(tournamentId, teamId, action, updates = {}) {
 const { data, error } = await skor.supabase.rpc('organizer_team_manage_v1', { p_tournament_id: tournamentId, p_team_id: teamId, p_action: action, p_updates: updates });
 if (error) throw error;
 return data;
}
