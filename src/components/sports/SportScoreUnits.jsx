import React from 'react';
import {scoreUnits,unitLabel} from '@/lib/sportPublicDetails';
export default function SportScoreUnits({match,detail={},sport,dark=true}){
 const units=scoreUnits(match,detail);
 if(!units.length)return <p className={`mt-3 text-xs ${dark?'text-white/45':'text-slate-500'}`}>{String(sport).toLowerCase()==='basketball'?'Quarter':String(sport).toLowerCase()==='squash'?'Game':'Set'} scores will appear once recorded.</p>;
 return <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><caption className="sr-only">{sport} period scores</caption><thead><tr><th scope="col" className="p-2 text-left">Participant</th>{units.map(u=><th key={`${u.type}-${u.number}`} scope="col" className="p-2 text-center whitespace-nowrap">{unitLabel(sport,u)}</th>)}</tr></thead><tbody>{[['home',match.home_team_name||match.home_name||'Home'],['away',match.away_team_name||match.away_name||'Away']].map(([side,name])=><tr key={side} className="border-t border-slate-400/20"><th scope="row" className="p-2 text-left font-medium break-words">{name}</th>{units.map(u=><td key={`${u.type}-${u.number}`} className="p-2 text-center">{u[side]??'—'}</td>)}</tr>)}</tbody></table></div>;
}
