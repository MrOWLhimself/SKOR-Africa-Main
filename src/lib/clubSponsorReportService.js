import { supabase } from '@/lib/supabase';
export async function getClubSponsorReport(clubId, from, to) {
  const { data, error } = await supabase.functions.invoke('club-sponsor-report-v7210', {
    body: { club_id: clubId, from, to },
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Sponsor report failed');
  return data?.data ?? data;
}
