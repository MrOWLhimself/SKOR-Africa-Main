import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, ArrowUpRight } from 'lucide-react';
import { getPlayerAwards } from '@/lib/playerAwards';

export default function PlayerCompetitionAwards({ profileId }) {
  const { data: awards = [], isPending, isError, refetch } = useQuery({ queryKey: ['player-competition-awards', profileId], queryFn: () => getPlayerAwards(profileId), enabled: !!profileId });
  return <section id="awards" className="scroll-mt-24 rounded-2xl border border-white/10 bg-white/[.03] p-5 sm:p-6">
    <div className="flex items-center gap-3"><Award className="text-[#BFFE00]" /><h2 className="font-heading text-2xl text-white">Individual awards</h2></div>
    <p className="mt-2 text-sm text-white/60">Recognition earned on the pitch and across competitions.</p>
    {isPending ? <p className="mt-5 text-white/60" role="status">Loading awards...</p> : isError ? <div className="mt-5 text-white/70">Awards could not be loaded. <button onClick={() => refetch()} className="min-h-11 px-3 text-[#BFFE00] underline">Retry</button></div> : !awards.length ? <p className="mt-5 text-sm text-white/60">No confirmed individual awards linked to this profile yet.</p> : <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{awards.map(a => <article key={a.id} className="rounded-xl border border-[#BFFE00]/20 bg-black/20 p-5"><Award className="mb-3 text-[#BFFE00]" size={24} /><h3 className="text-lg font-bold text-white">{a.title}</h3><p className="mt-2 text-sm text-white/75">{a.competition}</p>{a.season && <p className="mt-1 text-sm text-white/60">{a.season}</p>}{a.href && <a href={a.href} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-[#BFFE00]">{a.id.startsWith('match-') ? 'Match report' : 'Competition'}<ArrowUpRight size={16} /></a>}</article>)}</div>}
  </section>;
}
