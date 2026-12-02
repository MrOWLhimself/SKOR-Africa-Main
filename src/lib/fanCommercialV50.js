import { supabase } from '@/lib/supabase';

export async function fanCommercial(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('fan-commercial-v50', { body: { action, ...payload } });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Request failed');
  return data?.data ?? data;
}

export const listMissions = () => fanCommercial('list_missions');
export const completeMission = (mission_id, extra = {}) => fanCommercial('complete_mission', { mission_id, ...extra });
export const awardFanAction = (payload) => fanCommercial('award_action', payload);
export const myFanWallet = () => fanCommercial('my_wallet');
export const listRewards = () => fanCommercial('list_rewards');
export const claimReward = (reward_id) => fanCommercial('claim_reward', { reward_id });
export const getPulse = (tournament_id = null) => fanCommercial('pulse', { tournament_id });
export const commercialOverview = () => fanCommercial('commercial_overview');
export const saveCampaign = (campaign) => fanCommercial('save_campaign', { campaign });
export const saveMission = (mission) => fanCommercial('save_mission', { mission });
export const saveReward = (reward) => fanCommercial('save_reward', { reward });
