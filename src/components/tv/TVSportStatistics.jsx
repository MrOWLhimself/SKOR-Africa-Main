import React from 'react';
import TVStatistics from '@/components/tv/TVStatistics';
import CompetitionAwardsSummary from '@/components/competition/CompetitionAwardsSummary';
export default function TVSportStatistics({matches,teams,players,tournament}){
 const sport=String(tournament?.sport||'Football').toLowerCase();
 if(sport==='football'||sport==='soccer')return <><TVStatistics matches={matches} teams={teams} players={players} tournament={tournament}/><CompetitionAwardsSummary players={players} sport={tournament?.sport}/></>;
 const completed=matches.filter(m=>String(m.status||'').toLowerCase()==='completed');
 return <div className="space-y-4"><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Matches',completed.length],['Participants',players.length||teams.length],['Teams',teams.length],['Sport',tournament?.sport||'—']].map(([l,v])=><div key={l} className="rounded-2xl border border-white/10 bg-white/[.035] p-4"><p className="text-2xl font-black text-white">{v}</p><p className="mt-1 text-[10px] uppercase tracking-wider text-white/35">{l}</p></div>)}</div><div className="rounded-2xl border border-white/10 bg-white/[.035] p-5 text-sm text-white/55">Statistics use the attached {tournament?.sport||'sport'} engine and its scoring rules. Football-only metrics such as goals, assists and clean sheets are not forced onto this sport.</div><CompetitionAwardsSummary players={players} sport={tournament?.sport}/></div>;
}
