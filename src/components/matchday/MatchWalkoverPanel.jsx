import React, {useRef,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {isWalkover} from '@/lib/footballResults';
export default function MatchWalkoverPanel({match,onSaved}){
 const [open,setOpen]=useState(false),[absent,setAbsent]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const request=useRef(null),lock=useRef(false);
 const awarded=isWalkover(match);
 const scheduled=['scheduled','pending','upcoming'].includes(String(match.status||'').toLowerCase());
 if(match.waug_event_id||(!scheduled&&!awarded))return null;
 async function save(e){e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{
   request.current ||= crypto.randomUUID();
   const result=await supabase.rpc(awarded?'withdraw_match_walkover':'record_match_walkover',awarded?{p_match_id:match.id,p_reason:reason}:{p_match_id:match.id,p_absent_team_id:absent,p_reason:reason,p_request_id:request.current});
   if(result.error)throw result.error;
   await onSaved?.();setOpen(false);setReason('');request.current=null;
  }catch(e){setError(e.message||'Decision could not be saved. Your entries are retained.');}
  finally{setBusy(false);lock.current=false;}
 }
 return <section className="m-4 rounded-2xl border border-white/15 p-4 text-white">
  <p className="font-bold">{awarded?'Awarded walkover. Match not played.':'Team failed to attend?'}</p>
  <p className="mt-2 text-sm text-white/65">{awarded?'The score counts in standings. Player and performance statistics are excluded.':'An organizer can award 3-0 before kickoff, with a recorded reason.'}</p>
  <button type="button" className="mt-3 min-h-11 rounded-lg border border-[#BFFE00]/40 px-4 text-sm text-[#BFFE00]" disabled={busy} onClick={()=>setOpen(!open)}>{open?'Close':awarded?'Withdraw decision':'Record no-show decision'}</button>
  {open&&<form onSubmit={save} className="mt-4 space-y-4">
   {!awarded&&<label className="block text-sm">Absent team<select aria-label="Absent team" required value={absent} disabled={busy} onChange={e=>{setAbsent(e.target.value);request.current=null;}} className="mt-2 min-h-11 w-full rounded-lg border border-white/20 bg-[#101820] p-3"><option value="">Select absent team</option><option value={match.home_team_id}>{match.home_team_name}</option><option value={match.away_team_id}>{match.away_team_name}</option></select></label>}
   <label className="block text-sm">{awarded?'Withdrawal reason':'Decision and reason'}<textarea required minLength={8} maxLength={2000} disabled={busy} value={reason} onChange={e=>{setReason(e.target.value);request.current=null;}} className="mt-2 min-h-24 w-full rounded-lg border border-white/20 bg-[#101820] p-3"/></label>
   {!awarded&&absent&&<p className="text-sm">Award: {match.home_team_name} {absent===match.away_team_id?'3-0':'0-3'} {match.away_team_name}. No player goals or appearances.</p>}
   {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
   <button disabled={busy||reason.trim().length<8||(!awarded&&!absent)} className="min-h-11 rounded-lg bg-[#BFFE00] px-4 font-bold text-black disabled:opacity-40">{busy?'Saving decision…':awarded?'Withdraw award and restore fixture':'Confirm and publish walkover'}</button>
  </form>}
 </section>;
}
