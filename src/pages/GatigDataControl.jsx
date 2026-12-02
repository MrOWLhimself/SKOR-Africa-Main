import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, BadgeCheck, Database, RefreshCw, ShieldAlert, Trophy, ExternalLink, Activity } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';

const GAME_SLUG='gatig-2026';
const doneStatus=(x)=>String(x||'').toLowerCase();

export default function GatigDataControl(){
  const nav=useNavigate();
  const qc=useQueryClient();
  const [filter,setFilter]=useState('all');
  const {data:audit,isLoading,error,refetch,isFetching}=useQuery({
    queryKey:['gatig-data-control',GAME_SLUG],
    queryFn:async()=>{const {data,error}=await supabase.rpc('gatig_data_control_status_v1',{p_game_slug:GAME_SLUG});if(error)throw error;return data;},
    refetchInterval:30000
  });
  const reconcile=useMutation({
    mutationFn:async()=>{const {data,error}=await supabase.rpc('gatig_reconcile_derived_data_v1',{p_game_slug:GAME_SLUG});if(error)throw error;return data;},
    onSuccess:async(data)=>{toast.success(`Reconciled ${data?.synced_matches||0} matches and refreshed football leaders.`);await Promise.all([qc.invalidateQueries({queryKey:['gatig-data-control']}),qc.invalidateQueries({queryKey:['gatig-command-events']}),qc.invalidateQueries({queryKey:['gatig-results-events']}),qc.invalidateQueries({queryKey:['gatig-awards-public']})]);},
    onError:e=>toast.error(e.message||'Could not reconcile GATIG data.')
  });
  const tracks=Array.isArray(audit?.tracks)?audit.tracks:[];
  const rows=useMemo(()=>tracks.filter(r=>{
    if(filter==='all')return true;
    if(filter==='issues')return (r.issues||[]).length>0;
    if(filter==='unpublished')return Number(r.unpublished_completed||0)>0;
    if(filter==='leaders')return r.leader_status==='data_incomplete'||r.leader_status==='partial';
    return r.sport_slug===filter;
  }),[tracks,filter]);
  const sportFilters=[...new Map(tracks.map(x=>[x.sport_slug,x.sport_name])).entries()];

  if(isLoading)return <div className="min-h-screen bg-[#080d0a] text-white flex items-center justify-center"><RefreshCw className="animate-spin"/></div>;
  if(error)return <div className="min-h-screen bg-[#080d0a] text-white flex items-center justify-center px-5"><div className="max-w-lg text-center"><ShieldAlert size={36} className="mx-auto text-red-400"/><h1 className="text-2xl font-black mt-4">Data Control unavailable</h1><p className="text-white/45 mt-2">{error.message}</p><button onClick={()=>nav('/gatig-command')} className="mt-5 rounded-xl border border-white/10 px-4 py-3 font-black">Back to Command Centre</button></div></div>;

  const s=audit?.summary||{};
  return <div className="min-h-screen bg-[#080d0a] text-white">
    <header className="border-b border-white/10 bg-[#0D1611]"><div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <button onClick={()=>nav('/gatig-command')} className="inline-flex items-center gap-2 text-sm text-white/45"><ArrowLeft size={15}/> GATIG Command</button>
      <div className="mt-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4"><div><p className="text-[#F6B73C] text-[11px] tracking-[.2em] font-black">GATIG DATA CONTROL</p><h1 className="text-3xl sm:text-4xl font-black mt-1">Competition Data Integrity</h1><p className="max-w-3xl text-sm text-white/45 mt-2">One audit across male and female competitions. Verified results, publication state, leader readiness, finals, POTM identity and Games sync are checked from canonical records.</p></div><div className="flex gap-2"><button onClick={()=>refetch()} disabled={isFetching} className="rounded-xl border border-white/10 px-4 py-3 font-black inline-flex items-center gap-2"><RefreshCw size={15} className={isFetching?'animate-spin':''}/> Refresh audit</button><button onClick={()=>reconcile.mutate()} disabled={reconcile.isPending} className="rounded-xl bg-[#BFFE00] text-[#06110b] px-4 py-3 font-black inline-flex items-center gap-2"><Database size={15}/>{reconcile.isPending?'Reconciling…':'Reconcile derived data'}</button></div></div>
    </div></header>

    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Metric icon={Trophy} label="Sports" value={s.sports||0}/><Metric icon={Activity} label="Male/Female tracks" value={s.competition_tracks||0}/><Metric icon={ShieldAlert} label="Critical issues" value={s.critical_issues||0} danger={Number(s.critical_issues)>0}/><Metric icon={AlertTriangle} label="Warnings" value={s.warnings||0} warn={Number(s.warnings)>0}/><Metric icon={BadgeCheck} label="Completed unpublished" value={s.completed_unpublished||0} warn={Number(s.completed_unpublished)>0}/>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[.025] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div><p className="font-black">Publication is an official action</p><p className="text-xs text-white/40 mt-1">Reconcile fixes mirrors and derived leader totals only. It never publishes an unofficial result, invents a final or awards a medal.</p></div>
        <button onClick={()=>nav('/gatig-command/results')} className="shrink-0 rounded-xl bg-white text-black px-4 py-3 text-sm font-black inline-flex gap-2 items-center">Open Results & Medal Control <ExternalLink size={14}/></button>
      </section>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {[['all','All'],['issues','Needs attention'],['unpublished','Unpublished'],['leaders','Leader gaps'],...sportFilters].map(([id,label])=><button key={id} onClick={()=>setFilter(id)} className={`shrink-0 rounded-full px-4 py-2 text-xs font-black border ${filter===id?'bg-[#F6B73C] border-[#F6B73C] text-black':'border-white/10 text-white/55'}`}>{label}</button>)}
      </div>

      <section className="space-y-3">{rows.map(r=><TrackCard key={`${r.tournament_id}-${r.gender}`} row={r} nav={nav}/>)}{rows.length===0&&<div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-8 text-center"><BadgeCheck className="mx-auto text-emerald-300"/><p className="font-black mt-3">No records match this filter.</p></div>}</section>

      <p className="text-[11px] text-white/25">Audit generated {audit?.generated_at?new Date(audit.generated_at).toLocaleString():'now'}.</p>
    </main>
  </div>;
}

function TrackCard({row:r,nav}){
  const issues=(r.issues||[]).filter(Boolean);
  const ready=r.leader_status==='ready';
  return <article className="rounded-2xl border border-white/10 bg-white/[.025] overflow-hidden">
    <div className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4"><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-black">{r.sport_name} · {cap(r.gender)}</h2><Pill text={r.tournament_status||'Unknown'}/><Pill text={ready?'Leaders ready':r.leader_status?.replaceAll('_',' ')||'Unknown'} ok={ready} danger={r.leader_status==='data_incomplete'}/></div><p className="text-xs text-white/35 mt-1">{r.tournament_name}</p>{r.top_scorer_name&&<p className="text-sm mt-3"><span className="text-white/40">Top scorer:</span> <b>{r.top_scorer_name}</b> {r.top_scorer_goals!=null&&<span className="text-[#BFFE00] font-black">· {r.top_scorer_goals}</span>}</p>}</div><div className="grid grid-cols-3 sm:grid-cols-6 gap-2 min-w-fit"><Mini label="Matches" value={r.total_matches}/><Mini label="Complete" value={r.completed_matches}/><Mini label="Published" value={r.published_completed}/><Mini label="Unpublished" value={r.unpublished_completed} danger={r.unpublished_completed>0}/><Mini label="Finals" value={`${r.completed_finals}/${r.final_fixtures}`}/><Mini label="Stat rows" value={r.native_player_stat_rows}/></div></div>
    {issues.length>0&&<div className="border-t border-white/8 p-4 space-y-2">{issues.map((i,idx)=><div key={`${i.code}-${idx}`} className={`rounded-xl border p-3 flex gap-3 ${i.severity==='critical'?'border-red-500/20 bg-red-500/5':'border-amber-400/20 bg-amber-400/5'}`}><AlertTriangle size={16} className={i.severity==='critical'?'text-red-400':'text-amber-300'}/><div><p className="text-xs uppercase tracking-wider font-black text-white/50">{i.code?.replaceAll('_',' ')}</p><p className="text-sm mt-1">{i.message}</p></div></div>)}</div>}
    <div className="border-t border-white/8 px-4 py-3 flex flex-wrap gap-2 justify-end"><button onClick={()=>nav(`/gatig-command/sport/${r.sport_slug}`)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-black">Open sport control</button>{Number(r.unpublished_completed)>0&&<button onClick={()=>nav('/gatig-command/results')} className="rounded-lg bg-[#F6B73C] text-black px-3 py-2 text-xs font-black">Review unpublished results</button>}</div>
  </article>;
}
function Metric({icon:Icon,label,value,danger,warn}){return <div className={`rounded-2xl border p-4 ${danger?'border-red-500/20 bg-red-500/5':warn?'border-amber-400/20 bg-amber-400/5':'border-white/10 bg-white/[.025]'}`}><Icon size={17} className={danger?'text-red-400':warn?'text-amber-300':'text-[#F6B73C]'}/><p className="text-3xl font-black mt-4">{value}</p><p className="text-[10px] uppercase tracking-widest text-white/35 mt-1">{label}</p></div>}
function Mini({label,value,danger}){return <div className={`rounded-xl border px-3 py-2 text-center ${danger?'border-amber-400/20 bg-amber-400/5':'border-white/8 bg-black/10'}`}><p className="font-black">{value??0}</p><p className="text-[9px] uppercase tracking-wider text-white/30 mt-1">{label}</p></div>}
function Pill({text,ok,danger}){return <span className={`rounded-full px-2.5 py-1 text-[9px] uppercase font-black ${ok?'bg-emerald-500/10 text-emerald-300':danger?'bg-red-500/10 text-red-300':'bg-white/5 text-white/45'}`}>{text}</span>}
function cap(x){const s=doneStatus(x);return s?`${s[0].toUpperCase()}${s.slice(1)}`:'Open';}
