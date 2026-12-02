import React from 'react';
import {useQuery} from '@tanstack/react-query';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {Activity,ArrowLeft,CheckCircle2,Database,ExternalLink,ShieldCheck} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {SPORT_ICONS} from '@/lib/constants';

const tone={verified:'text-emerald-500',confirmed:'text-emerald-500',pending:'text-amber-500'};
const sourceLabel={football_match:'Football Matchday',game_event:'Games Runtime',native_event:'Universal Runtime'};

function eventTarget(event){return `/sport-event/${event.source_type}/${event.source_id}`;}

export default function UniversalSportEngineConsole(){
  const [params]=useSearchParams();
  const navigate=useNavigate();
  const contextType=params.get('context_type')||'tournament';
  const contextId=params.get('context_id')||params.get('id');
  const {data,isLoading,error}=useQuery({
    queryKey:['universal-sport-console',contextType,contextId],
    enabled:!!contextId,
    queryFn:async()=>{
      const {data:result,error:queryError}=await supabase.rpc('get_universal_sport_console',{
        p_context_type:contextType,p_context_id:String(contextId),
      });
      if(queryError) throw queryError;
      return result||{};
    },
  });
  if(!contextId) return <div className="max-w-3xl mx-auto p-8"><h1 className="text-3xl font-black">Choose a sport context</h1><p className="text-muted-foreground mt-2">Open this console from a competition, tournament or Games sport.</p></div>;
  if(isLoading) return <div className="min-h-screen bg-background"/>;
  if(error) return <div className="max-w-3xl mx-auto p-8"><h1 className="text-3xl font-black">Universal engine unavailable</h1><p className="text-destructive mt-2">{error.message}</p></div>;
  const engine=data?.engine||{},contract=data?.contract||{},events=data?.events||[];
  const sport=engine?.sport||{};
  const manageTarget=contextType==='tournament'?`/sport-engine/manage?id=${contextId}`:null;
  return <div className="min-h-screen bg-background text-foreground">
    <header className="border-b border-border"><div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <button onClick={()=>navigate(-1)} className="text-sm text-muted-foreground inline-flex items-center gap-2"><ArrowLeft size={15}/> Back</button>
      <p className="text-primary text-[11px] font-black tracking-[.18em] mt-5">SKOR UNIVERSAL SPORTS ENGINE • {contract.contract_version?.toUpperCase()||'V14'}</p>
      <div className="flex flex-wrap items-end justify-between gap-4 mt-1"><div><h1 className="text-3xl sm:text-4xl font-black">{SPORT_ICONS[sport.name]||'🏆'} {sport.name||'Sport'} Control</h1><p className="text-sm text-muted-foreground mt-2">One contract, with the existing specialist engine kept as the authoritative source.</p></div>{manageTarget&&<button onClick={()=>navigate(manageTarget)} className="rounded-xl bg-primary text-primary-foreground px-4 py-3 font-black inline-flex items-center gap-2">Open result operator <ExternalLink size={15}/></button>}</div>
    </div></header>
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[["Engine",engine?.engine?.key||'—',Database],["Family",contract.engine_family||engine?.engine?.family||'—',Activity],["Operator status",contract.operator_status||engine?.engine?.status||'—',ShieldCheck],["Events",events.length,CheckCircle2]].map(([label,value,Icon])=><div key={label} className="rounded-2xl border border-border bg-card p-4"><Icon size={17} className="text-primary"/><p className="text-xs text-muted-foreground mt-3">{label}</p><p className="font-black mt-1 break-words">{String(value).replaceAll('_',' ')}</p></div>)}
      </section>
      <section className="rounded-2xl border border-primary/20 bg-primary/[.04] p-5"><h2 className="font-black">Authority boundary</h2><p className="text-sm text-muted-foreground mt-1">Adapter: <b className="text-foreground">{contract.source_adapter||'native event'}</b>. Football continues through Football Matchday; Games events continue through their Games operator; new specialist events use the universal runtime.</p></section>
      <section className="rounded-2xl border border-border bg-card overflow-hidden"><div className="p-5 border-b border-border"><h2 className="font-black text-lg">Unified event feed</h2><p className="text-xs text-muted-foreground mt-1">Normalized for operations and reporting; source records are not duplicated.</p></div>
        {events.length===0?<div className="p-8 text-sm text-muted-foreground">No events have been created for this context yet.</div>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-muted-foreground bg-secondary/50"><tr><th className="text-left p-3">Date</th><th className="text-left p-3">Event</th><th className="text-left p-3">Source</th><th className="text-left p-3">Score</th><th className="text-left p-3">Status</th><th className="p-3"/></tr></thead><tbody>{events.map(event=>{const target=eventTarget(event);return <tr key={`${event.source_type}-${event.source_id}`} className="border-t border-border"><td className="p-3 whitespace-nowrap">{event.event_date||'TBC'} {event.start_time||''}</td><td className="p-3"><b>{event.title}</b><p className="text-xs text-muted-foreground">{event.stage||event.category||''}</p></td><td className="p-3">{sourceLabel[event.source_type]||event.source_type}</td><td className="p-3 font-black">{event.home_score??'—'} – {event.away_score??'—'}</td><td className={`p-3 ${tone[event.verification_status]||''}`}>{event.status} · {event.verification_status}</td><td className="p-3">{target&&<button onClick={()=>navigate(target)} className="text-primary font-bold">Open</button>}</td></tr>})}</tbody></table></div>}
      </section>
    </main>
  </div>;
}
