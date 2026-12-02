import { supabase } from '@/lib/supabaseClient';
export async function activationControl(action,payload={}){const {data,error}=await supabase.functions.invoke('partner-activation-v32',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Activation request failed');return data?.data}
export const loadPartnerActivations=()=>activationControl('overview');
export const connectPartnerSource=(payload)=>activationControl('connect_source',payload);
