import React, {useMemo, useState} from 'react';
import { Search, Users } from 'lucide-react';
const idOf=p=>p.tournament_player_id||p.player_id||p.lineup_player_id;
export default function TeamPanel({title, teamId, players, selectedPlayer, onSelect, compact=false}){
 const [view,setView]=useState('GRID'),[bench,setBench]=useState(false),[q,setQ]=useState('');
 const rows=useMemo(()=>players.filter(p=>p.team_id===teamId).filter(p=>bench?p.state!=='ACTIVE':p.state==='ACTIVE').filter(p=>!q||`${p.jersey_number} ${p.display_name}`.toLowerCase().includes(q.toLowerCase())),[players,teamId,bench,q]);
 return <section className="team-panel"><div className="team-panel-head"><div><span>{title}</span><strong>{rows.length} players</strong></div><div className="view-switch"><button className={view==='LIST'?'active':''} onClick={()=>setView('LIST')}>List</button><button className={view==='GRID'?'active':''} onClick={()=>setView('GRID')}>Grid</button><button className={view==='FORM'?'active':''} onClick={()=>setView('FORM')}>Form</button></div></div>
 <div className="team-tools"><div className="player-search"><Search/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search number or name"/></div><button onClick={()=>setBench(!bench)} className={bench?'active':''}><Users/> {bench?'Bench':'Starting XI'}</button></div>
 {view==='FORM'?<div className="formation-mini">{rows.slice(0,11).map((p,i)=><button key={idOf(p)} onClick={()=>onSelect(idOf(p))} className={selectedPlayer===idOf(p)?'selected':''} style={{left:`${12+(i%4)*24}%`,top:`${12+Math.floor(i/4)*28}%`}}><b>{p.jersey_number??'-'}</b><span>{String(p.display_name||'').split(' ')[0]}</span></button>)}</div>:<div className={view==='GRID'?'player-grid':'player-list'}>{rows.map(p=><button key={idOf(p)} onClick={()=>onSelect(idOf(p))} className={`player-card ${selectedPlayer===idOf(p)?'selected':''}`}><b>#{p.jersey_number??'-'}</b><span>{p.display_name}</span><small>{p.position||p.match_position||''} · {String(p.state||'').replaceAll('_',' ')}</small></button>)}</div>}
 </section>
}
