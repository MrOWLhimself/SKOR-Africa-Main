import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Filter, Search, Trophy } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { usePageMeta } from '@/hooks/usePageMeta';

const GAME_SLUG='gatig-2026';
const completedStates=['completed','ended','finished','full_time','full-time','closed'];

export default function GatigResultsCentre(){
  const nav=useNavigate();
  const[sport,setSport]=useState('all'),[school,setSchool]=useState('all'),[gender,setGender]=useState('all'),[stage,setStage]=useState('all'),[date,setDate]=useState(''),[q,setQ]=useState('');
  usePageMeta({title:'GATIG 2026 Results Centre | SKOR Africa',description:'Search verified GATIG 2026 results by sport, institution, gender and stage.',url:'https://skor.africa/gatig/results'});
  const{data:game}=useQuery({queryKey:['gatig-results-game'],queryFn:async()=>{const{data,error}=await supabase.from('multi_sport_games').select('id,name').eq('slug',GAME_SLUG).single();if(error)throw error;return data;}});
  const gameId=game?.id;
  const{data:institutions=[]}=useQuery({queryKey:['gatig-results-schools',gameId],enabled:!!gameId,queryFn:async()=>{const{data,error}=await supabase.from('game_institutions').select('id,name,short_name').eq('game_id',gameId).neq('status','rejected').order('name');if(error)throw error;return data||[];}});
  const{data:sports=[]}=useQuery({queryKey:['gatig-results-sports',gameId],enabled:!!gameId,queryFn:async()=>{const{data,error}=await supabase.from('game_sports').select('id,name,slug').eq('game_id',gameId).order('display_order');if(error)throw error;return data||[];}});
  const{data:events=[],isLoading}=useQuery({queryKey:['gatig-results-events',gameId],enabled:!!gameId,queryFn:async()=>{const{data,error}=await supabase.from('game_events').select('id,sport_id,event_date,start_time,title,stage,category,gender,status,home_institution_id,away_institution_id,winner_institution_id,home_name,away_name,home_score,away_score,result_text,is_medal_event,verification_status,source_tournament_id,source_match_id,game_sports(name,slug)').eq('game_id',gameId).order('event_date',{ascending:false}).order('start_time',{ascending:false});if(error)throw error;return data||[];},refetchInterval:30000});
  const stages=useMemo(()=>[...new Set(events.map(x=>x.stage).filter(Boolean))].sort(),[events]);
  const rows=useMemo(()=>events.filter(x=>{
    if(!completedStates.includes(String(x.status||'').toLowerCase())&&String(x.verification_status||'').toLowerCase()!=='verified')return false;
    if(sport!=='all'&&x.game_sports?.slug!==sport)return false;
    if(school!=='all'&&x.home_institution_id!==school&&x.away_institution_id!==school&&x.winner_institution_id!==school)return false;
    if(date&&x.event_date!==date)return false;
    if(gender!=='all'&&String(x.gender||'').toLowerCase()!==gender)return false;
    if(stage!=='all'&&x.stage!==stage)return false;
    const hay=`${x.title||''} ${x.home_name||''} ${x.away_name||''} ${x.category||''} ${x.game_sports?.name||''}`.toLowerCase();
    return !q||hay.includes(q.toLowerCase());
  }),[events,sport,school,gender,stage,date,q]);
  return <div className="min-h-screen bg-[#07110D] text-white">
    <header className="border-b border-white/10 bg-[#0B2018]"><div className="mx-auto max-w-7xl px-4 sm:px-6 py-8"><button onClick={()=>nav('/gatig')} className="inline-flex items-center gap-2 text-sm text-white/45 hover:text-white"><ArrowLeft size={15}/> GATIG 2026</button><p className="mt-7 text-[11px] font-black tracking-[.18em] text-[#F6B73C]">OFFICIAL GAMES DATABASE</p><h1 className="mt-2 text-4xl sm:text-6xl font-black">Results Centre</h1><p className="mt-3 max-w-2xl text-white/50">One searchable record of verified results across every GATIG sport.</p></div></header>
    <main className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6 rounded-3xl border border-white/10 bg-white/[.03] p-4">
        <label className="md:col-span-1 relative"><Search size={16} className="absolute left-3 top-3.5 text-white/30"/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search team, athlete or event" className="w-full rounded-xl border border-white/10 bg-black/20 py-3 pl-10 pr-3 text-sm outline-none focus:border-[#F6B73C]/40"/></label>
        <Select value={sport} onChange={setSport}><option value="all">All sports</option>{sports.map(s=><option key={s.id} value={s.slug}>{s.name}</option>)}</Select>
        <Select value={school} onChange={setSchool}><option value="all">All institutions</option>{institutions.map(i=><option key={i.id} value={i.id}>{i.short_name||i.name}</option>)}</Select>
        <Select value={gender} onChange={setGender}><option value="all">All genders</option><option value="male">Male</option><option value="female">Female</option><option value="mixed">Mixed</option></Select>
        <Select value={stage} onChange={setStage}><option value="all">All stages</option>{stages.map(s=><option key={s} value={s}>{String(s).replaceAll('_',' ')}</option>)}</Select>
        <input type="date" value={date} onChange={e=>setDate(e.target.value)} className="rounded-xl border border-white/10 bg-[#0c1712] px-3 py-3 text-sm outline-none focus:border-[#F6B73C]/40"/>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3"><p className="text-sm text-white/45">{rows.length} official result{rows.length===1?'':'s'}</p><div className="inline-flex items-center gap-2 text-xs text-white/35"><Filter size={14}/> Database driven</div></div>
      {isLoading?<div className="py-20 text-center text-white/35">Loading results…</div>:rows.length?<div className="mt-4 grid gap-3">{rows.map(r=><ResultCard key={r.id} row={r}/>)}</div>:<div className="mt-6 rounded-3xl border border-white/10 bg-white/[.025] p-10 text-center"><Trophy className="mx-auto text-white/20"/><h2 className="mt-4 text-xl font-black">No matching results</h2><p className="mt-2 text-sm text-white/35">Try a different sport, stage or search term.</p></div>}
    </main>
  </div>;
}
function Select({value,onChange,children}){return <select value={value} onChange={e=>onChange(e.target.value)} className="rounded-xl border border-white/10 bg-[#0c1712] px-3 py-3 text-sm outline-none focus:border-[#F6B73C]/40">{children}</select>}
function ResultCard({row}){const hasScore=row.home_name&&row.away_name;return <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:p-5 grid gap-4 md:grid-cols-[160px_1fr_auto] md:items-center"><div><p className="text-[10px] uppercase tracking-[.15em] font-black text-[#F6B73C]">{row.game_sports?.name||'GATIG'}{row.is_medal_event?' • MEDAL EVENT':''}</p><p className="mt-2 text-sm font-bold">{row.event_date||'Date TBC'}</p><p className="text-xs text-white/35">{row.stage?String(row.stage).replaceAll('_',' '):row.category||'Official result'}</p></div><div>{hasScore?<><p className="text-lg font-black">{row.home_name} <span className="text-[#F6B73C]">{row.home_score??'-'}</span> <span className="text-white/25">–</span> <span className="text-[#F6B73C]">{row.away_score??'-'}</span> {row.away_name}</p><p className="mt-1 text-xs text-white/35">{row.result_text||row.title||'Verified result'}</p></>:<><p className="text-lg font-black">{row.title||row.category||'GATIG Event'}</p><p className="mt-1 text-sm text-[#F6B73C] font-bold">{row.result_text||'Result verified'}</p></>}</div><div className="flex md:flex-col gap-2 md:items-end"><span className="rounded-full bg-emerald-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-300">Official</span>{row.game_sports?.slug&&<Link to={`/gatig/sport/${row.game_sports.slug}`} className="text-xs font-black text-[#BFFE00] hover:underline">Open sport</Link>}</div></div>}
