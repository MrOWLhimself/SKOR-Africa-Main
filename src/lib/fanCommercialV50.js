import { supabase } from '@/lib/supabase';

export async function fanCommercial(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('fan-commercial-v50', { body: { action, ...payload } });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Request failed');
  return data?.data ?? data;
}

async function signedIn() {
  const { data } = await supabase.auth.getSession();
  return !!data?.session;
}

// Guests cannot call the edge function (401), but active missions and rewards are public (RLS),
// so read them directly and let the page invite the visitor to sign in to take part.
export async function listMissions() {
  if (await signedIn()) return fanCommercial('list_missions');
  const now = new Date().toISOString();
  const { data, error } = await supabase.from('fan_missions').select('*').eq('status', 'active').order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).filter((m) => (!m.starts_at || m.starts_at <= now) && (!m.ends_at || m.ends_at >= now)).map((m) => ({ ...m, completed: false }));
}
export const completeMission = (mission_id, extra = {}) => fanCommercial('complete_mission', { mission_id, ...extra });
export const awardFanAction = (payload) => fanCommercial('award_action', payload);
export const myFanWallet = () => fanCommercial('my_wallet');
export async function listRewards() {
  if (await signedIn()) return fanCommercial('list_rewards');
  const { data, error } = await supabase.from('fan_reward_catalog').select('*').eq('status', 'active').order('points_cost');
  if (error) throw error;
  return data || [];
}
export const claimReward = (reward_id) => fanCommercial('claim_reward', { reward_id });
export const getPulse = (tournament_id = null) => fanCommercial('pulse', { tournament_id });
export const commercialOverview = () => fanCommercial('commercial_overview');
export const saveCampaign = (campaign) => fanCommercial('save_campaign', { campaign });
export const saveMission = (mission) => fanCommercial('save_mission', { mission });
export const saveReward = (reward) => fanCommercial('save_reward', { reward });
