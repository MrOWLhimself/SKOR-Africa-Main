// Competition squad helpers shared by the club and team dashboards.
import { supabase } from '@/lib/supabase';

/** Remove a registered player from a competition squad and confirm the row really went. */
export async function removeCompetitionPlayer(playerId) {
  const { data, error } = await supabase.from('tournament_players').delete().eq('id', playerId).select('id');
  if (error) {
    if (/approved and locked/i.test(error.message || '')) throw new Error('This squad is approved and locked. Ask the organiser to return it, then remove the player.');
    throw new Error(error.message || 'Could not remove player');
  }
  // A blocked delete returns no error and no rows; never report success in that case.
  if (!data || !data.length) throw new Error('You do not have permission to remove this player. Ask the competition organiser.');
  return true;
}

export { squadLimits, squadSizeMessage } from '@/lib/competitionSquadRules';
