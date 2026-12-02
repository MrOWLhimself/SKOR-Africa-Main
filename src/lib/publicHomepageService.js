import { supabase } from '@/lib/supabase';

const emptySnapshot = {
  counts: { tournaments: 0, teams: 0, players: 0, clubs: 0, matches: 0 },
  competitions: [],
  tournaments: [],
  live_matches: [],
  completed_matches: [],
  upcoming_matches: [],
  top_players: [],
  clubs: [],
  standings: [],
  news: [],
};

export async function getPublicHomepageSnapshot() {
  const { data, error } = await supabase.rpc('get_public_homepage_snapshot');
  if (error) throw error;
  return { ...emptySnapshot, ...(data || {}), counts: { ...emptySnapshot.counts, ...(data?.counts || {}) } };
}
