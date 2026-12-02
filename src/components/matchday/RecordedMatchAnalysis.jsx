import {useAuth} from '@/lib/AuthContext';
import React from 'react';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/lib/supabase';
import {analysisSelect,recordedAnalysisRows} from '@/lib/recordedMatchAnalysis';

export default function RecordedMatchAnalysis({match}) {
 const {user}=useAuth();
 const {data=[],isError}=useQuery({queryKey:['recorded-match-analysis',match.id,user?.id],queryFn:async()=>{
   if(user){const result=await supabase.rpc('recorded_match_analysis_v156',{p_match_id:match.id});if(result.error)throw result.error;if(result.data?.length)return recordedAnalysisRows(result.data);}
   const {data,error}=await supabase.from('player_match_records').select(analysisSelect).eq('match_id',match.id);
   if(error)throw error;return recordedAnalysisRows(data);
 },refetchInterval:30000});
 if(isError)return <p className="p-4 text-sm text-amber-200">Recorded analysis could not be loaded. Refresh to retry.</p>;
 if(!data.length)return null;
 return <section className="mt-5 rounded-2xl border border-white/10 bg-[#111820] p-4 text-white">
   <h2 className="text-lg font-bold">Recorded match analysis</h2>
   <p className="mt-2 text-xs leading-5 text-white/60">Untimed paper-sheet observations. Counts are minimum recorded actions, not complete match totals. Unrecorded actions are unknown. Official goals and cards remain in the timeline above.</p>
   <ul className="mt-3 divide-y divide-white/10">{data.map(r=><li key={r.id} className="py-3 text-sm"><p className="font-semibold">{r.player}</p><p className="text-white/70">{r.statistic}: {r.count}</p><p className="mt-1 text-xs text-white/45">{r.team_id===match.home_team_id?match.home_team_name:match.away_team_name} · Time not recorded · {r.reference}</p></li>)}</ul>
 </section>;
}
