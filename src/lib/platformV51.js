import { supabase } from '@/lib/supabase';
export async function platformV51(action,payload={}){const{data,error}=await supabase.functions.invoke('platform-v51',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Request failed');return data?.data??data}
export const touchSession=(payload)=>platformV51('session_touch',payload);
export const listSessions=()=>platformV51('sessions');
export const revokeSession=(id)=>platformV51('revoke_session',{id});
export const createReferral=(payload={})=>platformV51('referral',payload);
export const completeMissionV2=(payload)=>platformV51('complete_mission_v2',payload);
export const getV51Leaderboards=(limit=25)=>platformV51('leaderboards',{limit});
export const reviewMissionCompletion=(id,approve,reason='')=>platformV51('review_completion',{id,approve,reason});
export const getPulseV2=(payload={})=>platformV51('pulse_v2',payload);
export const generateSponsorReport=(campaign_id)=>platformV51('sponsor_report',{campaign_id});
export async function platformV51Completion(action,payload={}){const{data,error}=await supabase.functions.invoke('platform-v51-completion',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Request failed');return data?.data??data}
export const listMissionsV2=(payload={})=>platformV51Completion('list_missions_v2',payload);
export const getPendingMissionReviews=()=>platformV51Completion('pending_reviews');
export const runCompetitionAutomation=(tournament_id)=>platformV51Completion('run_automation',{tournament_id});
