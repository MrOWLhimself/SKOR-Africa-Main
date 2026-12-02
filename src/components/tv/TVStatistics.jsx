import { Link } from "react-router-dom";
import { publicPlayerPath } from "@/lib/publicEntityRoutes";
import React, { useMemo } from "react";
import { ShieldCheck, Swords, Goal, Trophy, Flame, Sparkles, AlertTriangle, Activity } from "lucide-react";
import SkorProfileImage from '@/components/ui/SkorProfileImage';

const n = (v) => Number(v || 0);
const norm = (v) => String(v || "").trim().toLowerCase();
const isDone = (m) => ["completed", "finished", "ended", "full time", "full-time", "ft", "closed"].includes(norm(m?.status));

export default function TVStatistics({ matches = [], teams = [], players = [], tournament }) {
  const teamMap = useMemo(() => new Map(teams.map(t => [t.id, t])), [teams]);
  const stats = useMemo(() => {
    const rows = new Map(teams.map(t => [t.id, { team: t, played: 0, gf: 0, ga: 0, wins: 0, draws: 0, losses: 0, cleanSheets: 0, cards: 0 }]));
    const completed = matches.filter(isDone);
    completed.forEach(m => {
      const hs = n(m.home_score), as = n(m.away_score);
      const home = rows.get(m.home_team_id) || { team: { id: m.home_team_id, name: m.home_team_name }, played:0,gf:0,ga:0,wins:0,draws:0,losses:0,cleanSheets:0,cards:0 };
      const away = rows.get(m.away_team_id) || { team: { id: m.away_team_id, name: m.away_team_name }, played:0,gf:0,ga:0,wins:0,draws:0,losses:0,cleanSheets:0,cards:0 };
      home.played++; away.played++; home.gf += hs; home.ga += as; away.gf += as; away.ga += hs;
      if (as === 0) home.cleanSheets++; if (hs === 0) away.cleanSheets++;
      if (hs > as) { home.wins++; away.losses++; } else if (as > hs) { away.wins++; home.losses++; } else { home.draws++; away.draws++; }
      rows.set(m.home_team_id, home); rows.set(m.away_team_id, away);
    });
    players.forEach(p => {
      const row = rows.get(p.team_id); if (row) row.cards += n(p.yellow_cards) + n(p.red_cards);
    });
    const arr = [...rows.values()].filter(r => r.played > 0);
    const byAttack = [...arr].sort((a,b)=>b.gf-a.gf || a.played-b.played);
    const byDefence = [...arr].sort((a,b)=>a.ga-b.ga || b.cleanSheets-a.cleanSheets);
    const byCleanSheets = [...arr].sort((a,b)=>b.cleanSheets-a.cleanSheets || a.ga-b.ga);
    const byDiscipline = [...arr].sort((a,b)=>a.cards-b.cards || a.played-b.played);
    const highestScoring = [...completed].sort((a,b)=>(n(b.home_score)+n(b.away_score))-(n(a.home_score)+n(a.away_score)))[0];
    const biggestWin = [...completed].sort((a,b)=>Math.abs(n(b.home_score)-n(b.away_score))-Math.abs(n(a.home_score)-n(a.away_score)))[0];
    const goals = completed.reduce((sum,m)=>sum+n(m.home_score)+n(m.away_score),0);
    return { completed, arr, byAttack, byDefence, byCleanSheets, byDiscipline, highestScoring, biggestWin, goals };
  }, [matches, teams, players]);

  const topScorers = [...players].filter(p=>n(p.goals)>0).sort((a,b)=>n(b.goals)-n(a.goals)).slice(0,5);
  const topAssists = [...players].filter(p=>n(p.assists)>0).sort((a,b)=>n(b.assists)-n(a.assists)).slice(0,5);
  const bestPlayers = [...players].filter(p=>n(p.avg_rating)>0).sort((a,b)=>n(b.avg_rating)-n(a.avg_rating)||n(b.rating_count)-n(a.rating_count)).slice(0,6);
  const goalkeepers = [...players].filter(p=>["gk","goalkeeper","keeper"].includes(norm(p.position))).sort((a,b)=>n(b.clean_sheets)-n(a.clean_sheets)||n(b.goalkeeper_saves)-n(a.goalkeeper_saves)).slice(0,6);
  const penaltyLeaders = [...players].filter(p=>n(p.penalties_scored)+n(p.penalties_missed)>0).sort((a,b)=>n(b.penalties_scored)-n(a.penalties_scored)).slice(0,6);
  const totalCards = players.reduce((s,p)=>s+n(p.yellow_cards)+n(p.red_cards),0);
  const totalRed = players.reduce((s,p)=>s+n(p.red_cards),0);
  const avgGoals = stats.completed.length ? (stats.goals / stats.completed.length).toFixed(2) : "0.00";

  const leader = (list, metric, fallback="—") => list?.[0] ? { name: list[0].team?.name || fallback, value: metric(list[0]) } : { name: fallback, value: 0 };
  const attack = leader(stats.byAttack, r=>r.gf);
  const defence = leader(stats.byDefence, r=>r.ga);
  const clean = leader(stats.byCleanSheets, r=>r.cleanSheets);
  const fair = leader(stats.byDiscipline, r=>r.cards);

  return <div className="space-y-6">
    <div className="rounded-3xl overflow-hidden border" style={{borderColor:"rgba(191,254,0,.18)",background:"linear-gradient(135deg,rgba(191,254,0,.10),rgba(22,27,34,.95) 42%)"}}>
      <div className="p-5 sm:p-6">
        <p className="text-[10px] font-black tracking-[.22em] text-[#BFFE00] uppercase">Tournament Intelligence</p>
        <h2 className="font-heading text-3xl sm:text-4xl mt-1">STATISTICS CENTRE</h2>
        <p className="text-sm mt-2 max-w-2xl" style={{color:"rgba(255,255,255,.48)"}}>A football-first snapshot of {tournament?.name || "this competition"}: attack, defence, discipline, leaders and match records.</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 border-t" style={{borderColor:"rgba(255,255,255,.06)"}}>
        {[[Activity,"Matches",stats.completed.length],[Goal,"Goals",stats.goals],[Flame,"Goals / Match",avgGoals],[AlertTriangle,"Red Cards",totalRed]].map(([Icon,label,value],i)=><div key={label} className="p-4 border-r last:border-r-0" style={{borderColor:"rgba(255,255,255,.06)"}}><Icon className="w-4 h-4 text-[#BFFE00] mb-2"/><p className="font-heading text-2xl">{value}</p><p className="text-[10px] uppercase tracking-widest" style={{color:"rgba(255,255,255,.35)"}}>{label}</p></div>)}
      </div>
    </div>

    <div className="grid sm:grid-cols-2 gap-3">
      <StatLeader icon={Swords} label="Best Attack" name={attack.name} value={`${attack.value} goals`} />
      <StatLeader icon={ShieldCheck} label="Best Defence" name={defence.name} value={`${defence.value} conceded`} />
      <StatLeader icon={Sparkles} label="Most Clean Sheets" name={clean.name} value={`${clean.value} clean sheets`} />
      <StatLeader icon={Trophy} label="Fair Play Lead" name={fair.name} value={`${fair.value} cards`} />
    </div>

    <div className="grid lg:grid-cols-2 gap-4">
      <TeamRanking title="ATTACK RANKING" rows={stats.byAttack.slice(0,8)} value={r=>r.gf} suffix="GF" />
      <TeamRanking title="DEFENCE RANKING" rows={stats.byDefence.slice(0,8)} value={r=>r.ga} suffix="GA" lowerBetter />
    </div>

    <div className="grid lg:grid-cols-2 gap-4">
      <PlayerRanking title="GOLDEN BOOT RACE" rows={topScorers} teams={teamMap} metric="goals" />
      <PlayerRanking title="ASSIST LEADERS" rows={topAssists} teams={teamMap} metric="assists" />
      <PlayerRanking title="BEST PLAYERS" rows={bestPlayers} teams={teamMap} metric="avg_rating" />
      <GoalkeeperRanking rows={goalkeepers} teams={teamMap} />
      <PenaltyRanking rows={penaltyLeaders} teams={teamMap} />
    </div>

    <div className="grid sm:grid-cols-2 gap-4">
      <MatchRecord title="Highest Scoring Match" match={stats.highestScoring} />
      <MatchRecord title="Biggest Win" match={stats.biggestWin} />
    </div>

    <div className="rounded-2xl border p-4 flex items-center justify-between" style={{borderColor:"rgba(255,255,255,.07)",background:"#161B22"}}>
      <div><p className="text-xs font-black uppercase tracking-widest text-white/45">Discipline Snapshot</p><p className="font-heading text-2xl mt-1">{totalCards} TOTAL CARDS</p></div>
      <div className="text-right text-sm text-white/50"><p>{players.reduce((s,p)=>s+n(p.yellow_cards),0)} yellow</p><p>{totalRed} red</p></div>
    </div>
  </div>;
}

