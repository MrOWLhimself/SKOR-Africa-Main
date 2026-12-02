import { supabase } from '@/lib/supabase';

export async function getPublicFanPredictionCount() {
  const { data, error } = await supabase.rpc('get_public_fan_prediction_count');
  if (error) throw error;
  return Number(data || 0);
}

export async function getPublicMatchPredictionSentiment(matchId) {
  if (!matchId) return { total: 0, home: 0, draw: 0, away: 0 };
  const { data, error } = await supabase.rpc('get_public_match_prediction_sentiment', { p_match_id: matchId });
  if (error) throw error;
  return data || { total: 0, home: 0, draw: 0, away: 0 };
}
