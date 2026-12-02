import React from 'react';
import {useQuery} from '@tanstack/react-query';
import {skor} from '@/api/skorClient';
export default function MatchPlayerCountNotice({match}){
 const {data:players=[]}=useQuery({queryKey:['match-lineup-players',match.id],queryFn:()=>skor.entities.MatchLineupPlayer.filter({match_id:match.id}),enabled:['live','half time','halftime'].includes(String(match.status).toLowerCase())});
 const {data:events=[]}=useQuery({queryKey:['events',match.id],queryFn:()=>skor.entities.MatchEvent.filter({match_id:match.id},'minute',500),enabled:['live','half time','halftime'].includes(String(match.status).toLowerCase())});
 if(!['live','half time','halftime'].includes(String(match.status).toLowerCase())||!players.length)return null;
 const warnings=[{id:match.home_team_id,name:match.home_team_name},{id:match.away_team_id,name:match.away_team_name}].filter(t=>players.some(p=>p.team_id===t.id)).map(t=>({...t,count:players.filter(p=>p.team_id===t.id&&(p.is_starting||p.subbed_in_minute!=null)&&p.subbed_out_minute==null&&!events.some(e=>e.player_id===(p.tournament_player_id||p.player_id)&&['red_card','second_yellow_red','second_yellow'].includes(e.event_type)&&!['void','deleted','rejected','cancelled'].includes(String(e.status).toLowerCase()))).length})).filter(t=>t.count<7);
 return warnings.length?<div role="alert" className="m-4 rounded-xl border border-amber-400/40 p-4 text-sm text-amber-200">{warnings.map(t=><p key={t.id}>{t.name}: {t.count} players remain in the recorded lineup. Review with the referee before continuing. Injury and temporary-absence decisions must be confirmed by the referee.</p>)}</div>:null;
}
