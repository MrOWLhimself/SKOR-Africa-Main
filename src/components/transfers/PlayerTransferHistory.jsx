import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft } from 'lucide-react';
import { getClubNames, getPlayerTransferHistory } from '@/lib/tournamentTransferService';

export default function PlayerTransferHistory({ profileId, userId }) {
  const historyQ = useQuery({ queryKey:['player-transfer-history',profileId,userId], queryFn:()=>getPlayerTransferHistory(profileId,userId,100), enabled:!!(profileId||userId) });
  const rows=historyQ.data||[];
  const clubIds=[...new Set(rows.flatMap(r=>[r.from_club_id,r.to_club_id]).filter(Boolean))];
  const clubsQ=useQuery({queryKey:['player-transfer-clubs',...clubIds],queryFn:()=>getClubNames(clubIds),enabled:clubIds.length>0});
  if(historyQ.isLoading) return <section><h2 className="font-heading text-2xl">Transfer History</h2><p className="mt-3 text-sm text-white/40">Loading transfer record…</p></section>;
  if(!rows.length) return null;
  const clubs=clubsQ.data||{};
  return <section className="rounded-[2rem] border border-white/10 bg-white/[.035] p-6">
    <p className="text-xs font-black uppercase tracking-[.2em] text-[#BFFE00]">Tournament Career</p>
    <h2 className="mt-1 font-heading text-3xl">Transfer History</h2>
    <p className="mt-2 text-sm text-white/45">Completed tournament transfers remain attached to the permanent SKOR player identity. Statistics earned before a move stay with the previous club spell.</p>
    <div className="mt-5 space-y-3">{rows.map(r=><article key={r.id} className="rounded-2xl border border-white/10 bg-black/25 p-4"><div className="flex flex-wrap items-center gap-3"><div className="rounded-xl bg-[#BFFE00]/10 p-2"><ArrowRightLeft className="h-4 w-4 text-[#BFFE00]"/></div><div className="flex-1 min-w-[220px]"><p className="font-bold">{clubs[r.from_club_id]||r.from_club_id} <span className="mx-2 text-white/25">→</span> {clubs[r.to_club_id]||r.to_club_id}</p><p className="mt-1 text-xs text-white/35">{new Date(r.effective_at).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</p></div><div className="text-right"><p className="text-[10px] uppercase text-white/30">Transfer value</p><p className="font-black text-[#BFFE00]">{Number(r.transfer_value||0).toLocaleString()} {r.currency_code||'CC'}</p></div></div>{r.old_club_stats&&<div className="mt-3 flex flex-wrap gap-2 text-[11px] text-white/45"><span>{r.old_club_stats.appearances||0} apps</span><span>·</span><span>{r.old_club_stats.goals||0} goals</span><span>·</span><span>{r.old_club_stats.assists||0} assists</span></div>}</article>)}</div>
  </section>;
}
