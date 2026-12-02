import React from 'react';
import { Trophy, CalendarDays } from 'lucide-react';
export default function TVHistory({ seasons=[] }){
 if(!seasons.length)return <div className="py-14 text-center text-white/35">Completed editions will appear here permanently.</div>;
 return <div className="space-y-3">{seasons.map((s,i)=><article key={s.id||i} className="rounded-2xl border border-white/10 bg-white/[.035] p-5"><div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Completed Edition</p><h3 className="mt-1 text-xl font-black text-white">{s.season_name||s.name||`Season ${s.season_year||''}`}</h3><p className="mt-2 text-xs text-white/40"><CalendarDays className="mr-1 inline h-3 w-3"/>{s.season_year||s.year||'Archived season'}</p></div><Trophy className="h-6 w-6 text-[#BFFE00]"/></div><div className="mt-4 rounded-xl bg-black/20 p-3"><p className="text-[10px] uppercase text-white/30">Champion</p><p className="mt-1 font-bold text-white">{s.champion_team_name||s.champion_name||'Recorded in archive'}</p></div></article>)}</div>;
}
