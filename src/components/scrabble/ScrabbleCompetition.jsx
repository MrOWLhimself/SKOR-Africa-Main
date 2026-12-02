import React, {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {skor} from '@/api/skorClient';
import ScrabbleTournament from './ScrabbleTournament';
export default function ScrabbleCompetition({competition}) {
 const [choice,setChoice]=useState('');
 const id=competition.source_id||competition.id;
 const q=useQuery({queryKey:['scrabble-competition-tournaments',id],enabled:!!id,queryFn:()=>skor.entities.Tournament.filter({competition_id:id},'name',100)});
 const rows=(q.data||[]).filter(t=>String(t.sport||'').trim().toLowerCase()==='scrabble');
 const selected=rows.find(t=>t.id===choice)||rows[0];
 return <><div className="bg-[#080e0b] px-4 pt-6 text-white"><div className="mx-auto max-w-7xl"><h1 className="text-2xl font-bold">{competition.name}</h1><p className="mt-2 text-sm text-white/60">Scrabble singles · Round pairings, game points and cumulative spread</p><div className="mt-4 flex flex-wrap gap-3">{rows.map(t=><button key={t.id} aria-pressed={selected?.id===t.id} onClick={()=>setChoice(t.id)} className={`min-h-11 rounded-xl border px-4 ${selected?.id===t.id?'bg-[#BFFE00] text-black':'border-white/20'}`}>{t.name}</button>)}</div></div></div>{q.isLoading?<p role="status" className="p-8">Loading Scrabble tournaments...</p>:q.isError?<div role="alert" className="p-8">Scrabble tournaments could not load. <button className="underline" onClick={()=>q.refetch()}>Retry</button></div>:selected?<ScrabbleTournament key={selected.id} tournament={selected}/>:<p className="p-8">Scrabble tournaments have not been published yet.</p>}</>;
}
