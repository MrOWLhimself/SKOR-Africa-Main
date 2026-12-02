import { supabase } from '@/lib/supabaseClient';
async function call(action,payload={}){const {data,error}=await supabase.functions.invoke('media-enrichment-control',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Media enrichment request failed');return data?.data}
export const saveSocialCredentials=(payload)=>call('save_social_credentials',payload);
export async function syncSocialAccount(operation_space_id,account_id){try{await oauth('refresh',{operation_space_id,account_id})}catch(error){console.warn('[SKOR recovery] src/lib/mediaEnrichment.js', error)}return call('sync_social_account',{operation_space_id,account_id})}
export const bulkRegisterAssets=(payload)=>call('bulk_register_assets',payload);
export const listBundles=(operation_space_id)=>call('list_bundles',{operation_space_id});
export const saveBundle=(payload)=>call('save_bundle',payload);
export const listSponsorCampaigns=(operation_space_id)=>call('list_sponsor_campaigns',{operation_space_id});
export const saveSponsorCampaign=(payload)=>call('save_sponsor_campaign',payload);
export const myPayout=()=>call('my_payout');
export const savePayoutAccount=(payload)=>call('save_payout_account',payload);
export const requestPayout=(amount_minor)=>call('request_payout',{amount_minor});
export const listPayoutRequests=()=>call('list_payout_requests');
export const reviewPayout=(request_id,status,payment_reference='',notes='')=>call('review_payout',{request_id,status,payment_reference,notes});
export const combinedMediaReport=(operation_space_id)=>call('combined_report',{operation_space_id});

export async function attachSponsorToProduct(payload){const {data,error}=await supabase.functions.invoke('media-product-sponsor-control',{body:payload});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Could not attach sponsor');return data?.data}

export async function processPaystackPayout(request_id){const {data,error}=await supabase.functions.invoke('contributor-payout-paystack',{body:{request_id}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Could not process payout');return data?.data}

async function oauth(action,payload={}){const {data,error}=await supabase.functions.invoke('social-oauth-v23',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Social OAuth request failed');return data?.data}
export const startSocialOAuth=(payload)=>oauth('start',payload);
export const exchangeSocialOAuth=(payload)=>oauth('exchange',payload);
async function tagging(action,payload={}){const {data,error}=await supabase.functions.invoke('media-tagging-control',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Media tagging request failed');return data?.data}
export const searchMediaTagEntities=(operation_space_id,q='')=>tagging('search',{operation_space_id,q});
export const linkMediaEntity=(payload)=>tagging('link',payload);
export const listMediaLinks=(operation_space_id,asset_id)=>tagging('list_links',{operation_space_id,asset_id});
