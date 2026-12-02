import React from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import GatigSportManage from '@/pages/GatigSportManage.jsx';
import GatigSpecialistSportManage from '@/pages/GatigSpecialistSportManage.jsx';
import GatigAthleticsManage from '@/pages/GatigAthleticsManage.jsx';
import GatigTaekwondoManage from '@/pages/GatigTaekwondoManage.jsx';

const GAME_SLUG='gatig-2026';

/**
 * V71.7 runtime dispatcher.
 * A known sport must never silently fall back to the football Match Center.
 * The backend sport_engine_runtime_contracts table decides the frontend family.
 */
export default function GatigSportRuntimeManage(){
  const {sportSlug}=useParams();
  const {data:game}=useQuery({queryKey:['gatig-runtime-game'],queryFn:async()=>{const {data,error}=await supabase.from('multi_sport_games').select('id').eq('slug',GAME_SLUG).single();if(error)throw error;return data;}});
  const {data:sport}=useQuery({queryKey:['gatig-runtime-sport',game?.id,sportSlug],enabled:!!game?.id,queryFn:async()=>{const {data,error}=await supabase.from('game_sports').select('id,slug,name,tournament_id,competition_id,engine_type,engine_binding_id').eq('game_id',game.id).eq('slug',sportSlug).single();if(error)throw error;return data;}});
  const {data:contract}=useQuery({queryKey:['sport-runtime-contract',sportSlug],enabled:!!sportSlug,queryFn:async()=>{const {data,error}=await supabase.from('sport_engine_runtime_contracts').select('*').eq('sport_slug',sportSlug).single();if(error)throw error;return data;}});

  if(!game||!sport||!contract)return <div className="min-h-screen bg-[#0A0F0D] text-white grid place-items-center"><div className="h-8 w-8 rounded-full border-2 border-white/10 border-t-[#F6B73C] animate-spin"/></div>;

  // Purpose-built GATIG specialist centres.
  if(contract.ui_key==='athletics_event_center') return <GatigAthleticsManage/>;
  if(sportSlug==='taekwondo') return <GatigTaekwondoManage/>;

  // Basketball already has a dedicated quarter/game-clock engine and scorekeeper.
  if(contract.ui_key==='basketball_match_center' && sport.tournament_id){
    return <Navigate to={`/basketball/manage?id=${encodeURIComponent(sport.tournament_id)}`} replace/>;
  }

  // Football keeps the canonical football tournament connection workflow.
  if(contract.ui_key==='football_match_center') return <GatigSportManage/>;

  // Set, racket, board and the remaining specialist engines share the central
  // engine shell, but controls/event taxonomy come from the runtime contract.
  return <GatigSpecialistSportManage/>;
}
