import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import { supabase } from '@/lib/supabase';
import SkorProfileImage from '@/components/ui/SkorProfileImage';
import { useAuth } from '@/lib/AuthContext';
import { usePageMeta } from '@/hooks/usePageMeta';
import { toast } from 'sonner';
import { ShieldCheck } from 'lucide-react';
import { publicOfficialProfile, roleLabel } from '@/lib/refereeService';

export default function RefereeProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: referee, refetch } = useQuery({ queryKey: ['referee', id], queryFn: () => skor.entities.RefereeProfile.get(id), enabled: Boolean(id) });
  usePageMeta(referee ? { title: `${referee.full_name} | Referee | SKOR Africa`, description: `${referee.full_name}: ${referee.badge_level || 'referee'} with ${referee.matches_officiated || 0} matches officiated on SKOR Africa.`, image: referee.photo_url || undefined } : {});
  const isAdmin = ['admin', 'super_admin'].includes(String(user?.role || '').toLowerCase());
  const isMe = referee?.user_id && user?.id && String(referee.user_id) === String(user.id);
  const toggleVerify = async () => { const { error } = await supabase.from('referee_profiles').update({ is_verified: !referee.is_verified }).eq('id', referee.id); if (error) toast.error(error.message); else { toast.success(referee.is_verified ? 'Verification removed' : 'Referee verified'); refetch(); } };
  const { data: assignments = [] } = useQuery({
    queryKey: ['referee-assign-public', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('public_referee_assignments').select('*').eq('referee_profile_id', id).order('match_date', { ascending: false }).limit(100);
      if (error) throw error;
      return data || [];
    },
    enabled: Boolean(id),
  });
  const { data: extra } = useQuery({ queryKey: ['referee-public-extra', id], queryFn: () => publicOfficialProfile(id), enabled: Boolean(id) });
  if (!referee) return <div className="p-10">Loading...</div>;
  const lic = extra?.licence;
  const metrics = [['Matches',referee.matches_officiated],['Centre',referee.centre_matches],['Finals',referee.finals_officiated],['Reports',referee.completed_reports],['Yellow Cards',referee.yellow_cards_issued],['Red Cards',referee.red_cards_issued],['Penalties',referee.penalties_awarded],['Organizer Avg',Number(referee.organizer_rating||0).toFixed(2)],['Commissioner',extra?.commissioner_matches],['Outside SKOR (confirmed)',extra?.external_matches_confirmed]];
  return <div className="mx-auto max-w-5xl px-4 py-10">
    <div className="flex flex-col gap-6 rounded-3xl border border-border bg-card p-6 md:flex-row"><SkorProfileImage src={referee.photo_url} alt={referee.full_name||'Referee'} className="h-32 w-32 rounded-3xl bg-white object-cover"/><div className="flex-1"><p className="text-xs font-bold tracking-widest text-primary">{referee.is_verified?'VERIFIED REFEREE':'REFEREE'}</p><h1 className="mt-1 font-heading text-5xl">{referee.full_name}</h1><p className="mt-2 text-muted-foreground">{referee.badge_level||'Grassroots'} · {referee.association||referee.location_state||'Football Official'}</p>{lic&&<p className={`mt-3 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-black ${lic.valid?'border-primary/50 bg-primary/10 text-primary':'border-amber-400/40 text-amber-300'}`}><ShieldCheck className="h-4 w-4"/>{lic.valid?'Licence verified':'Licence expired'}: {[lic.grade,lic.association].filter(Boolean).join(' · ')}{lic.expires_on?` · ${lic.valid?'valid to':'expired'} ${new Date(lic.expires_on).toLocaleDateString('en-GB',{month:'short',year:'numeric'})}`:''}</p>}{(extra?.official_roles||[]).length>1&&<p className="mt-2 text-xs text-muted-foreground">Roles: {extra.official_roles.map(roleLabel).join(' · ')}</p>}<p className="mt-4 max-w-2xl">{referee.bio||'Official referee profile on SKOR Africa.'}</p></div><div className="min-w-36 text-center"><p className="text-xs text-muted-foreground">SKOR RATING</p><p className="font-heading text-5xl text-primary">{Number(referee.skor_rating||0).toFixed(2)}</p><Link className="text-xs underline" to="/referees">View rankings</Link>{isMe&&<Link className="mt-2 block text-xs font-bold text-primary" to="/referee/onboarding">Edit my profile</Link>}{isAdmin&&<button type="button" onClick={toggleVerify} className="mt-2 block w-full rounded-lg border border-border px-2 py-1 text-xs font-bold">{referee.is_verified?'Remove verification':'Verify referee'}</button>}</div></div>
    <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">{metrics.map(([label,value])=><div key={label} className="rounded-2xl border border-border p-4"><p className="font-heading text-3xl">{value||0}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}</div>
    <div className="mt-8"><h2 className="font-heading text-3xl">OFFICIATING HISTORY</h2><div className="mt-3 space-y-2">{assignments.length?assignments.map(row=><div key={row.id} className="flex justify-between rounded-xl border border-border p-3"><span>{row.home_team_name&&row.away_team_name?`${row.home_team_name} vs ${row.away_team_name}`:row.role?.replaceAll('_',' ')}</span><span className="text-muted-foreground">{row.match_date||row.status}</span></div>):<p className="text-sm text-muted-foreground">No published assignments yet.</p>}</div></div>
    {(extra?.outside||[]).length>0&&<div className="mt-8"><h2 className="font-heading text-3xl">CONFIRMED MATCHES OUTSIDE SKOR</h2><div className="mt-3 space-y-2">{extra.outside.map((x,i)=><div key={i} className="flex flex-wrap justify-between gap-2 rounded-xl border border-border p-3"><span>{x.home_team} vs {x.away_team} <span className="text-xs text-muted-foreground">· {x.competition_name} · {roleLabel(x.role)}</span></span><span className="text-xs text-muted-foreground">{x.match_date} · confirmed by {x.confirmed_by==='organiser'?'organiser':x.confirmed_by==='association'?'association':'SKOR'}</span></div>)}</div></div>}
  </div>;
}
