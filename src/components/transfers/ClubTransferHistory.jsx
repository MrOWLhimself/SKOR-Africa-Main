import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { getClubNames, getClubTransferHistory } from '@/lib/tournamentTransferService';

export default function ClubTransferHistory({ clubId, accent='#BFFE00' }) {
  const q=useQuery({queryKey:['club-public-transfer-history',clubId],queryFn:()=>getClubTransferHistory(clubId,100),enabled:!!clubId,staleTime:30000});
  const incoming=q.data?.incoming||[]; const outgoing=q.data?.outgoing||[];
  const ids=[...new Set([...incoming,...outgoing].flatMap(x=>[x.from_club_id,x.to_club_id]).filter(Boolean))];
  const clubsQ=useQuery({queryKey:['club-transfer-history-labels',...ids],queryFn:()=>getClubNames(ids),enabled:ids.length>0});
  const labels=clubsQ.data||{};
  if(q.isLoading) return <p className="py-10 text-center text-white/35">Loading transfer history…</p>;
  if(!incoming.length&&!outgoing.length) return <div className="rounded-3xl border border-dashed border-white/15 p-12 text-center text-white/35">No tournament transfers recorded for this club yet.</div>;
  return <div className="grid gap-6 lg:grid-cols-2"><List title="Transfers In" rows={incoming} icon={ArrowDownLeft} clubId={clubId} labels={labels} accent={accent}/><List title="Transfers Out" rows={outgoing} icon={ArrowUpRight} clubId={clubId} labels={labels} accent={accent}/></div>;
}
function List({title,rows,icon:Icon,clubId,labels,accent}){return <section className="rounded-3xl border border-white/10 bg-black/20 p-5"><h2 className="flex items-center gap-2 text-2xl font-black"><Icon className="h-5 w-5" style={{color:accent}}/>{title}</h2><div className="mt-4 space-y-2">{rows.map(r=><article key={r.id} className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><div className="flex gap-3"><div className="flex-1"><p className="font-black">{r.player_name}</p><p className="mt-1 text-xs text-white/35">{labels[r.from_club_id]||r.from_club_id} → {labels[r.to_club_id]||r.to_club_id}</p><p className="mt-1 text-[10px] text-white/25">{new Date(r.effective_at).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</p></div><strong style={{color:accent}}>{Number(r.transfer_value||0).toLocaleString()} {r.currency_code||'CC'}</strong></div></article>)}</div></section>}
