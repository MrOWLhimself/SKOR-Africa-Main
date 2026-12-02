import { supabase } from '@/lib/supabaseClient';

export async function partnerControl(action,payload={}){
  const {data,error}=await supabase.functions.invoke('partner-platform-control-v31',{body:{action,...payload}});
  if(error) throw error;
  if(data?.success===false) throw new Error(data.error||'Partner platform request failed');
  return data?.data;
}
export const loadPartnerOverview=()=>partnerControl('overview');
export const savePartner=(payload)=>partnerControl('save_partner',payload);
export const saveOpportunity=(payload)=>partnerControl('save_opportunity',payload);
export const logPartnerActivity=(payload)=>partnerControl('log_activity',payload);
export const createPartnerDemo=(payload)=>partnerControl('create_demo',payload);
export const startPartnerOnboarding=(payload)=>partnerControl('start_onboarding',payload);
export const createPartnerFeed=(payload)=>partnerControl('create_feed',payload);
export const createPartnerApiKey=(payload)=>partnerControl('create_api_key',payload);
export const createEmbedWidget=(payload)=>partnerControl('create_widget',payload);
export const recordCommercialEntry=(payload)=>partnerControl('record_commercial',payload);
export const recordHealthCheck=(payload)=>partnerControl('record_health',payload);
export const queuePlatformBackup=(payload)=>partnerControl('queue_backup',payload);
