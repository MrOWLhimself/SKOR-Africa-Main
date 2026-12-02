import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {waugService as api} from '@/services/waugService';

export default function WaugHonours({athleteId,personId,institutionId,eventId,sportId,dark=false}){
 const [page,setPage]=useState(0),enabled=!!(athleteId||personId||institutionId||eventId||sportId);
 const query=useQuery({queryKey:['waug-honours',athleteId,personId,institutionId,eventId,sportId,page],queryFn:()=>api.honours({athlete:athleteId,person:personId,institution:institutionId,event:eventId,sport:sportId},page*50),enabled,retry:1,staleTime:15000,refetchInterval:30000,refetchIntervalInBackground:false});
 if(!enabled)return null;
 if(query.isLoading)return <p className="mt-5 text-sm" role="status">Loading official awards and records...</p>;
 if(query.isError)return <p className="mt-5 text-sm" role="alert">Awards and records could not be loaded. <button className="min-h-11 underline" onClick={()=>query.refetch()}>Retry</button></p>;
 const rows=query.data?.rows||[];
 if(!rows.length&&personId)return null;
 return <section className={`mt-6 rounded-2xl border p-5 ${dark?'border-white/10 bg-white/[.03] text-white':'bg-white text-slate-900'}`}><h2 className="text-xl font-bold">WAUG 2026 awards and records</h2>{!rows.length?<p className="mt-3 text-sm">No official awards or records have been published yet.</p>:<div className="mt-4 grid gap-4 sm:grid-cols-2">{rows.map((r,index)=><article key={`${r.event_id}:${r.code}:${r.athlete_id||index}`} className="rounded-xl border p-4"><p className="text-xs">{r.sport_name} · Official</p><h3 className="mt-2 font-bold">{r.label}</h3><p className="mt-2 text-sm">{r.athlete_id?<Link className="underline" to={`/waug2026/athletes/${r.athlete_id}`}>{r.athlete_name}</Link>:r.athlete_name}</p><p className="mt-1 text-sm">{r.institution_name}</p>{r.kind==='record'&&<><p className="mt-3 text-xl font-bold">{r.mark} {r.unit}</p>{r.previous_record&&<p className="mt-2 text-xs">Previous verified record: {r.previous_record}{r.previous_holder?` (${r.previous_holder})`:''}</p>}</>}<Link className="mt-3 inline-flex min-h-11 items-center text-sm underline" to={`/waug2026/events/${r.event_id}`}>{r.title}</Link><p className="text-xs">{r.event_date} · {r.venue_name||'Venue not supplied'}</p></article>)}</div>}{(query.data?.total||0)>50&&<div className="mt-4 flex justify-between"><button disabled={!page} className="min-h-11 underline disabled:opacity-40" onClick={()=>setPage(p=>p-1)}>Previous</button><button disabled={(page+1)*50>=query.data.total} className="min-h-11 underline disabled:opacity-40" onClick={()=>setPage(p=>p+1)}>Next</button></div>}</section>;
}
