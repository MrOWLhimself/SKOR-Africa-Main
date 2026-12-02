import React from 'react';
import {Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/lib/supabase';

export default function WaugCategoryCompetitions({sportId}) {
  const query=useQuery({queryKey:['games-category-competitions',sportId],enabled:!!sportId,staleTime:60000,retry:1,queryFn:async()=>{
    const {data,error}=await supabase.from('game_sport_competitions').select('category,competitions(name,slug),tournaments(name,slug)').eq('sport_id',sportId).order('category');
    if(error)throw error;
    return data||[];
  }});
  if(query.isError)return <p role="status" className="my-4 text-sm">Competition links could not be loaded. <button onClick={()=>query.refetch()} className="min-h-11 underline">Retry</button></p>;
  if(!query.data?.length)return null;
  return <section className="my-6" aria-label="Category tournaments"><h2 className="text-xl font-bold">Tournaments</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">{query.data.filter(row=>row.tournaments?.slug).map(row=><Link key={row.category} to={`/tournament/${row.tournaments.slug}`} className="min-w-0 rounded-xl border bg-white p-5 focus-visible:ring-2 focus-visible:ring-blue-800"><h3 className="font-bold">{row.tournaments.name}</h3><p className="mt-2 text-sm underline">View tournament and fixtures</p></Link>)}</div></section>;
}
