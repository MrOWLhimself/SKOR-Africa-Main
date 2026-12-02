import { supabase } from '@/lib/supabase';
async function invoke(body) {
  const { data, error } = await supabase.functions.invoke('club-commercial-admin-v7210', { body });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Admin request failed');
  return data?.data ?? data;
}
export const clubCommercialAdminService = {
  overview: () => invoke({ action: 'overview' }),
  club: (clubId) => invoke({ action: 'club', club_id: clubId }),
  action: (action, payload = {}) => invoke({ action, ...payload }),
};
