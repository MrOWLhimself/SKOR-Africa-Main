import React from 'react';
import { Link } from 'react-router-dom';
import { Flag, ShieldCheck } from 'lucide-react';
import { initials } from '@/lib/peopleDirectory';

/** Cards for referees / match officials. `rows` come from skor_competition_officials or skor_officials_directory. */
export default function OfficialsList({ rows = [], showCompetitions = false, empty = 'No officials have been listed yet.' }) {
  if (!rows.length) return <div className="py-12 text-center text-sm text-white/40">{empty}</div>;
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map((r, i) => {
    const body = <div className="flex h-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[.03] p-4 transition hover:border-[#BFFE00]/30">
      {r.photo ? <img src={r.photo} alt={r.name} className="h-12 w-12 shrink-0 rounded-full bg-white object-cover" loading="lazy" />
        : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#BFFE00]/10 font-black text-[#BFFE00]">{initials(r.name)}</span>}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate font-bold text-white">{r.name}{r.verified && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#BFFE00]" aria-label="Verified" />}</p>
        <p className="truncate text-xs text-white/45">{(r.roles || []).join(' · ') || 'Referee'}{r.badge ? ` · ${r.badge}` : ''}</p>
        {showCompetitions && r.competition_names && <p className="mt-0.5 truncate text-[11px] text-white/30">{r.competition_names}</p>}
      </div>
      <div className="shrink-0 text-right">
        <p className="font-heading text-2xl leading-none text-white">{r.matches || 0}</p>
        <p className="text-[9px] uppercase tracking-wider text-white/35">{r.matches === 1 ? 'match' : 'matches'}</p>
        {r.rating != null && <p className="mt-1 text-xs font-black text-[#BFFE00]">{Number(r.rating).toFixed(2)}</p>}
      </div>
    </div>;
    return r.referee_id ? <Link key={r.referee_id} to={`/referee/${r.referee_id}`}>{body}</Link> : <div key={`${r.name}-${i}`}>{body}</div>;
  })}</div>;
}

export function OfficialsHint() {
  return <p className="mt-4 flex items-start gap-2 text-xs text-white/35"><Flag className="mt-0.5 h-3.5 w-3.5 shrink-0" />Officials appear here when the organiser appoints them to matches or names the referee on a match. Referees with a SKOR profile open to their record.</p>;
}
