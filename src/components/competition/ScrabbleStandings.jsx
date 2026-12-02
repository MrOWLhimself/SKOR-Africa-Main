import React,{useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {supabase} from '@/lib/supabase';

export default function ScrabbleStandings({competitionId,tournamentId,dark=false}){
 const [category,setCategory]=useState('men');
 const q=useQuery({queryKey:['scrabble-standings',competitionId],enabled:!!competitionId,staleTime:60000,refetchInterval:60000,refetchIntervalInBackground:false,retry:1,queryFn:async()=>{
  const {data,error}=await supabase.rpc('scrabble_standings_public',{p_competition_id:competitionId});if(error)throw error;return data||[];
 }});
 const rows=(q.data||[]).filter(r=>tournamentId?r.tournament_id===tournamentId:r.category===category);
 return <section className={`my-6 min-w-0 rounded-2xl border p-4 sm:p-6 ${dark?'border-white/10 bg-white/[.025] text-white':'border-slate-200 bg-white text-slate-900'}`} aria-label="Scrabble standings">
  <h2 className="text-xl font-bold">Scrabble standings</h2>
  <p className={`mt-2 text-sm ${dark?'text-white/60':'text-slate-600'}`}>Scores from the competition scoreboard. Published results and final standings from Nigerian Scrabble.</p>
  {!tournamentId&&<div className="mt-4 flex flex-wrap gap-2" aria-label="Event category">{['men','women','mixed','men_teams','women_teams','male_best_board','female_best_board','male_doubles','female_doubles'].map(c=><button key={c} onClick={()=>setCategory(c)} aria-pressed={category===c} className={`min-h-11 rounded-xl px-4 text-sm font-bold focus-visible:ring-2 focus-visible:ring-blue-500 ${category===c?'bg-[#BFFE00] text-black':'border'}`}>{{men:'Male singles',women:'Female singles',mixed:'Mixed doubles',men_teams:'Male teams',women_teams:'Female teams',male_best_board:'Male individual best board',female_best_board:'Female individual best board',male_doubles:'Male doubles',female_doubles:'Female doubles'}[c]}</button>)}</div>}
  {q.isLoading?<p role="status" className="mt-5">Loading standings...</p>:q.isError?<p role="alert" className="mt-5">Standings could not load. <button className="min-h-11 underline" onClick={()=>q.refetch()}>Try again</button></p>:!rows.length?<p className="mt-5 text-sm">Player standings will appear as scores are received.</p>:<div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">Scrabble event standings, including source-recorded bye credits</caption><thead><tr>{['Rank','Entrant / institution','Played','Won','Drawn','Lost','Spread'].map(h=><th key={h} scope="col" className="whitespace-nowrap p-3">{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.entry_id||r.athlete_id} className={dark?'border-t border-white/10':'border-t'}><td className="p-3">{r.standings?.rank??'—'}</td><th scope="row" className="min-w-44 p-3 font-medium">{r.athlete_id?<Link className="inline-flex min-h-11 items-center underline decoration-transparent hover:decoration-current focus-visible:ring-2" to={`/waug2026/athletes/${r.athlete_id}`}>{r.name}</Link>:<span className="inline-flex min-h-11 items-center">{r.name}</span>}<p className={`text-xs ${dark?'text-white/50':'text-slate-500'}`}>{r.institution}</p>{!!r.members?.length&&<p className="mt-1 text-xs">{r.members.map(m=>m.name).join(" · ")}</p>}</th>{['played','wins','draws','losses','spread'].map(k=><td key={k} className="p-3 tabular-nums">{r.standings?.[k]??'—'}</td>)}</tr>)}</tbody></table></div>}
  {!!rows.length&&<p className={`mt-4 text-xs ${dark?'text-white/50':'text-slate-500'}`}>Played and spread include recorded bye credits. New pairings do not count as completed games.</p>}
 </section>;
}