function StatLeader({icon:Icon,label,name,value}) { return <div className="rounded-2xl border p-4" style={{borderColor:"rgba(255,255,255,.07)",background:"#161B22"}}><div className="flex items-center justify-between"><Icon className="w-5 h-5 text-[#BFFE00]"/><span className="text-[10px] uppercase tracking-widest text-white/30">{label}</span></div><p className="font-heading text-2xl mt-5 truncate">{name}</p><p className="text-sm text-[#BFFE00] mt-1">{value}</p></div> }
function TeamRanking({title,rows,value,suffix}) { return <div className="rounded-2xl border overflow-hidden" style={{borderColor:"rgba(255,255,255,.07)",background:"#161B22"}}><div className="px-4 py-3 border-b" style={{borderColor:"rgba(255,255,255,.06)"}}><p className="font-heading text-xl">{title}</p></div>{rows.map((r,i)=><div key={r.team?.id || i} className="flex items-center gap-3 px-4 py-3 border-b last:border-0" style={{borderColor:"rgba(255,255,255,.04)"}}><span className="w-5 font-heading text-white/35">{i+1}</span><div className="w-8 h-8 rounded-full overflow-hidden bg-white/5 flex items-center justify-center">{r.team?.logo_url?<img src={r.team.logo_url} alt="" className="w-full h-full object-cover"/>:<span className="text-xs">⚽</span>}</div><span className="flex-1 text-sm font-semibold truncate">{r.team?.name}</span><span className="font-heading text-xl text-[#BFFE00]">{value(r)} <small className="text-[9px] text-white/30">{suffix}</small></span></div>)}</div> }
function PlayerRanking({title,rows,teams,metric}) { return <div className="rounded-2xl border overflow-hidden" style={{borderColor:"rgba(255,255,255,.07)",background:"#161B22"}}><div className="px-4 py-3 border-b" style={{borderColor:"rgba(255,255,255,.06)"}}><p className="font-heading text-xl">{title}</p></div>{rows.length?rows.map((p,i)=><div key={p.id || `${p.display_name}-${i}`} className="flex items-center gap-3 px-4 py-3 border-b last:border-0" style={{borderColor:"rgba(255,255,255,.04)"}}><span className="w-5 font-heading text-white/35">{i+1}</span><div className="w-8 h-8 rounded-full overflow-hidden bg-white/5 flex items-center justify-center"><SkorProfileImage src={p.photo_url} alt={p.display_name||"Player"} className="w-full h-full object-cover bg-white"/></div><div className="flex-1 min-w-0">{publicPlayerPath(p)?<Link to={publicPlayerPath(p)} className="block text-sm font-semibold truncate hover:underline">{p.display_name}</Link>:<p className="text-sm font-semibold truncate">{p.display_name}</p>}<p className="text-[10px] text-white/35 truncate">{teams.get(p.team_id)?.name || "Player"}</p></div><span className="font-heading text-xl text-[#BFFE00]">{n(p[metric])}</span></div>):<p className="p-6 text-sm text-white/35">No data yet.</p>}</div> }
function MatchRecord({title,match}) { if(!match) return <div className="rounded-2xl border p-5 text-white/35" style={{borderColor:"rgba(255,255,255,.07)",background:"#161B22"}}>No match record yet.</div>; return <div className="rounded-2xl border p-5" style={{borderColor:"rgba(255,255,255,.07)",background:"#161B22"}}><p className="text-[10px] font-black uppercase tracking-widest text-[#BFFE00]">{title}</p><div className="flex items-end justify-between gap-4 mt-4"><div className="min-w-0"><p className="text-sm font-semibold truncate">{match.home_team_name}</p><p className="text-sm font-semibold truncate mt-1">{match.away_team_name}</p></div><p className="font-heading text-4xl shrink-0">{n(match.home_score)} : {n(match.away_score)}</p></div></div> }

