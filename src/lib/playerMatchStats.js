import { supabase } from '@/lib/supabase';

export async function getPlayerMatchRecords(profileId) {
  if (!profileId) return [];
  const [{data,error},{data:seasonStatistics,error:seasonError}] = await Promise.all([
    supabase.from('player_match_records').select('*').eq('profile_id',profileId).neq('verification_status','disputed'),
    supabase.from('player_season_statistics_unified').select('*').eq('profile_id',profileId),
  ]);
  if (error) throw error;
  if (seasonError) throw seasonError;
  const rows = data || [];
  rows.seasonStatistics = seasonStatistics || [];
  return rows;
}

export { calculatePlayerMatchStats } from './calculatePlayerMatchStats.js';
