import React from 'react';
import {useQuery} from '@tanstack/react-query';
import {Dialog,DialogContent,DialogTitle} from '@/components/ui/dialog';
import {supabase} from '@/lib/supabase';
import CompetitionAudienceReport from './CompetitionAudienceReport';
import StandaloneTournamentActivity from './StandaloneTournamentActivity';
export default function TournamentAnalyticsModal({tournamentId,tournamentName,onClose}){
 const scope=useQuery({queryKey:['tournament-audience-scope',tournamentId],enabled:!!tournamentId,retry:false,queryFn:async()=>{
  const{data,error}=await supabase.from('tournaments').select('id,competition_id').eq('id',tournamentId).maybeSingle();if(error)throw error;if(data?.competition_id)return data.competition_id;
  const fallback=await supabase.from('seasons').select('competition_id').eq('tournament_id',tournamentId).limit(1).maybeSingle();if(fallback.error)throw fallback.error;return fallback.data?.competition_id||null;
 }});
 return <Dialog open onOpenChange={open=>{if(!open)onClose()}}><DialogContent aria-describedby={undefined} className="block max-h-[92dvh] max-w-5xl overflow-y-auto overscroll-contain p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6"><header className="mb-5 pr-8"><p className="text-xs text-primary">Audience and activity</p><DialogTitle className="mt-1 break-words text-xl">{scope.data?'Competition audience and activity':tournamentName}</DialogTitle><p className="mt-2 text-xs text-muted-foreground">Opened from {tournamentName}. Overall includes the competition page, all editions and their match pages. Use Edition to inspect one tournament.</p></header>{scope.isPending?<p role="status">Finding competition...</p>:scope.isError?<p role="alert">Unable to load analytics scope. {scope.error?.message}</p>:scope.data?<CompetitionAudienceReport key={`${scope.data}-${tournamentId}`} competitionId={scope.data}/>:<StandaloneTournamentActivity tournamentId={tournamentId}/>}</DialogContent></Dialog>
}
