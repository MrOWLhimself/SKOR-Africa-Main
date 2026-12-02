import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { skor } from '@/api/skorClient';
import { ClipboardList, Radio, Target, FileText } from 'lucide-react';

export default function FixtureRoleActions({ match, compact=false }){
  const { user }=useAuth();
  const organizer=['admin','super_admin','organizer'].includes(user?.role);
  const {data:managed=[]}=useQuery({queryKey:['fixture-managed-teams',user?.id],queryFn:()=>skor.entities.Team.filter({manager_user_id:user.id}),enabled:!!user?.id&&!organizer,staleTime:60000});
  const team=managed.find(t=>t.id===match.home_team_id||t.id===match.away_team_id);
  const cls=`inline-flex items-center gap-1.5 rounded-lg border px-3 ${compact?'py-1.5 text-[10px]':'py-2 text-xs'} font-black transition hover:border-primary/50`;
  if(organizer)return <span className="inline-flex flex-wrap justify-center gap-2"><Link to={`/matches/${match.id}`} className={cls}><Radio size={13}/>Match Center</Link><Link to={`/match-documents?match=${match.id}`} className={cls}><FileText size={13}/>Documents</Link></span>;
  if(['completed','finished','ft','full time'].includes(String(match.status||'').toLowerCase()))return null;
  if(team)return <Link to={`/squad?match=${match.id}&team=${team.id}&tournament=${match.tournament_id||''}`} className={cls}><ClipboardList size={13}/>Submit lineup</Link>;
  return <Link to={`/predict?match=${match.id}`} className={cls}><Target size={13}/>Make prediction</Link>;
}
