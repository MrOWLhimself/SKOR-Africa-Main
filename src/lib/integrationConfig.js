import { supabase } from '@/lib/supabaseClient';
async function call(action,payload={}){const {data,error}=await supabase.functions.invoke('platform-integration-config-v23',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Integration request failed');return data?.data}
export const integrationStatus=()=>call('status');
export const savePaystack=(payload)=>call('save_paystack',payload);
export const saveMeta=(payload)=>call('save_meta',payload);
export const saveTikTok=(payload)=>call('save_tiktok',payload);
export const saveS3=(payload)=>call('save_s3',payload);
export const testPaystack=()=>call('test_paystack');
export const testMeta=()=>call('test_meta');
