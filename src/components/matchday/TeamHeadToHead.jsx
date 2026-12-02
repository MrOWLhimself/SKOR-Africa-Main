import React, {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {headToHeadQuery} from '@/lib/headToHeadService';
import {summarizeHeadToHead} from '@/lib/headToHeadSummary';

export default function TeamHeadToHead({match,teamA=match?.home_team_id,teamB=match?.away_team_id,nameA=match?.home_team_name||'Team one',nameB=match?.away_team_name||'Team two',pageLight=false,brand='#BFFE00',defaultOpen=false}){
 const[open,setOpen]=useState(defaultOpen),[competitionId,setCompetitionId]=useState(''),[seasonId,setSeasonId]=useState('');
 useEffect(()=>{setCompetitionId('');setSeasonId('');},[teamA,teamB]);
 const query=useQuery({...headToHeadQuery(teamA,teamB),enabled:open&&!!teamA&&!!teamB&&teamA!==teamB});
 if(!teamA||!teamB||teamA===teamB)return null;
 const all=query.data?.matches||[],summary=summarizeHeadToHead(all,{competitionId,seasonId});
 const competitions=[...new Map(all.filter(m=>m.competition_id).map(m=>[m.competition_id,m.competition_name||m.tournament_name||'Competition'])).entries()];
 const seasons=[...new Map(all.filter(m=>(!competitionId||m.competition_id===competitionId)&&(m.season_id||m.tournament_id)).map(m=>[m.season_id||m.tournament_id,m.tournament_name||String(m.date||'').slice(0,4)||'Season'])).entries()];
 const muted=pageLight?'text-black/55':'text-white/60',surface=pageLight?'border-black/10 bg-white text-black':'border-white/10 bg-[#101820] text-white';
 return <section className={`my-3 min-w-0 rounded-xl border p-3 text-xs ${surface}`}>
  <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)} className="min-h-11 w-full text-left text-xs font-black" style={{color:brand}}>H2H · Head to head <span className="float-right">{open?'−':'+'}</span></button>
  {open&&<div>
   <p className={`mb-3 ${muted}`}>All competitions and seasons across SKOR Africa</p>
   {query.isPending?<p role="status">Loading head-to-head…</p>:query.isError?<div role="alert"><p>{query.error?.message||'Head-to-head is unavailable.'}</p><button type="button" onClick={()=>query.refetch()} className="mt-2 min-h-11 underline">Try again</button></div>:<>
    <div className="mb-4 grid min-w-0 gap-2 sm:grid-cols-2">
     <label className="min-w-0">Competition<select aria-label="H2H competition" value={competitionId} onChange={e=>{setCompetitionId(e.target.value);setSeasonId('');}} className={`mt-1 min-h-11 w-full min-w-0 rounded-lg border p-2 ${surface}`}><option value="">All competitions</option>{competitions.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
     <label className="min-w-0">Season<select aria-label="H2H season" value={seasonId} onChange={e=>setSeasonId(e.target.value)} className={`mt-1 min-h-11 w-full min-w-0 rounded-lg border p-2 ${surface}`}><option value="">All seasons</option>{seasons.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    </div>
    <p className="font-bold">{summary.meetings} recorded meeting{summary.meetings===1?'':'s'}</p>
    <div className="my-3 grid grid-cols-3 gap-2 text-center"><div className="min-w-0"><p className="break-words">{nameA}</p><b className="text-xl" style={{color:brand}}>{summary.aWins}</b><p className={muted}>Wins</p></div><div><p>Draws</p><b className="text-xl">{summary.draws}</b></div><div className="min-w-0"><p className="break-words">{nameB}</p><b className="text-xl" style={{color:brand}}>{summary.bWins}</b><p className={muted}>Wins</p></div></div>
    <p>Goals in played matches: {summary.aGoals} : {summary.bGoals}</p>
    {summary.walkovers>0&&<p className={`mt-1 ${muted}`}>{summary.walkovers} walkover result{summary.walkovers===1?'':'s'} included in wins. Awarded score {summary.aAwarded} : {summary.bAwarded}, excluded from played goals.</p>}
    {(summary.aShootouts+summary.bShootouts)>0&&<p className="mt-1">Penalty shootout wins: {summary.aShootouts} : {summary.bShootouts}</p>}
    <div className="mt-3 space-y-2 border-t border-current/10 pt-3">
     {summary.matches.slice(0,5).map(row=><Link key={row.match_id} to={`/matches/${encodeURIComponent(row.match_id)}`} className="block rounded-lg border border-current/10 p-2 hover:underline"><p className="break-words">{row.home_team_name} <b>{row.home_score}–{row.away_score}</b> {row.away_team_name}{row.walkover?' · Walkover':''}</p><p className={`mt-1 ${muted}`}>{[row.date,row.tournament_name||row.competition_name].filter(Boolean).join(' · ')}</p></Link>)}
     {!summary.meetings&&<p className={muted}>No completed meetings recorded for this selection.</p>}
    </div>
    <p className={`mt-3 text-[10px] ${muted}`}>Only published records linked to the same clubs or exact teams are included. Missing historical links may limit coverage.</p>
   </>}
  </div>}
 </section>;
}
