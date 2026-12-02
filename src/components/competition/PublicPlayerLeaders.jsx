import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { publicPlayerPath } from '@/lib/publicEntityRoutes';
import { leaderboardIdentity, playerLeaderboardRows, playerLeaderboardValue } from '@/lib/playerLeaderboardRows';

const tabs = [['goals','Top scorers'],['assists','Assists'],['cards','Cards'],['penalties','Penalties'],['rating','Best players'],['appearances','Appearances'],['clean_sheets','Clean sheets']];
const labels = {goals:'goals',assists:'assists',cards:'cards',penalties:'scored',rating:'rating',appearances:'apps',clean_sheets:'clean sheets'};

export default function PublicPlayerLeaders({ players = [], teams = [], pageLight, brand = '#BFFE00' }) {
  const [tab, setTab] = useState('goals');
  const teamMap = new Map(teams.map(team => [team.id, team.name]));
  const rows = playerLeaderboardRows(players, tab);
  return <>
    <div role="tablist" aria-label="Player statistics" className="mb-5 flex gap-2 overflow-x-auto pb-1">
      {tabs.map(([key, name]) => <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
        className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-black ${tab === key ? 'text-black' : pageLight ? 'bg-black/[.04] text-black/50' : 'bg-white/[.05] text-white/50'}`}
        style={tab === key ? {background:brand} : undefined}>{name}</button>)}
    </div>
    <div key={tab} role="tabpanel" aria-label={tabs.find(([key]) => key === tab)?.[1]} className="space-y-2">
      {!rows.length && <p className={`rounded-2xl border p-6 text-sm ${pageLight ? 'border-black/10 text-black/50' : 'border-white/10 text-white/50'}`}>No {labels[tab]} recorded yet.</p>}
      {rows.map((player, index) => {
        const link = publicPlayerPath(player);
        return <div key={`${tab}:${leaderboardIdentity(player, index)}`} data-player-row className={`flex items-center gap-3 rounded-2xl border p-4 ${pageLight ? 'border-black/8 bg-white' : 'border-white/10 bg-white/[.035]'}`}>
          <span className={`w-6 text-center text-sm font-black ${pageLight ? 'text-black/30' : 'text-white/30'}`}>{index + 1}</span>
          {player.photo_url ? <img src={player.photo_url} alt="" className="h-11 w-11 rounded-full object-cover"/> : <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full" style={{background:pageLight?'rgba(0,0,0,.04)':'rgba(255,255,255,.05)',color:brand}}><Users className="h-5 w-5"/></div>}
          <div className="min-w-0 flex-1">
            {link ? <Link to={link} className={`block truncate font-black hover:underline ${pageLight ? 'text-black' : 'text-white'}`}>{player.display_name}</Link> : <p className={`truncate font-black ${pageLight ? 'text-black' : 'text-white'}`}>{player.display_name}</p>}
            <p className={`truncate text-xs ${pageLight ? 'text-black/40' : 'text-white/40'}`}>{teamMap.get(player.team_id) || player.position || 'Player'}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xl font-black" style={{color:brand}}>{tab === 'rating' ? playerLeaderboardValue(player,tab).toFixed(1) : playerLeaderboardValue(player,tab)}</p>
            <p data-stat-label className={`text-[9px] uppercase tracking-wider ${pageLight ? 'text-black/35' : 'text-white/35'}`}>{labels[tab]}</p>
            {tab === 'cards' && <p className="text-[9px] text-amber-500">{player.yellow_cards || 0}Y · {player.red_cards || 0}R</p>}
            {tab === 'penalties' && <p className={`text-[9px] ${pageLight ? 'text-black/35' : 'text-white/35'}`}>{player.penalties_missed || 0} missed</p>}
          </div>
        </div>;
      })}
    </div>
  </>;
}
