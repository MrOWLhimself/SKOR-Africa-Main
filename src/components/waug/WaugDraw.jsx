import React from 'react';
import {Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {waugService as api} from '@/services/waugService';
import {label,resultIsOfficial} from '@/lib/waugProduction';
export default function WaugDraw({sportId}){
 const data=useQuery({queryKey:['waug-draw',sportId],queryFn:()=>api.draw(sportId),enabled:!!sportId,staleTime:30000,refetchInterval:60000,refetchIntervalInBackground:false,retry:1});
 if(data.isLoading)return <p role="status" className="my-5 text-xs text-slate-500">Loading competition draw…</p>;
 if(data.isError)return <p className="mt-5 text-sm">The draw could not be loaded. <button className="min-h-11 underline" onClick={()=>data.refetch()}>Retry</button></p>;
 const rows=data.data?.rows||[],qualifiers=data.data?.qualifiers||[];
 if(!rows.length&&!qualifiers.length)return null;
 const stages=[...new Set(rows.map(r=>r.stage||'Round'))];
 const winner=(r,side)=>r.status==='completed'&&(r.winner_athlete_id?r.winner_athlete_id===r[`${side}_athlete_id`]:r.winner_institution_id?r.winner_institution_id===r[`${side}_institution_id`]:r[`${side}_score`]!=null&&Number(r[`${side}_score`])>Number(r[`${side==='home'?'away':'home'}_score`]));
 return <section className="waug-section"><div className="waug-section-label"><div><h2>Knockout draw & qualification</h2><p>The path through the competition. Winning sides are highlighted in SKOR lemon.</p></div></div>{rows.length>0&&<div role="region" aria-label="Knockout draw, scroll to see rounds" tabIndex="0" className="waug-bracket">{stages.map(stage=><section key={stage} className="waug-bracket-stage"><h3>{stage}</h3>{rows.filter(r=>(r.stage||'Round')===stage).map(r=><article key={r.id} className="waug-bracket-card"><Link to={`/waug2026/events/${r.id}`} aria-label={`${r.home_name||'To be confirmed'} versus ${r.away_name||'To be confirmed'}, ${stage}`}>{['home','away'].map(side=><div key={side} className={`waug-score-row ${winner(r,side)?'waug-score-row--winner':''}`}><span>{r[`${side}_name`]||'To be confirmed'}{winner(r,side)&&<span className="sr-only"> · Winner</span>}</span><strong>{r[`${side}_score`]??'–'}</strong></div>)}</Link><p>{label(r.status)}{resultIsOfficial(r)?' · Official result':''}{r.result_text?` · ${r.result_text}`:''}</p>{r.next_event_id&&<Link to={`/waug2026/events/${r.next_event_id}`}>Next round ↗</Link>}</article>)}</section>)}</div>}{qualifiers.length>0&&<div className="mt-4 grid gap-3 sm:grid-cols-2">{qualifiers.map(r=><article key={`${r.event_id}:${r.athlete_id}`} className="rounded-xl border bg-white p-4"><Link to={`/waug2026/athletes/${r.athlete_id}`} className="font-semibold underline">{r.full_name}</Link><p className="mt-2 text-sm">{r.institution_name} · Qualified</p><Link to={`/waug2026/events/${r.event_id}`} className="inline-flex min-h-11 items-center text-sm underline">View next event</Link></article>)}</div>}</section>;
}
