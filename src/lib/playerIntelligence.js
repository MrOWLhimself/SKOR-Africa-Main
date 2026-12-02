import { supabase } from '@/lib/supabase';

async function call(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('player-intelligence-v1', { body: { action, ...payload } });
  if (error) throw error;
  if (data?.success === false) {
    const next = new Error(data.error || 'Player intelligence request failed');
    next.entitlement = data.entitlement;
    throw next;
  }
  return data?.data;
}

export const playerIntelligence = {
  discover: filters => call('discover', filters),
  compare: profile_ids => call('compare', { profile_ids }),
  publicProfile: profile_id => call('public_profile_intelligence', { profile_id }),
  saveReport: payload => call('save_report', payload),
  myReports: () => call('my_reports'),
  saveEligibility: payload => call('save_eligibility', payload),
  reviewQueue: () => call('review_queue'),
  reviewRecord: payload => call('review_record', payload),
};
