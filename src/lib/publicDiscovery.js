import { supabase } from '@/lib/supabaseClient';
async function call(action,payload={}){const {data,error}=await supabase.functions.invoke('skor-public-discovery-v22',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Discovery request failed');return data?.data}
export const globalDiscovery=(q)=>call('search',{q});
export const athleteMedia=(payload)=>call('athlete_media',payload);
export const verifyMediaLicense=(license_code)=>call('license_verify',{license_code});
