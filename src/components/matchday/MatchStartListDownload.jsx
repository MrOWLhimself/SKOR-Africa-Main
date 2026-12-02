import React,{useState} from 'react';
import {Download,Loader2} from 'lucide-react';
import {toast} from 'sonner';

export default function MatchStartListDownload({matchId}){
 const[busy,setBusy]=useState(false);
 const download=async()=>{setBusy(true);try{
  const {exportMatchStartList,savePdf}=await import('@/lib/documentService');
  const result=await exportMatchStartList(matchId);savePdf(result.pdf,result.filename);
 }catch(e){toast.error(e.message||'Could not download match lineup')}finally{setBusy(false)}};
 return <button type="button" onClick={download} disabled={busy} className="mb-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#BFFE00]/30 px-4 py-2 text-xs font-bold text-[#BFFE00] disabled:opacity-50">{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<Download className="h-4 w-4"/>}{busy?'Preparing PDF…':'Download match lineup'}</button>;
}
