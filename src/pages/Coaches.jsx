import React,{useMemo,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link,useSearchParams} from 'react-router-dom';
import {skor} from '@/api/skorClient';
import {useAuth} from '@/lib/AuthContext';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {ShieldCheck,Search,UserPlus,Users} from 'lucide-react';
import {toast} from 'sonner';

export default function Coaches(){
 const {user}=useAuth(); const [sp]=useSearchParams(); const tournamentId=sp.get('tournament');
 const [search,setSearch]=useState(''); const [role,setRole]=useState('Head Coach');
 const {data:coaches=[],refetch}=useQuery({queryKey:['coach-profiles'],queryFn:()=>skor.entities.CoachProfile.list('-created_date',300)});
 const {data:assignments=[],refetch:refetchAssignments}=useQuery({queryKey:['technical-staff',tournamentId],queryFn:()=>tournamentId?skor.entities.TechnicalStaffAssignment.filter({tournament_id:tournamentId},'-created_date',300):[],enabled:!!tournamentId});
 const mine=coaches.find(c=>c.user_id===user?.id);
 const visible=useMemo(()=>coaches.filter(c=>(c.display_name||'').toLowerCase().includes(search.toLowerCase())),[coaches,search]);
 async function assign(c){ if(!tournamentId)return; if(assignments.some(a=>a.coach_profile_id===c.id&&a.role===role&&a.status==='active')) return toast.message('Already assigned'); await skor.entities.TechnicalStaffAssignment.create({coach_profile_id:c.id,tournament_id:tournamentId,role,created_by:user?.id}); refetchAssignments(); toast.success(`${c.display_name} assigned as ${role}`); }
 return <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
  <div><p className="text-xs uppercase tracking-[.3em] text-primary font-bold">Football Staff</p><h1 className="font-heading text-4xl">COACHES & TECHNICAL STAFF</h1><p className="text-muted-foreground">Permanent coaching identities, assignments and career history.</p></div>
  <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 flex flex-wrap items-center gap-3"><UserPlus className="w-5 h-5 text-primary"/><p className="flex-1 min-w-[200px] text-sm">{mine?'Your coach page: your teams, fixtures, lineups and scout reports.':'Are you a coach? Set up your coach account, join your team and get scout reports for every match.'}</p><Button asChild><Link to="/coach">{mine?'Open my coach page':'Set up coach account'}</Link></Button></div>
  {tournamentId&&<div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 flex flex-wrap items-center gap-3"><Users className="w-5 h-5 text-primary"/><b>Assignment mode</b><select className="bg-background border border-border rounded-lg px-3 py-2" value={role} onChange={e=>setRole(e.target.value)}><option>Head Coach</option><option>Assistant Coach</option><option>Team Manager</option><option>Medical</option><option>Media Officer</option></select><span className="text-sm text-muted-foreground">Choose a coach below to assign.</span></div>}
  <div className="relative"><Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground"/><Input className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search coaches"/></div>
  <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">{visible.map(c=><div key={c.id} className="rounded-2xl border border-border bg-card p-5"><div className="flex gap-3 items-center"><div className="w-14 h-14 rounded-xl overflow-hidden bg-secondary"><img className="w-full h-full object-cover" src={c.photo_url||'/icon-192.png'} onError={e=>{e.currentTarget.src='/icon-192.png'}}/></div><div><div className="flex items-center gap-2"><h3 className="font-heading text-xl">{c.display_name}</h3>{c.verified&&<ShieldCheck className="w-4 h-4 text-primary"/>}</div><p className="text-xs text-muted-foreground">{c.license_level||'Coach'} · {c.years_experience||0} yrs</p></div></div><div className="mt-4 flex gap-2"><Link className="flex-1" to={`/coach/${c.id}`}><Button variant="outline" className="w-full">View Profile</Button></Link>{tournamentId&&<Button onClick={()=>assign(c)}>Assign</Button>}</div></div>)}</div>
 </div>
}
