import { supabase } from '@/lib/supabase';

async function invoke(name, body = {}) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Request failed');
  return data?.data ?? data;
}

export const clubPremiumService = {
  profileOverview: (clubId) => invoke('club-profile-v7210', { action: 'overview', club_id: clubId }),
  saveProfile: (clubId, site) => invoke('club-profile-v7210', { action: 'save', club_id: clubId, site }),
  requestVerification: (clubId, notes = '') => invoke('club-profile-v7210', { action: 'request_verification', club_id: clubId, notes }),
  enterpriseOverview: (clubId) => invoke('club-enterprise-v7210', { action: 'overview', club_id: clubId }),
  enterpriseAction: (clubId, action, payload = {}) => invoke('club-enterprise-v7210', { action, club_id: clubId, ...payload }),
};
