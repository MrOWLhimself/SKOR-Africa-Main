import React, { useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { isFinishedFootballMatch, isWalkover } from '@/lib/footballResults';

export function AwardedResultNotice({match}) {
 const d=match.awarded_decision;
 if(!d)return null;
 return <section className="mx-4 my-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100"><p className="font-bold">Awarded {match.home_score}–{match.away_score} following a ruling: {d.reason}</p><p className="mt-1">Original result: {match.home_team_name} {d.original_home_score}–{d.original_away_score} {match.away_team_name}. Match events and player statistics describe the game played.</p></section>;
}
export default function MatchAwardPanel({match,onSaved}) {
 const [open,setOpen]=useState(false),[winner,setWinner]=useState(''),[reason,setReason]=useState('Ineligible player'),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const request=useRef(null),lock=useRef(false);
 if(match.awarded_decision)return <section><AwardedResultNotice match={match}/><form className="m-4 space-y-3 rounded-xl border border-white/15 p-4 text-white" onSubmit={async e=>{
  e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{const {error:err}=await supabase.rpc('withdraw_played_match_award',{p_match_id:match.id,p_award_id:match.awarded_decision.id,p_reason:note});if(err)throw err;await onSaved?.();setNote('');request.current=null;}catch(e){setError(e.message||'Could not withdraw this decision');}finally{setBusy(false);lock.current=false;}
 }}><details><summary>Withdraw this decision</summary><p className="mt-3 text-sm">Restore the original result. Standings and linked knockout places will be recalculated. The decision remains in the audit history.</p><label className="mt-3 block">Withdrawal reason<textarea aria-label="Withdrawal reason" required minLength={8} maxLength={2000} disabled={busy} value={note} onChange={e=>setNote(e.target.value)} className="mt-2 block w-full rounded-lg bg-[#101820] p-3"/></label><button disabled={busy||note.trim().length<8} className="mt-3 min-h-11 rounded-xl bg-primary px-4 font-bold text-primary-foreground disabled:opacity-40">{busy?'Restoring...':'Confirm withdrawal and restore result'}</button></details>{error&&<p role="alert" className="text-red-300">{error}</p>}</form></section>;
 if(!isFinishedFootballMatch(match)||isWalkover(match)||match.waug_event_id|| (match.sport && match.sport.toLowerCase()!=='football'))return null;
 const home=winner===match.home_team_id;
 const keep=winner && (home?Number(match.home_score)-Number(match.away_score):Number(match.away_score)-Number(match.home_score))>=3;
 const h=keep?match.home_score:home?3:0, a=keep?match.away_score:home?0:3;
 async function save(e){
  e.preventDefault();if(lock.current||!winner)return;lock.current=true;setBusy(true);setError('');
  try{
   request.current ||= crypto.randomUUID();
   const {error:err}=await supabase.rpc('award_played_match',{p_match_id:match.id,p_winner_team_id:winner,p_reason:reason,p_note:note,p_request_id:request.current,p_expected_home:Number(match.home_score),p_expected_away:Number(match.away_score)});
   if(err)throw err;
   await onSaved?.();setOpen(false);
  }catch(e){setError(e.message||'Could not save the decision. Try again.');}
  finally{lock.current=false;setBusy(false);}
 }
 const change=(setter)=>(e)=>{setter(e.target.value);request.current=null;};
 return <section className="m-4 rounded-2xl border border-white/15 p-4 text-white">
  <button type="button" onClick={()=>setOpen(!open)} disabled={busy} className="min-h-11 rounded-xl border border-primary/40 px-4 font-bold">{open?'Close':'Award match'}</button>
  {open&&<form onSubmit={save} className="mt-4 space-y-4">
   <label className="block">Team receiving the win<select required aria-label="Team receiving the win" disabled={busy} value={winner} onChange={change(setWinner)} className="mt-2 block min-h-11 w-full rounded-lg bg-[#101820] p-3"><option value="">Select team</option><option value={match.home_team_id}>{match.home_team_name}</option><option value={match.away_team_id}>{match.away_team_name}</option></select></label>
   <label className="block">Reason<select aria-label="Reason" disabled={busy} value={reason} onChange={change(setReason)} className="mt-2 block min-h-11 w-full rounded-lg bg-[#101820] p-3">{['Ineligible player','Suspended player','False player identity','Disciplinary ruling'].map(r=><option key={r}>{r}</option>)}</select></label>
   <details><summary>More details (optional)</summary><textarea aria-label="Decision notes" maxLength={2000} disabled={busy} value={note} onChange={change(setNote)} className="mt-2 block w-full rounded-lg bg-[#101820] p-3" placeholder="Committee decision or reference. Notes are kept in the private decision record."/></details>
   {winner&&<p role="status">Official result: {match.home_team_name} {h}–{a} {match.away_team_name}.{keep?' The existing winning margin is retained.':''} Standings and linked knockout places will update. The original result and match events stay in the history.</p>}
   {error&&<p role="alert" className="text-red-300">{error}</p>}
   <button disabled={!winner||busy} className="min-h-11 rounded-xl bg-primary px-4 font-bold text-primary-foreground disabled:opacity-40">{busy?'Saving...':'Confirm and publish award'}</button>
  </form>}
 </section>;
}
