import { supabase } from '@/lib/supabase';
async function invoke(fn,body){
  const {data,error}=await supabase.functions.invoke(fn,{body});
  if(error) throw error;
  if(data?.success===false) throw new Error(data.error||'Request failed');
  return data?.data;
}
export const clubGovernance={
  overview:(club_id)=>invoke('club-governance-control-v38',{action:'overview',club_id}),
  saveRole:(club_id,role)=>invoke('club-governance-control-v38',{action:'save_role',club_id,role}),
  revokeRole:(club_id,id)=>invoke('club-governance-control-v38',{action:'revoke_role',club_id,id}),
  submitMovement:(club_id,movement_id,notes='')=>invoke('club-governance-control-v38',{action:'submit_movement',club_id,movement_id,notes}),
  movementQueue:()=>invoke('club-governance-control-v38',{action:'movement_queue'}),
  reviewMovement:(request_id,decision,notes='')=>invoke('club-governance-control-v38',{action:'review_movement',request_id,decision,notes}),
  sponsorReport:(club_id)=>invoke('club-governance-control-v38',{action:'sponsor_report',club_id}),
  storageReadiness:(club_id)=>invoke('club-governance-control-v38',{action:'storage_readiness',club_id}),
};
export const clubDiscovery={
  trials:(filters={})=>invoke('club-discovery-public-v38',{action:'trials',...filters}),
  verifyMovement:(id)=>invoke('club-discovery-public-v38',{action:'movement_verify',id}),
  sponsorClick:(club_id,sponsor_id)=>invoke('club-discovery-public-v38',{action:'sponsor_click',club_id,sponsor_id}),
};
