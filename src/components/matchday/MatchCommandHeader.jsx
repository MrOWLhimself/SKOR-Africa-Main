import React from 'react';
import { Wifi, WifiOff, Moon, Sun, Monitor, Maximize2, Minimize2 } from 'lucide-react';
import usePersistentMatchClock from '@/hooks/usePersistentMatchClock';

export default function MatchCommandHeader({match, health, unsynced, mode, setMode, theme, setTheme, fullscreen, setFullscreen}) {
  const clock = usePersistentMatchClock(match);
  const minute = clock.minute;
  const second = String(clock.second).padStart(2,'0');
  const period = String(match?.match_period || 'PRE_MATCH').replaceAll('_',' ');
  const score = `${match?.home_score ?? 0} - ${match?.away_score ?? 0}`;
  return <header className="command-header">
    <div className="command-title"><span>{match?.competition_name || match?.tournament_name || 'SKOR MATCHDAY'}</span><small>{match?.round_name || match?.stage || 'MATCH OPERATIONS'}</small></div>
    <div className="command-score"><div className="team-name home">{match?.home_team_name || 'Home'}</div><strong>{score}</strong><div className="team-name away">{match?.away_team_name || 'Away'}</div></div>
    <div className="command-clock"><strong>{minute}:{second}</strong><span>{period}</span></div>
    <div className="command-status-row">
      <span className={`sync-chip ${health==='ONLINE'?'ok':health==='OFFLINE'?'bad':'warn'}`}>{health==='ONLINE'?<Wifi/>:<WifiOff/>}{health}{unsynced?` · ${unsynced} waiting`:' · synced'}</span>
      <div className="mode-switch">{['SIMPLE','ADVANCED','SPATIAL'].map(x=><button key={x} className={mode===x?'active':''} onClick={()=>setMode(x)}>{x}</button>)}</div>
      <div className="theme-switch" aria-label="Appearance"><button title="Light" className={theme==='light'?'active':''} onClick={()=>setTheme('light')}><Sun/></button><button title="Dark" className={theme==='dark'?'active':''} onClick={()=>setTheme('dark')}><Moon/></button><button title="System" className={theme==='system'?'active':''} onClick={()=>setTheme('system')}><Monitor/></button></div>
      <button className="icon-control" title="Fullscreen matchday" onClick={()=>setFullscreen(!fullscreen)}>{fullscreen?<Minimize2/>:<Maximize2/>}</button>
    </div>
  </header>
}
