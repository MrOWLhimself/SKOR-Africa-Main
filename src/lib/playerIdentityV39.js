import { supabase } from '@/lib/supabase';
async function invoke(fn,body){const {data,error}=await supabase.functions.invoke(fn,{body});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Request failed');return data?.data}
export const playerIdentity={
 my:(profile_id)=>invoke('player-profile-control-v39',{action:'my_profile',profile_id}),
 save:(profile_id,patch,note='')=>invoke('player-profile-control-v39',{action:'save_profile',profile_id,patch,note}),
 sport:(profile_id,sport_profile)=>invoke('player-profile-control-v39',{action:'save_sport_profile',profile_id,sport_profile}),
 portfolio:(profile_id,item)=>invoke('player-profile-control-v39',{action:'add_portfolio',profile_id,item}),
 representative:(profile_id,representative)=>invoke('player-profile-control-v39',{action:'add_representative',profile_id,representative}),
 claim:(profile_id,proof_type,proof_value,proof_files=[])=>invoke('player-profile-control-v39',{action:'submit_claim',profile_id,proof_type,proof_value,proof_files}),
 claimQueue:()=>invoke('player-profile-control-v39',{action:'claim_queue'}),
 reviewClaim:(id,decision,notes='')=>invoke('player-profile-control-v39',{action:'review_claim',id,decision,notes}),
 public:(args)=>invoke('player-profile-public-v39',args),
};
