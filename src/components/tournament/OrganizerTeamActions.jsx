import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { manageOrganizerTeam } from '@/lib/organizerTeamManagement';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
const fields = [['name','Team name'],['short_code','Short code'],['logo_url','Logo URL'],['coach_name','Coach'],['captain_name','Contact name'],['captain_whatsapp','Contact WhatsApp'],['home_town','Home town'],['team_colours','Team colours']];
export default function OrganizerTeamActions({ team, tournamentId }) {
 const qc = useQueryClient();
 const [mode,setMode]=useState(null), [form,setForm]=useState({}), [busy,setBusy]=useState(false), [error,setError]=useState('');
 const open = mode => { setForm(Object.fromEntries(fields.map(([key])=>[key,team[key] || ''])));setError('');setMode(mode); };
 async function submit(event) {
  event.preventDefault();setBusy(true);setError('');
  try {
   await manageOrganizerTeam(tournamentId,team.id,mode,mode==='update'?form:{});
   await qc.invalidateQueries();
   toast.success(mode==='delete'?'Team removed from this competition':'Team details updated');setMode(null);
  } catch(e) {setError(e.message || 'Unable to save team changes');} finally {setBusy(false);}
 }
 return <>
  <button type="button" onClick={()=>open('update')} className="px-3 py-2 rounded border border-border text-sm">Edit team</button>
  <button type="button" onClick={()=>open('delete')} className="px-3 py-2 rounded border border-red-500/40 text-red-400 text-sm">Delete team</button>
  <Dialog open={!!mode} onOpenChange={value=>{if(!value&&!busy)setMode(null);}}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{mode==='delete'?'Delete team':'Edit team details'}</DialogTitle></DialogHeader>
   <form onSubmit={submit} className="space-y-4">
    {mode==='delete'?<p>Remove {team.name} from this competition? Its permanent club remains. Teams with registered players, payments or match records cannot be deleted here.</p>:fields.map(([key,label])=><label key={key} className="block text-sm">{label}<input className="mt-1 w-full rounded border border-border bg-secondary p-3" required={key==='name'} type={key==='logo_url'?'url':'text'} maxLength={key==='short_code'?12:500} value={form[key] || ''} onChange={event=>setForm({...form,[key]:event.target.value})}/></label>)}
    {error&&<p role="alert" className="text-red-400">{error}</p>}
    <div className="flex gap-3"><button type="button" disabled={busy} onClick={()=>setMode(null)} className="rounded border p-3">Cancel</button><button disabled={busy} className="rounded bg-primary text-black p-3">{busy?'Saving...':mode==='delete'?'Delete team':'Save details'}</button></div>
   </form>
  </DialogContent></Dialog>
 </>;
}
