import React,{useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/lib/supabase';
import {audienceLabel,audienceNumber} from '@/lib/competitionAudience';
// Preserve section analytics for older tournaments without a parent competition.
// These are tab openings, never combined page-view totals.
export default function StandaloneTournamentActivity({tournamentId}){
 const[days,setDays]=useState(30);
 const q=useQuery({queryKey:['standalone-tournament-activity',tournamentId,days],retry:false,queryFn:async()=>{
  const rows=[];for(let offset=0;offset<50000;offset+=500){let request=supabase.from('tournament_page_views').select('id,page_section,session_id,created_at').eq('tournament_id',tournamentId).order('created_at').order('id');if(days)request=request.gte('created_at',new Date(Date.now()-days*86400000).toISOString());const{data,error}=await request.range(offset,offset+499);if(error)throw error;rows.push(...(data||[]));if((data||[]).length<500)return rows}throw new Error('This tournament needs server-side aggregation before its complete report can be displayed.');
 }});
 const counts=new Map();for(const row of q.data||[])counts.set(row.page_section||'overview',(counts.get(row.page_section||'overview')||0)+1);
 return <section className="space-y-4"><p className="text-sm text-muted-foreground">This tournament has no linked competition. Section activity is available below; link it to a competition for the combined page-view report.</p><label className="block text-sm">Activity range<select aria-label="Activity range" className="ml-2 min-h-11 rounded-xl border border-border bg-background px-3" value={days??'all'} onChange={e=>setDays(e.target.value==='all'?null:Number(e.target.value))}><option value="7">7 days</option><option value="30">30 days</option><option value="all">All time</option></select></label>{q.isPending?<p role="status">Loading section activity...</p>:q.isError?<p role="alert">Unable to load activity. {q.error?.message}</p>:<><p className="text-lg">{audienceNumber(q.data.length)} tab openings</p><p className="text-sm text-muted-foreground">{audienceNumber(new Set(q.data.map(r=>r.session_id).filter(Boolean)).size)} identified sessions. These are not unique people.</p><div className="space-y-3">{[...counts].sort((a,b)=>b[1]-a[1]).map(([name,count])=><div key={name} className="flex justify-between gap-3 text-sm"><span>{audienceLabel(name)}</span><span>{audienceNumber(count)} opens</span></div>)}</div></>}<button className="min-h-11 rounded-xl border border-border px-4" disabled={q.isFetching} onClick={()=>q.refetch()}>Refresh activity</button></section>
}
