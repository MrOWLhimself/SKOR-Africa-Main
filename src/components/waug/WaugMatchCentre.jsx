import WaugHonours from './WaugHonours';
import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/lib/AuthContext';
import {waugService as api} from '@/services/waugService';
import {label,eventName,resultText,resultIsOfficial} from '@/lib/waugProduction';
import WaugLineups from './WaugLineups';
import WaugTimeline from './WaugTimeline';
import CommercialSponsorSlot from '@/components/sponsors/CommercialSponsorSlot';

const ResultEditor=React.lazy(()=>import('@/pages/Waug2026Admin').then(m=>({default:m.ResultEditor})));
export default function WaugMatchCentre({match}){
 const {user}=useAuth(),qc=useQueryClient(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const data=useQuery({queryKey:['waug-match-context',match.id,user?.id||'public'],queryFn:()=>api.matchContext(match.id,!!user?.id),retry:1,staleTime:10000,refetchInterval:match.status==='Live'?15000:30000,refetchIntervalInBackground:false});
 const refresh=async()=>{await Promise.all([qc.invalidateQueries({queryKey:['waug-match-context',match.id]}),qc.invalidateQueries({queryKey:['match',match.id]}),qc.invalidateQueries({queryKey:['waug-public']}),qc.invalidateQueries({queryKey:['waug-honours']}),qc.invalidateQueries({queryKey:['waug-athlete-statistics']}),qc.invalidateQueries({queryKey:['waug-admin']}),qc.invalidateQueries({queryKey:['waug-event-context']})]);};
 const run=async(fn,success)=>{if(busy)return;setBusy(true);setError('');setMessage('');try{await fn();if(success)setMessage(success);}catch(e){setError(e.message||'This change could not be saved. Check your connection and try again.');}finally{setBusy(false);}};
 const row=data.data?.event,permissions=data.data?.permissions||{},context=data.data?.context||{};
 if(data.isLoading)return <main className="mx-auto max-w-5xl px-4 py-12" role="status">Loading WAUG Match Centre...</main>;
 if(data.isError||!row)return <main className="mx-auto max-w-5xl px-4 py-12"><h1 className="text-2xl font-bold">This WAUG fixture is unavailable</h1><p className="mt-3 text-sm">The fixture may be awaiting programme approval. You can check the confirmed schedule or try again.</p><div className="mt-4 flex gap-4"><Link className="min-h-11 py-3 underline" to="/waug2026/schedule">WAUG schedule</Link><button className="min-h-11 underline" onClick={()=>data.refetch()}>Retry</button></div></main>;
 const score=resultText(row),official=resultIsOfficial(row);
 return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-slate-900"><nav aria-label="WAUG fixture navigation" className="flex flex-wrap gap-4 text-sm"><Link className="min-h-11 py-3 underline" to="/waug2026">WAUG 2026</Link><Link className="min-h-11 py-3 underline" to="/waug2026/schedule">Schedule</Link><Link className="min-h-11 py-3 underline" to="/waug2026/results">Official results</Link></nav>
 <section className="rounded-3xl bg-[#071A3B] p-5 text-white sm:p-8"><p className="text-xs font-bold tracking-wide">WAUG 2026 · {match.sport||'Team sport'}</p><h1 className="mt-4 text-2xl font-black leading-tight sm:text-4xl">{eventName(row)}</h1><div className="mt-4 flex flex-wrap gap-3 text-sm"><span>{label(row.status)}</span><span>{official?'Official result':row.verification_status==='official'?'Awaiting publication':label(row.verification_status)}</span></div>{score?<p className="mt-6 text-4xl font-black sm:text-6xl">{score}</p>:<p className="mt-5 text-sm text-white/80">{row.status==='completed'?'Result awaiting official publication.':'Score will appear when play starts.'}</p>}<p className="mt-5 text-sm text-white/80">{row.event_date} {row.start_time} · {row.venue_name||match.venue||'Venue to be confirmed'}{row.stage?` · ${row.stage}`:''}</p>{permissions.operations&&!official&&<p className="mt-4 text-xs text-white/70">You are viewing an operational result. Confirmed public results appear after official publication.</p>}</section>
 {row.units?.length>0&&<section className="rounded-2xl border bg-white p-5"><h2 className="text-xl font-bold">Sets and periods</h2><div className="mt-4 flex flex-wrap gap-3">{row.units.map((u,i)=><div key={i} className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-600">{label(u.unit_type||'set')} {u.unit_number||i+1}</p><p className="mt-2 text-xl font-bold">{u.home_score} - {u.away_score}</p></div>)}</div></section>}
 {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}{message&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">{message}</p>}
 {permissions.operations&&<React.Suspense fallback={<p role="status">Loading result controls...</p>}><fieldset disabled={busy}><ResultEditor event={row} entries={context.entries||[]} athletes={context.athletes||[]} institutions={context.institutions||[]} run={run} onDone={refresh} canWrite={permissions.write} canVerify={permissions.verify} canPublish={permissions.publish}/></fieldset></React.Suspense>}
 <WaugHonours key={row.id} eventId={row.id}/><WaugLineups matchId={match.id} userId={user?.id} operations={!!permissions.operations}/>
 <WaugTimeline matchId={match.id} userId={user?.id} operations={!!permissions.operations} onDone={refresh}/>
 <section className="rounded-2xl border bg-white p-5"><h2 className="text-lg font-bold">Event record</h2><p className="mt-3 text-sm text-slate-600">Confirmed performances and Games results use this fixture's WAUG event record.</p><Link className="mt-3 inline-flex min-h-11 items-center underline" to={`/waug2026/events/${row.id}`}>View event details</Link></section>
 <CommercialSponsorSlot placementKey="games_hub_inline" gameId={row.game_id} sportSlug={row.sport_slug||null} matchId={match.id}/>
 </main>;
}
