import React,{useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {skor} from '@/api/skorClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
import {UserPlus,Trash2,ShieldCheck} from 'lucide-react';
import {useToast} from '@/components/ui/use-toast';

const ROLES=[
 ['season_admin','Competition admin'],['match_manager','Match manager'],['team_registrar','Team registrar'],
 ['media_manager','Media manager'],['statistician','Statistician'],['season_viewer','Viewer']
];
export default function SeasonModeratorsPanel({seasonId,isOwner}){
 const [email,setEmail]=useState(''); const [role,setRole]=useState('match_manager'); const [busy,setBusy]=useState(false);
 const qc=useQueryClient(); const {toast}=useToast();
 const {data:members=[]}=useQuery({queryKey:['season-moderators',seasonId],queryFn:async()=>{const {data,error}=await skor.supabase.rpc('get_season_moderators',{p_season_id:seasonId});if(error)throw error;return data||[]},enabled:!!seasonId&&!!isOwner});
 async function invite(){if(!email.trim())return;setBusy(true);try{const {error}=await skor.supabase.rpc('invite_season_moderator',{p_season_id:seasonId,p_email:email.trim(),p_role:role});if(error)throw error;setEmail('');await qc.invalidateQueries({queryKey:['season-moderators',seasonId]});toast({title:'Moderator added'});}catch(e){toast({title:'Could not add moderator',description:e.message,variant:'destructive'})}finally{setBusy(false)}}
 async function remove(id){if(!confirm('Remove this moderator from the season?'))return;const {error}=await skor.supabase.rpc('remove_season_moderator',{p_season_id:seasonId,p_membership_id:id});if(error){toast({title:'Could not remove moderator',description:error.message,variant:'destructive'});return}qc.invalidateQueries({queryKey:['season-moderators',seasonId]})}
 if(!isOwner)return <div className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">Only the competition owner can manage moderator access.</div>;
 return <div className="space-y-5"><div><h2 className="font-heading text-xl">Moderators & roles</h2><p className="text-sm text-muted-foreground mt-1">Give each person only the access they need for this season.</p></div>
 <div className="rounded-2xl border border-border bg-card p-4"><div className="grid gap-3 md:grid-cols-[1fr_220px_auto]"><Input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="SKOR account email"/><select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={role} onChange={e=>setRole(e.target.value)}>{ROLES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><Button onClick={invite} disabled={busy||!email.trim()} className="gap-2"><UserPlus className="w-4 h-4"/>{busy?'Adding…':'Add'}</Button></div></div>
 <div className="space-y-2">{members.length===0?<div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No moderators assigned to this season yet.</div>:members.map(m=><div key={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"><div className="min-w-0"><div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-primary"/><p className="font-semibold truncate">{m.email}</p></div><div className="mt-1 flex items-center gap-2"><Badge variant="outline">{ROLES.find(r=>r[0]===m.role)?.[1]||m.role}</Badge><span className="text-xs text-muted-foreground">{m.status}</span></div></div><Button size="icon" variant="ghost" onClick={()=>remove(m.id)}><Trash2 className="w-4 h-4"/></Button></div>)}</div></div>
}
