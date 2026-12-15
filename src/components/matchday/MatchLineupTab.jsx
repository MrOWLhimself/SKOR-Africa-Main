import MatchStartListDownload from "./MatchStartListDownload";
import LineupShareButton from "./LineupShareButton";
import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { getPublicSportsRows } from "@/lib/publicSportsCatalog";
import { supabase } from "@/lib/supabase";
import { minsLabel, spellsLabel, stintTotals } from "@/lib/rollingSubs";

const POS_COLOR={Goalkeeper:"#FF9800",Defender:"#4CAF50",Midfielder:"#2196F3",Forward:"#E53935"};
const norm=v=>String(v||"").trim().toLowerCase().replace(/\s+/g," ");
const sortRows=(a,b)=>(Number(a.order_index??999)-Number(b.order_index??999))||(Number(a.jersey_number??999)-Number(b.jersey_number??999))||String(a.display_name||"").localeCompare(String(b.display_name||""));
function dedupe(rows=[]){
 const map=new Map();
 for(const p of rows){
  const identity=p.profile_id||p.player_profile_id||p.sport_person_id||p.canonical_player_id||p.tournament_player_id||p.player_id;
  const key=identity?`id:${identity}`:`name:${norm(p.display_name)}:${p.jersey_number||""}`;
  const nameKey=`name:${norm(p.display_name)}:${p.jersey_number||""}`;
  const existing=map.get(key)||map.get(nameKey);
  if(!existing){map.set(key,p); if(key!==nameKey&&!map.has(nameKey)) map.set(nameKey,p); continue;}
  const merged={...existing,...Object.fromEntries(Object.entries(p).filter(([,v])=>v!==null&&v!==undefined&&v!=="")),is_starting:Boolean(existing.is_starting||p.is_starting),is_substitute:Boolean(existing.is_substitute||p.is_substitute),is_captain:Boolean(existing.is_captain||p.is_captain),is_goalkeeper:Boolean(existing.is_goalkeeper||p.is_goalkeeper)};
  map.set(key,merged); map.set(nameKey,merged);
 }
 return [...new Set(map.values())].sort(sortRows);
}
function PlayerName({p,muted=false}){
 const profile=p.profile_id||p.player_profile_id||p.sport_person_id||p.canonical_player_id;
 const cls=muted?"text-[12px] text-white/55 hover:text-[#BFFE00]":"text-[13px] font-semibold text-white hover:text-[#BFFE00]";
 return profile?<Link to={`/player/${profile}`} className={cls}>{p.display_name||"Player"}{p.is_captain?" (C)":""}</Link>:<span className={cls}>{p.display_name||"Player"}{p.is_captain?" (C)":""}</span>;
}
function Row({p,muted=false,time=null,fullTime=false}){return <div className="mb-1 flex flex-wrap items-center gap-2.5 rounded-[10px] px-2.5 py-2" style={{background:muted?"rgba(255,255,255,.025)":"rgba(255,255,255,.04)"}}><span className="w-[22px] text-center text-sm" style={{fontFamily:"Bebas Neue",color:muted?"rgba(255,255,255,.35)":"#BFFE00"}}>{p.jersey_number||""}</span><span className="min-w-0 flex-1"><PlayerName p={p} muted={muted}/></span>{!muted&&p.position&&<span className="text-[11px]" style={{color:POS_COLOR[p.position]||"rgba(255,255,255,.35)"}}>{p.position}</span>}{time?<span className="text-right text-[10px] leading-tight text-white/55"><b className="text-[12px] text-white tabular-nums">{minsLabel(time.secs)}</b>{fullTime&&time.spells>0&&<><br/>{time.spells} {time.spells===1?"spell":"spells"} · {spellsLabel(time.list,true)}</>}</span>:<>{p.subbed_in_minute&&<span className="text-[10px] text-green-400">↑{p.subbed_in_minute}'</span>}{p.subbed_out_minute&&<span className="text-[10px] text-orange-400">↓{p.subbed_out_minute}'</span>}</>}</div>}
function RegisteredMatchSquads({match,tournamentId}){
 const teamIds=[match.home_team_id,match.away_team_id].filter(Boolean);
 const query=useQuery({queryKey:["registered-match-squads",tournamentId,...teamIds],queryFn:async()=>{
  const results=await Promise.all(teamIds.map(team_id=>getPublicSportsRows("tournament_players",{tournament_id:tournamentId,team_id},500)));
  return results.flat().filter(p=>p.status!=="inactive"&&p.status!=="transferred"&&!p.transferred_out_at&&!['rejected','withdrawn'].includes(p.registration_status));
 },enabled:!!tournamentId&&teamIds.length>0,staleTime:30000});
 if(!teamIds.length)return null;
 if(query.isLoading)return <p className="p-4 text-sm text-white/60" role="status">Loading registered squads...</p>;
 if(query.isError)return <p className="p-4 text-sm text-white/60" role="alert">Registered squads could not load. <button className="min-h-11 underline" onClick={()=>query.refetch()}>Try again</button></p>;
 return <section className="mt-6"><h2 className="text-lg font-bold text-white">Registered tournament squads</h2><p className="mb-4 mt-1 text-sm text-white/50">These are registered players. Match selections appear above when submitted.</p><div className="grid gap-4 sm:grid-cols-2">{["home","away"].map(side=>{
  const teamId=match[`${side}_team_id`];if(!teamId)return null;
  const rows=dedupe((query.data||[]).filter(p=>String(p.team_id)===String(teamId)));
  return <div key={side} className="min-w-0 rounded-2xl border border-white/10 bg-[#161B22] p-4"><h3 className="mb-3 font-bold text-white">{match[`${side}_team_name`]} <span className="text-sm font-normal text-white/50">({rows.length})</span></h3>{rows.length?rows.map(p=><Row key={p.id} p={p}/>):<p className="text-sm text-white/50">Squad has not been supplied yet.</p>}</div>;
 })}</div></section>;
}
export default function MatchLineupTab({match,tournamentId,isOrganizer}){
 const {data:lineups=[]}=useQuery({queryKey:["match-lineups",match?.id],queryFn:()=>skor.entities.MatchLineup.filter({match_id:match.id}).catch(()=>[]),enabled:!!match?.id,refetchInterval:["live","half time","halftime","half-time"].includes(String(match?.status||"").toLowerCase())?15000:false});
 const {data:rawPlayers=[]}=useQuery({queryKey:["match-lineup-players",match?.id],queryFn:()=>skor.entities.MatchLineupPlayer.filter({match_id:match.id},"order_index",160).catch(()=>[]),enabled:!!match?.id,refetchInterval:["live","half time","halftime","half-time"].includes(String(match?.status||"").toLowerCase())?15000:false});
 // Rolling substitutions: after full time each player shows total minutes and spells (from the stints the server keeps).
 const fullTime=/completed|finished|^ft$|full.?time|ended/i.test(String(match?.status||""));
 const {data:stints=[]}=useQuery({queryKey:["public-match-stints",match?.id],enabled:!!match?.id,staleTime:60000,queryFn:async()=>{const {data,error}=await supabase.from("match_player_stints").select("player_id,player_name,team_id,role,on_second,off_second,ended_by,continues_previous").eq("match_id",match.id);if(error)return [];return data||[];}});
 const rolling=stints.length>0;
 const playTime=React.useMemo(()=>(rolling&&fullTime?stintTotals(stints,0):null),[rolling,fullTime,stints]);
 const timeOf=p=>playTime?.get(String(p.tournament_player_id||""))||null;
 const lineupPlayers=React.useMemo(()=>{
  const canonical=new Set(rawPlayers.map(p=>`${p.team_id}:${norm(p.display_name)}`));
  const legacy=lineups.filter(p=>p.player_name&&!canonical.has(`${p.team_id}:${norm(p.player_name)}`)).map(p=>({
   ...p,display_name:p.player_name,is_starting:p.is_starter===true,is_substitute:p.is_starter===false,
   is_goalkeeper:/^(gk|goalkeeper)$/i.test(p.position||""),order_index:p.is_starter===false?100:0,
  }));
  return dedupe([...rawPlayers,...legacy]);
 },[rawPlayers,lineups]);
 const renderTeam=side=>{
  const teamId=side==="home"?match.home_team_id:match.away_team_id, teamName=side==="home"?match.home_team_name:match.away_team_name;
  const lineup=lineups.find(l=>String(l.team_id)===String(teamId));
  const players=lineupPlayers.filter(p=>String(p.team_id)===String(teamId));
  const hasStarterFlags=players.some(p=>p.is_starting===true);
  const starters=hasStarterFlags?players.filter(p=>p.is_starting):[];
  const subs=hasStarterFlags?players.filter(p=>!p.is_starting||p.is_substitute):[];
  if(!lineup&&!players.length)return <div className="px-4 py-8 text-center text-[13px] text-white/30">Lineup not announced</div>;
  return <div><div className="mb-3 flex items-center justify-between"><p className="text-lg text-white" style={{fontFamily:"Bebas Neue,sans-serif"}}>{teamName}</p><div className="flex items-center gap-2">{lineup?.formation&&<span className="rounded-full border border-[#BFFE00]/20 bg-[#BFFE00]/10 px-2.5 py-1 text-[11px] font-bold text-[#BFFE00]">{lineup.formation}</span>}{players.length>0&&<LineupShareButton match={match} teamId={teamId} players={players} label="Share" className="!min-h-8 !px-2.5 !text-[11px]"/>}</div></div>
   {!hasStarterFlags&&players.length>0&&<><div className="mb-2 flex items-center justify-between"><p className="text-[9px] font-extrabold uppercase tracking-[.12em] text-white/30">Match squad</p><span className="text-[10px] text-white/30">Starting XI not supplied</span></div>{players.map(p=><Row key={p.id||`${p.display_name}-${p.jersey_number}`} p={p}/>)}</>}
   {starters.length>0&&<><p className="mb-1.5 text-[9px] font-extrabold uppercase tracking-[.12em] text-white/30">{starters.length===11?"Starting XI":`Starting ${starters.length}`}</p>{starters.map(p=><Row key={p.id||`${p.display_name}-${p.jersey_number}`} p={p} time={timeOf(p)} fullTime={fullTime}/>)}</>}
   {subs.length>0&&<><p className="mb-1.5 mt-3 text-[9px] font-extrabold uppercase tracking-[.12em] text-white/30">{rolling?"Bench":"Substitutes"}</p>{subs.map(p=><Row key={p.id||`${p.display_name}-${p.jersey_number}`} p={p} muted time={timeOf(p)} fullTime={fullTime}/>)}</>}
   {playTime&&<p className="mt-2 text-[10px] text-white/35">Rolling substitutions: minutes on the pitch and each spell.</p>}
  </div>;
 };
 return <>{isOrganizer&&<MatchStartListDownload matchId={match.id}/>}
 {!lineups.length&&!lineupPlayers.length?<div className="px-4 py-8 text-center"><p className="mb-2 text-[22px] text-white" style={{fontFamily:"Bebas Neue,sans-serif"}}>Lineups not published yet</p><p className="text-[13px] text-white/40">{isOrganizer?"Teams can submit lineups from the pre-match screen.":"Check back closer to kickoff."}</p></div>:<div className="grid gap-4 sm:grid-cols-2"><div className="min-w-0 rounded-2xl border border-white/[.08] bg-[#161B22] p-4">{renderTeam("home")}</div><div className="min-w-0 rounded-2xl border border-white/[.08] bg-[#161B22] p-4">{renderTeam("away")}</div></div>}<RegisteredMatchSquads match={match} tournamentId={tournamentId||match.tournament_id}/></>;
}
