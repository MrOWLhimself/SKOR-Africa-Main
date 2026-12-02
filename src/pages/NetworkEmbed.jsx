import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { publicEmbedData } from '@/lib/networkPhase6';

export default function NetworkEmbed(){
 const [p]=useSearchParams(); const type=p.get('type')||'results'; const institution=p.get('institution')||null; const sport=p.get('sport')||null;
 const {data,isLoading}=useQuery({queryKey:['network-embed',type,institution,sport],queryFn:()=>publicEmbedData(type,{institution_slug:institution,sport_slug:sport})});
 const items=data?.items||[];
 return <div className="min-h-screen bg-[#07120d] p-4 text-white"><div className="mx-auto max-w-3xl rounded-2xl border border-white/10 bg-white/[.03] p-5"><div className="flex items-center justify-between"><div><p className="text-[10px] font-black tracking-[.18em] text-[#BFFE00]">SKOR AFRICA</p><h1 className="text-xl font-black capitalize">{institution?`${institution} `:''}{type}</h1></div><Link to="/" target="_blank" className="text-xs text-white/40">Powered by SKOR</Link></div>{isLoading?<p className="py-10 text-center text-white/40">Loading…</p>:!items.length?<p className="py-10 text-center text-white/40">No published {type} available.</p>:<div className="mt-5 space-y-2">{items.map((x,i)=><a key={x.source_id||x.match_id||i} href={x.public_path} target="_blank" rel="noreferrer" className="grid grid-cols-[1fr_auto] rounded-xl border border-white/10 p-3"><div><b>{x.home_team_name} vs {x.away_team_name}</b><p className="text-xs text-white/40">{x.competition_name}</p></div><b>{x.home_score??'–'} : {x.away_score??'–'}</b></a>)}</div>}</div></div>;
}
