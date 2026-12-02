import React from 'react';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/lib/supabase';
const metrics=[['shots','Shots'],['shots_on_target','On target'],['passes_attempted','Pass attempts'],['passes_completed','Completed passes'],['pass_accuracy','Pass accuracy'],['key_passes','Key passes'],['dribbles_completed','Successful dribbles'],['tackles_won','Tackles won'],['interceptions','Interceptions'],['clearances','Clearances'],['blocks','Blocks'],['recoveries','Recoveries'],['saves','Saves'],['errors','Errors']];
const minute=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
export default function FootballDetailReport({matchId}){
 const q=useQuery({queryKey:['football-detail-report',matchId],queryFn:async()=>{const {data,error}=await supabase.rpc('football_detail_report_v163',{p_match_id:matchId});if(error)throw error;return data;},refetchInterval:30000});
 return <details className="m-4 rounded-2xl border border-white/15 bg-[#101820] p-4 text-white print:break-before-page"><summary className="min-h-11 cursor-pointer font-bold">Recorded actions and goalkeeper report</summary>
 {q.isLoading?<p role="status">Loading report...</p>:q.error?<p role="alert">{q.error.message}<button onClick={()=>q.refetch()} className="ml-3 min-h-11 underline">Retry</button></p>:<div className="space-y-4">
 <p className="text-sm text-white/65">{q.data?.explanation||'No played statistics are available for this match.'}</p>
 {q.data?.excluded_duplicate_suspects>0&&<p className="text-sm text-amber-200">{q.data.excluded_duplicate_suspects} suspected duplicate actions excluded pending review.</p>}
 {(q.data?.players||[]).map(p=><section key={p.player_id} className="rounded-xl border border-white/10 p-3"><h3 className="font-bold">{p.player_name}</h3><p className="mt-1 text-xs text-white/60">{p.recorded_actions} recorded actions</p><dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{metrics.filter(([k])=>p[k]!=null).map(([k,label])=><div key={k}><dt className="text-xs text-white/60">{label}</dt><dd>{p[k]}{k==='pass_accuracy'?'%':''}</dd></div>)}</dl></section>)}
 <h3 className="font-bold">Goalkeeper time on the field</h3>
 {!(q.data?.goalkeepers||[]).length&&<p className="text-sm text-white/60">No goalkeeper intervals can be confirmed from the lineup and events.</p>}
 {(q.data?.goalkeepers||[]).map((g,i)=><p key={`${g.player_id}-${i}`} className="text-sm">{g.player_name}: {minute(g.from_second)} to {minute(g.to_second)}, {g.goals_conceded} recorded goals conceded during this interval.</p>)}
 <p className="text-xs text-white/60">Goalkeeper intervals use confirmed lineups and accepted changes. A missing goal event cannot be assigned to an individual goalkeeper.</p>
 <button onClick={()=>window.print()} className="min-h-11 rounded-lg border border-white/20 px-4 print:hidden">Print report</button>
 </div>}
 </details>;
}
