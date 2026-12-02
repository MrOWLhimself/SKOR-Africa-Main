import React from 'react';
import { Crown, Medal, Star, Trophy } from 'lucide-react';
const cards=(tournament,players)=>{const sorted=[...players].sort((a,b)=>Number(b.goals||0)-Number(a.goals||0));const rated=[...players].filter(p=>p.avg_rating!=null).sort((a,b)=>Number(b.avg_rating||0)-Number(a.avg_rating||0));const motm=[...players].sort((a,b)=>Number(b.motm_awards||0)-Number(a.motm_awards||0));return [
 ['Champion',tournament?.champion_team_name,Crown],['Top Scorer',tournament?.top_scorer_name||sorted[0]?.display_name,Medal],['Best Rated',rated[0]?.display_name,Star],['Most MOTM',motm[0]?.motm_awards?motm[0]?.display_name:null,Trophy]
];};
export default function TVHallOfFame({tournament,players=[]}){return <div className="grid gap-3 sm:grid-cols-2">{cards(tournament,players).map(([label,value,Icon])=><div key={label} className="rounded-2xl border border-white/10 bg-white/[.035] p-5"><Icon className="h-5 w-5 text-[#BFFE00]"/><p className="mt-4 text-[10px] font-black uppercase tracking-[.18em] text-white/35">{label}</p><p className="mt-1 text-xl font-black text-white">{value||'To be decided'}</p></div>)}</div>}
