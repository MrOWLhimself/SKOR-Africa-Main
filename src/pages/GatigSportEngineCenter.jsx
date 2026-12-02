import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Link2, Layers3, CheckCircle2, AlertTriangle, Trophy, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

const GAME_SLUG='gatig-2026';

export default function GatigSportEngineCenter(){
  const nav=useNavigate(); const {user}=useAuth();
  const {data:game}=useQuery({queryKey:['gatig-engine-game'],queryFn:async()=>{const {data,error}=await supabase.from('multi_sport_games').select('*').eq('slug',GAME_SLUG).single();if(error)throw error;return data;}});
  const gameId=game?.id;
  const {data:canManage=false}=useQuery({queryKey:['gatig-engine-access',gameId,user?.id],enabled:!!gameId&&!!user,queryFn:async()=>{const {data}=await supabase.rpc('can_manage_game_access',{p_game_id:gameId});return !!data;}});
  const {data:sports=[]}=useQuery({queryKey:['gatig-engine-sports',gameId],enabled:!!gameId,queryFn:async()=>{const {data,error}=await supabase.from('game_sports').select('*').eq('game_id',gameId).order('display_order');if(error)throw error;return data||[];}});
  const {data:entries=[]}=useQuery({queryKey:['gatig-engine-entries',gameId],enabled:!!gameId,queryFn:async()=>{const {data,error}=await supabase.from('game_institution_sport_entries').select('sport_id,status').eq('game_id',gameId);if(error)throw error;return data||[];}});
  const countFor=(id)=>entries.filter(e=>e.sport_id===id&&['approved','registered','confirmed'].includes(String(e.status).toLowerCase())).length;
  if(!game)return <Loading/>;
  if(!canManage)return <Denied nav={nav}/>;
  return <div className="min-h-screen bg-[#0A0F0D] text-white">
    <header className="border-b border-white/10 bg-[#0E1813]"><div className="max-w-7xl mx-auto px-4 sm:px-6 py-6"><button onClick={()=>nav('/gatig-command')} className="text-sm text-white/45 inline-flex items-center gap-2"><ArrowLeft size={15}/> Command Centre</button><p className="text-[#F6B73C] text-[11px] font-black tracking-[.18em] mt-5">GATIG • CENTRAL SPORT ENGINE</p><h1 className="text-3xl sm:text-4xl font-black mt-1">Sport Competition Control</h1><p className="text-white/40 text-sm mt-1">Every GATIG sport is a binding to the canonical SKOR Sport Engine Registry. GATIG owns the Games configuration, not the underlying sport engine.</p></div></header>
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-5">
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{sports.map(s=>{
        const linked=['football','basketball'].includes(s.slug);
        const specialist=['athletics','volleyball','table-tennis','badminton','tennis','chess','ayo','taekwondo'].includes(s.slug);
        const bound=!!s.engine_binding_id&&!!s.platform_sport_id&&!!s.sport_engine_id;
        const ready=linked?!!s.tournament_id:(specialist?bound:!!s.is_engine_ready);
        return <button key={s.id} onClick={()=>nav(`/gatig-command/sport/${s.slug}`)} className="text-left rounded-2xl border border-white/10 bg-white/[.025] hover:bg-white/[.05] transition p-5">
          <div className="flex justify-between items-start gap-4"><div className="h-11 w-11 rounded-xl bg-[#F6B73C]/10 flex items-center justify-center"><Trophy size={20} className="text-[#F6B73C]"/></div><span className={`text-[10px] uppercase font-black px-2.5 py-1 rounded-full ${ready?'bg-emerald-500/10 text-emerald-300':'bg-[#F6B73C]/10 text-[#F6B73C]'}`}>{ready?'Ready':bound?'Bound':'Setup'}</span></div>
          <h2 className="text-xl font-black mt-5">{s.name}</h2>
          <div className="mt-3 space-y-2 text-xs text-white/40"><p className="flex gap-2 items-center"><Layers3 size={13}/> {String(s.competition_format||s.engine_type).replaceAll('_',' ')}</p><p className="flex gap-2 items-center"><Link2 size={13}/> {linked?(s.tournament_id?'Connected to SKOR tournament':'Existing SKOR engine'):(specialist?`Canonical SKOR engine ${s.engine_version||'v10'}`:`${String(s.scoring_mode||'points').replaceAll('_',' ')} scoring`)}</p><p className="flex gap-2 items-center"><Users size={13}/> {countFor(s.id)} institution entr{countFor(s.id)===1?'y':'ies'}</p></div>
          <div className="mt-5 pt-4 border-t border-white/8 flex justify-between items-center"><span className="text-xs text-white/35">Open technical setup</span><ArrowRight size={16}/></div>
        </button>
      })}</div>
      <div className="rounded-2xl border border-[#F6B73C]/15 bg-[#F6B73C]/[.05] p-5 flex gap-4"><CheckCircle2 className="text-[#F6B73C] shrink-0"/><div><p className="font-black">One central engine registry, many competition contexts</p><p className="text-sm text-white/45 mt-1 leading-relaxed">GATIG no longer owns specialist sport logic. Every Games sport points to a canonical platform sport, engine and rule profile. The same engine can now be bound to a normal SKOR Competition/Tournament or to another future multi-sport Games without duplicating rules.</p></div></div>
    </main>
  </div>
}
function Loading(){return <div className="min-h-screen bg-[#0A0F0D] flex items-center justify-center"><div className="h-8 w-8 border-2 border-white/10 border-t-[#F6B73C] rounded-full animate-spin"/></div>}
function Denied({nav}){return <div className="min-h-screen bg-[#0A0F0D] text-white flex items-center justify-center px-5"><div className="text-center max-w-md"><AlertTriangle className="mx-auto text-[#F6B73C]"/><h1 className="text-2xl font-black mt-4">GATIG access required</h1><button onClick={()=>nav('/gatig')} className="mt-5 px-5 py-3 bg-[#F6B73C] text-black font-black rounded-xl">Public Games Hub</button></div></div>}
