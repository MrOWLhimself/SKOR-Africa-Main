import { supabase } from '@/lib/supabase';
const rpc=async(name,params={})=>{const {data,error}=await supabase.rpc(name,params);if(error)throw error;return data;};
export const spatialAnalysisService={
 diagnostics:matchId=>rpc('phase12_get_spatial_diagnostics',{p_match_id:matchId}),
 recalculate:matchId=>rpc('phase12_recalculate_spatial_match',{p_match_id:matchId}),
 shotMap:(matchId,{teamId=null,playerId=null,period=null}={})=>rpc('phase12_get_shot_map',{p_match_id:matchId,p_team_id:teamId,p_player_id:playerId,p_period:period}),
 passingMap:(matchId,{playerId=null,teamId=null}={})=>rpc('phase12_get_passing_map',{p_match_id:matchId,p_player_id:playerId,p_team_id:teamId}),
 defensiveMap:(matchId,{playerId=null,teamId=null}={})=>rpc('phase12_get_defensive_map',{p_match_id:matchId,p_player_id:playerId,p_team_id:teamId}),
 passingNetwork:(matchId,teamId,threshold=80)=>rpc('phase12_get_passing_network',{p_match_id:matchId,p_team_id:teamId,p_min_receiver_coverage:threshold}),
 playerSpatial:async(matchId)=>{const {data,error}=await supabase.from('player_match_spatial_stats').select('*').eq('match_id',matchId);if(error)throw error;return data||[];},
 teamSpatial:async(matchId)=>{const {data,error}=await supabase.from('team_match_spatial_stats').select('*').eq('match_id',matchId);if(error)throw error;return data||[];},
};
