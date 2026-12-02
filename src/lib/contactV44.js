import { supabase } from '@/lib/supabase';
export async function submitContactForm(payload){
 const{data,error}=await supabase.functions.invoke('contact-form-v44',{body:payload});
 if(error)throw error;
 if(data?.success===false)throw new Error(data.error||'Could not send your message');
 return data;
}
