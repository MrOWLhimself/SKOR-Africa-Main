import { supabase } from '@/lib/supabase';
export async function applyTelegramPremiumUI(){
 const {data,error}=await supabase.functions.invoke('telegram-ui-setup-v41',{body:{action:'apply'}});
 if(error)throw error;if(data?.success===false)throw new Error(data.error||'Could not configure Telegram UI');return data;
}
