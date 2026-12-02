import React from 'react';
import { Link } from 'react-router-dom';
import { Crown, Star } from 'lucide-react';

/** Official Player of the Week card (from Team of the Week). */
export default function PotwCard({ potw, showCompetition = false, compact = false }) {
  if (!potw) return null;
  const d = potw.detail || {};
  const stats = [[d.goals ?? 0, 'Goals'], [d.assists ?? 0, 'Assists'], [d.rating ?? '—', 'Rating']];
  return <div className="overflow-hidden rounded-3xl border border-[#BFFE00]/20 bg-black/30">
    <div className={`grid ${compact ? 'grid-cols-[96px_1fr]' : 'grid-cols-[120px_1fr] sm:grid-cols-[150px_1fr]'}`}>
      {potw.photo ? <img src={potw.photo} alt={potw.name} className={`h-full w-full object-cover object-top ${compact ? 'min-h-36' : 'min-h-48'}`} />
        : <div className={`grid place-items-center bg-[#BFFE00]/10 ${compact ? 'min-h-36' : 'min-h-48'}`}><Crown className="h-10 w-10 text-[#BFFE00]" /></div>}
      <div className="min-w-0 p-5">
        <p className="flex items-center gap-1 text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]"><Star className="h-3 w-3" />Player of the week · {potw.label}</p>
        {potw.profile_link ? <Link to={`/athlete/${potw.profile_link}`} className="mt-2 block truncate text-2xl font-black hover:underline">{potw.name}</Link> : <h2 className="mt-2 truncate text-2xl font-black">{potw.name}</h2>}
        <p className="mt-1 truncate text-sm text-white/40">{[potw.team, showCompetition && potw.competition].filter(Boolean).join(' · ')}</p>
        {d.line && <p className="mt-0.5 truncate text-xs text-white/30">{d.line}</p>}
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">{stats.map(([v, l]) => <div key={l} className="rounded-xl bg-white/[.06] px-2 py-2.5"><p className="text-lg font-black">{v}</p><p className="text-[9px] uppercase text-white/35">{l}</p></div>)}</div>
        <Link to={`/team-of-the-week/${potw.tournament_id}`} className="mt-3 inline-block text-xs font-bold text-[#BFFE00] hover:underline">See the Team of the Week</Link>
      </div>
    </div>
  </div>;
}
