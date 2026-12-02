import { supabase } from '@/lib/supabaseClient';

async function invoke(action,payload={}){
  const {data,error}=await supabase.functions.invoke('media-commerce-control',{body:{action,...payload}});
  if(error) throw error;
  if(data?.success===false) throw new Error(data.error||'Media commerce request failed');
  return data?.data;
}
export const commerceDashboard=(operation_space_id)=>invoke('dashboard',{operation_space_id});
export const listMarketplaceProducts=(operation_space_id)=>invoke('list_products',{operation_space_id});
export const saveMarketplaceProduct=(payload)=>invoke('save_product',payload);
export const listCommerceAssets=(operation_space_id)=>invoke('list_assets',{operation_space_id});
export const listContributors=(operation_space_id)=>invoke('list_contributors',{operation_space_id});
export const approveContributor=(operation_space_id,contributor_id,status='approved')=>invoke('approve_contributor',{operation_space_id,contributor_id,status});
export const applyContributor=(payload)=>invoke('apply_contributor',payload);
export const myContributor=()=>invoke('my_contributor');
export const listAssignments=(operation_space_id)=>invoke('list_assignments',{operation_space_id});
export const saveAssignment=(payload)=>invoke('save_assignment',payload);
export const submitContributorStory=(payload)=>invoke('submit_story',payload);
export const listSubmissions=(operation_space_id)=>invoke('list_submissions',{operation_space_id});
export const reviewSubmission=(payload)=>invoke('review_submission',payload);
export const listSocialMedia=(operation_space_id)=>invoke('list_social',{operation_space_id});
export const saveSocialAccount=(payload)=>invoke('save_social_account',payload);
export const recordSocialPost=(payload)=>invoke('record_social_post',payload);
export const commercialSummary=(operation_space_id)=>invoke('commercial_summary',{operation_space_id});
export const snapshotCommercialReport=(operation_space_id,report_name='Commercial & Media Report')=>invoke('snapshot_commercial_report',{operation_space_id,report_name});
