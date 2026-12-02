import React,{useState} from 'react';
import {Download,Loader2} from 'lucide-react';
import {toast} from 'sonner';

// `players` (optional): the squad already shown on screen; the PDF then lists exactly those players.
export default function TeamPlayerListDownload({team,tournamentId,tournamentName,players}){
 const[busy,setBusy]=useState(false);
 const download=async()=>{setBusy(true);try{
  const [{exportTeamPlayerList},{saveBlob}]=await Promise.all([import('@/lib/squadDocumentService'),import('@/lib/fileDownload')]);
  const result=await exportTeamPlayerList({teamId:team?.id,teamName:team?.name,tournamentId:tournamentId||team?.tournament_id,tournamentName,players});
  saveBlob(result.pdf.output('blob'),result.filename);
  toast.success('Player list downloaded.');
 }catch(e){console.error('Player list download failed',e);toast.error(e?.message||'Could not download player list')}finally{setBusy(false)}};
 return <button type="button" onClick={download} disabled={busy||!team?.id} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-primary/30 px-3 py-2 text-xs font-bold text-primary disabled:opacity-50">{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<Download className="h-4 w-4"/>}{busy?'Preparing PDF…':'Download player list'}</button>;
}
