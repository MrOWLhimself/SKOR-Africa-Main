import { supabase } from '@/lib/supabase';
export const headToHeadQuery = (teamA, teamB) => ({
  queryKey:['platform-head-to-head-v167',teamA,teamB],
  queryFn:async()=>{
    const {data,error}=await supabase.rpc('public_team_head_to_head',{p_team_a_id:teamA,p_team_b_id:teamB,p_competition_id:null});
    if(error)throw error;
    if(!data||!Array.isArray(data.matches))throw new Error('Head-to-head history could not be loaded. Please refresh and try again.');
    return data;
  },
  staleTime:60000,
});
