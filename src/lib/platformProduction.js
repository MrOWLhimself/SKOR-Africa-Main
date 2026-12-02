import { supabase } from '@/lib/supabaseClient';
async function call(action,payload={}){const {data,error}=await supabase.functions.invoke('platform-production-v22',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Production request failed');return data?.data}
export const productionReadiness=(operation_space_id)=>call('readiness',{operation_space_id});
export const moderateAsset=(payload)=>call('moderate_asset',payload);
export const batchAssetUpdate=(payload)=>call('batch_asset_update',payload);
export const queueMediaJob=(payload)=>call('queue_media_job',payload);
export const publishSubmission=(payload)=>call('publish_submission',payload);
export const saveContributorAvailability=(payload)=>call('save_availability',payload);
export const contributorStatement=()=>call('contributor_statement');
export const sponsorInventory=(operation_space_id)=>call('sponsor_inventory_list',{operation_space_id});
export const saveSponsorInventory=(payload)=>call('sponsor_inventory_save',payload);
export const bookSponsorInventory=(payload)=>call('sponsor_book',payload);
export const recordSponsorDelivery=(payload)=>call('sponsor_deliver',payload);
export const issueMediaLicense=(payload)=>call('issue_license',payload);
export const listMediaLicenses=(operation_space_id)=>call('list_licenses',{operation_space_id});
export const securitySummary=()=>call('security_summary');
export const resolveSecurityEvent=(event_id,notes='')=>call('resolve_security',{event_id,notes});
export async function notifyContributorAssignment(operation_space_id,assignment_id){const {data,error}=await supabase.functions.invoke('contributor-assignment-notify-v22',{body:{operation_space_id,assignment_id}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Could not notify contributor');return data?.data}
export async function processMediaJobs(operation_space_id,limit=50){const {data,error}=await supabase.functions.invoke('media-processing-v22',{body:{operation_space_id,limit}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Media processing failed');return data?.data}