function GoalkeeperRanking({rows,teams}) { return <div className="rounded-2xl border overflow-hidden" style={{borderColor:"rgba(255,255,255,.07)",background:"#161B22"}}><div className="px-4 py-3 border-b" style={{borderColor:"rgba(255,255,255,.06)"}}><p className="font-heading text-xl">GOALKEEPER RANKING</p></div>{rows.length?rows.map((p,i)=><div key={p.id} className="grid grid-cols-[24px_1fr_auto] gap-3 px-4 py-3 border-b last:border-0" style={{borderColor:"rgba(255,255,255,.04)"}}><span className="font-heading text-white/35">{i+1}</span><div>{publicPlayerPath(p)?<Link to={publicPlayerPath(p)} className="text-sm font-semibold hover:underline">{p.display_name}</Link>:<p className="text-sm font-semibold">{p.display_name}</p>}<p className="text-[10px] text-white/35">{teams.get(p.team_id)?.name||'Goalkeeper'}</p></div><div className="text-right"><p className="font-heading text-xl text-[#BFFE00]">{n(p.clean_sheets)} CS</p><p className="text-[10px] text-white/35">{n(p.goalkeeper_saves)} saves</p></div></div>):<p className="p-6 text-sm text-white/35">No goalkeeper data yet.</p>}</div> }
function PenaltyRanking({rows,teams}) { return <div className="rounded-2xl border overflow-hidden" style={{borderColor:"rgba(255,255,255,.07)",background:"#161B22"}}><div className="px-4 py-3 border-b" style={{borderColor:"rgba(255,255,255,.06)"}}><p className="font-heading text-xl">PENALTY STATS</p></div>{rows.length?rows.map((p,i)=><div key={p.id} className="flex items-center gap-3 px-4 py-3 border-b last:border-0" style={{borderColor:"rgba(255,255,255,.04)"}}><span className="w-5 font-heading text-white/35">{i+1}</span><div className="flex-1">{publicPlayerPath(p)?<Link to={publicPlayerPath(p)} className="text-sm font-semibold hover:underline">{p.display_name}</Link>:<p className="text-sm font-semibold">{p.display_name}</p>}<p className="text-[10px] text-white/35">{teams.get(p.team_id)?.name||'Player'}</p></div><p className="font-heading text-xl text-[#BFFE00]">{n(p.penalties_scored)}/{n(p.penalties_scored)+n(p.penalties_missed)}</p></div>):<p className="p-6 text-sm text-white/35">No penalty data yet.</p>}</div> }
