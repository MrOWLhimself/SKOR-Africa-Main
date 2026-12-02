import React from 'react';
import {useQuery} from '@tanstack/react-query';
import {skor} from '@/api/skorClient';
import {Trophy,Goal,Flame,TrendingUp} from 'lucide-react';

export default function TVRecords({tournament}){
  const {data:r={},isLoading}=useQuery({
    queryKey:['tv-records',tournament?.id],
    queryFn:async()=>{ const {data,error}=await skor.supabase.rpc('get_competition_records',{p_competition_id:tournament?.competition_id||null,p_tournament_id:tournament?.id||null}); if(error) throw error; return data||{};},
    enabled:!!tournament?.id,
  });
  if(isLoading) return <p className="text-sm text-muted-foreground">Loading records…</p>;
  const items=[
    ['Matches',r.matches,Flame],['Goals',r.goals,Goal],['Top Scorer',r.top_scorer?.name||'—',TrendingUp],['Titles in this season',r.most_titles?.club_name||tournament?.champion_team_name||'—',Trophy]
  ];
  return <div className="space-y-4">
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{items.map(([l,v,I])=><div key={l} className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><I className="w-5 h-5 text-primary mb-3"/><div className="font-heading text-2xl text-white">{v??0}</div><div className="text-[10px] uppercase tracking-wider text-white/40">{l}</div></div>)}</div>
    <div className="grid md:grid-cols-2 gap-3"><Record title="Biggest Win" data={r.biggest_win}/><Record title="Highest Scoring" data={r.highest_scoring}/></div>
  </div>
}
function Record({title,data}){return <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><div className="text-xs font-bold uppercase tracking-widest text-primary">{title}</div>{data?<><div className="font-heading text-2xl mt-2 text-white">{data.home} {data.home_score} – {data.away_score} {data.away}</div><div className="text-xs text-white/40 mt-1">{data.margin!=null?`Margin ${data.margin}`:`${data.total} total goals`}</div></>:<p className="text-sm text-white/40 mt-2">No completed match data.</p>}</div>}
