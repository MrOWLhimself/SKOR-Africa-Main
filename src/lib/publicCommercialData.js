import { supabase } from '@/lib/supabase';

async function rpc(name, params) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return data;
}

export async function getPublicTournamentSponsors(tournamentId) {
  if (!tournamentId) return [];
  return (await rpc('get_public_tournament_sponsors', {
    p_tournament_id: tournamentId,
  })) || [];
}

export async function getPublicSingleMatchSponsors(eventId) {
  if (!eventId) return [];
  return (await rpc('get_public_single_match_sponsors', { p_event_id: eventId })) || [];
}

export async function getPublicPredictionShare(token) {
  if (!token) return null;
  return await rpc('get_public_prediction_share', { p_token: token });
}
