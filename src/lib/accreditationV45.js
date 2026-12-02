import{supabase}from'@/lib/supabase';
export const accreditationV45={
 issue:async(_game_id,p)=>{const{data,error}=await supabase.rpc('issue_gatig_athlete_id',{p_athlete_id:p.person_id||p.id});if(error)throw error;if(data?.success===false)throw new Error(data.error||'ID issuance failed');return data?.card||data},
 checkin:async(_game_id,code,purpose)=>{const{data,error}=await supabase.rpc('gatig_checkin_accreditation',{p_code:code,p_purpose:purpose||'venue_access'});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Check-in failed');return data}
};
