import { supabase } from '@/lib/supabaseClient';
async function call(action,payload={}){const {data,error}=await supabase.functions.invoke('media-marketplace-v22-public',{body:{action,...payload}});if(error){const msg=error?.context?.body?.error||error.message;throw new Error(msg||'Marketplace request failed')}if(data?.success===false)throw new Error(data.error||'Marketplace request failed');return data?.data}
export const listPublicMedia=async(operation_space_id)=>{const x=await call('list',operation_space_id?{operation_space_id}:{});return x||{products:[],bundles:[]}};
export const startMediaCheckout=(product_id,email,callback_url)=>call('checkout_product',{product_id,email,callback_url});
export const startBundleCheckout=(bundle_id,email,callback_url)=>call('checkout_bundle',{bundle_id,email,callback_url});
export const verifyMediaPayment=(reference)=>call('verify',{reference});
