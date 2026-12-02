import React from 'react';
import {Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/lib/supabase';

export default function RacketEventEntries({competitionId,tournamentId,dark=false}) {
 const query=useQuery({queryKey:['racket-event-entries',competitionId],enabled:!!competitionId,staleTime:60000,retry:1,queryFn:async()=>{
  const {data,error}=await supabase.rpc('competition_racket_entries_v1',{p_competition_id:competitionId});
  if(error)throw error;
  return data||[];
 }});
 const rows=(query.data||[]).filter(row=>!tournamentId||row.tournament_id===tournamentId);
 const text=dark?'text-white/60':'text-slate-600';
 const athlete=member=><Link to={`/waug2026/athletes/${member.athlete_id}`} className="inline-flex min-h-11 items-center break-words underline decoration-transparent hover:decoration-current focus-visible:ring-2 focus-visible:ring-blue-500">{member.name}</Link>;
 return <section aria-label="Registered event entries" className={`my-6 min-w-0 rounded-2xl border p-4 sm:p-6 ${dark?'border-white/10 bg-white/[.025] text-white':'border-slate-200 bg-white text-slate-900'}`}>
  <h2 className="text-xl font-bold">Athletes and event entries</h2>
  <p className={`mt-2 text-sm ${text}`}>Registered athletes and supplied doubles pairs. Fixtures will appear once the draw and programme are confirmed.</p>
  {query.isLoading?<p className="mt-5" role="status">Loading entries...</p>:query.isError?<p className="mt-5" role="alert">Entries could not load. <button className="min-h-11 underline" onClick={()=>query.refetch()}>Try again</button></p>:!rows.length?<p className={`mt-5 text-sm ${text}`}>Event entries will appear once confirmed.</p>:<div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-2">{rows.map(row=><section key={row.id} className={`min-w-0 rounded-xl border p-4 ${dark?'border-white/10':'border-slate-200'}`}>
   <h3 className="text-lg font-bold">{row.title}</h3>
   <p className={`mt-1 text-xs ${text}`}>{row.entries.length} {row.event_category==='mixed_doubles'?'pairs':'athletes'}</p>
   {row.partners_pending&&<p className={`mt-2 text-xs ${text}`}>Doubles partners have not yet been supplied.</p>}
   <ul className="mt-3 divide-y divide-slate-400/20">{row.entries.map(entry=><li key={entry.id} className="min-w-0 py-2"><p className="text-sm font-semibold">{entry.members.map((member,index)=><React.Fragment key={member.athlete_id}>{index>0&&<span> / </span>}{athlete(member)}</React.Fragment>)}</p><p className={`text-xs ${text}`}>{entry.institution}</p></li>)}</ul>
   {row.unpaired.length>0&&<div className="mt-4 border-t border-slate-400/20 pt-3"><h4 className="text-sm font-semibold">Partner to be confirmed</h4><ul className="mt-2">{row.unpaired.map(member=><li key={member.athlete_id} className="min-w-0 text-sm">{athlete(member)}<p className={`text-xs ${text}`}>{member.institution}</p></li>)}</ul></div>}
  </section>)}</div>}
 </section>;
}
