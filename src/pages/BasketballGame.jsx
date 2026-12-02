import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import BasketballBoxScore from "@/components/matchday/BasketballBoxScore";
import PeriodScoreTable from "@/components/matchday/PeriodScoreTable";
import SportScoreEntry from "@/components/matchday/SportScoreEntry";
import BasketballLiveScorer from "@/components/matchday/BasketballLiveScorer";
import EntityLink from "@/components/navigation/EntityLink";
import PublicBasketballBox from "@/components/basketball/PublicBasketballBox";
import { canScoreMatch } from "@/hooks/useCanScoreMatch";
import { Link } from "react-router-dom";
import { BarChart3 } from "lucide-react";

export default function BasketballGame() {
  const id = new URLSearchParams(window.location.search).get("id"); const manage = new URLSearchParams(window.location.search).get("manage") === "1";
  const { user } = useAuth(); const qc = useQueryClient(); const [selected, setSelected] = useState({}); const [clock,setClock]=useState(600); const [shotClock,setShotClock]=useState(24); const [hasConsole,setHasConsole]=useState(false);
  const { data: match } = useQuery({ queryKey:["basketball-game",id], queryFn:()=>skor.entities.Match.get(id), enabled:!!id, refetchInterval:5000 });
  const { data: tournament } = useQuery({ queryKey:["basketball-game-tournament",match?.tournament_id], queryFn:()=>skor.entities.Tournament.get(match.tournament_id), enabled:!!match?.tournament_id });
  const { data: players=[] } = useQuery({ queryKey:["basketball-game-players",match?.tournament_id], queryFn:()=>skor.entities.TournamentPlayer.filter({tournament_id:match.tournament_id},"display_name",500), enabled:!!match?.tournament_id });
  const { data: events=[] } = useQuery({ queryKey:["basketball-game-events",id], queryFn:()=>skor.entities.BasketballEvent.filter({match_id:id},"-created_at",300), enabled:!!id, refetchInterval:5000 });
  const { data: states=[] } = useQuery({ queryKey:["basketball-game-state",id], queryFn:()=>skor.entities.BasketballMatch.filter({match_id:id}), enabled:!!id, refetchInterval:5000 });
  const { data: canScore=false } = useQuery({ queryKey:["can-score-match",id,user?.id,match?.tournament_id], queryFn:()=>canScoreMatch({id,tournament_id:match?.tournament_id,waug_event_id:match?.waug_event_id}), enabled:!!id&&!!user&&!!match, staleTime:300000 });
  const state=states[0]; const canManage=manage && user && (user.id===tournament?.created_by || ["admin","super_admin"].includes(user.role));
  const rosters=useMemo(()=>({home:players.filter(p=>p.team_id===match?.home_team_id),away:players.filter(p=>p.team_id===match?.away_team_id)}),[players,match]);
  const refresh=()=>{qc.invalidateQueries({queryKey:["basketball-game",id]});qc.invalidateQueries({queryKey:["basketball-game-events",id]});qc.invalidateQueries({queryKey:["basketball-game-state",id]});};
  const eventMutation=useMutation({mutationFn:payload=>skor.functions.invoke("recordBasketballEvent",payload),onSuccess:refresh,onError:e=>toast.error(e.message||"Could not record event")});
  const actionMutation=useMutation({mutationFn:payload=>skor.functions.invoke("basketballGameAction",payload),onSuccess:refresh,onError:e=>toast.error(e.message||"Game action failed")});
  const deleteMutation=useMutation({mutationFn:eventId=>skor.functions.invoke("deleteBasketballEvent",{event_id:eventId}),onSuccess:refresh,onError:e=>toast.error(e.message||"Could not remove event")});
  useEffect(()=>{if(state){setClock(Number(state.game_clock_seconds||0));setShotClock(Number(state.shot_clock_remaining_seconds??24));}},[state?.game_clock_seconds,state?.shot_clock_remaining_seconds]);
  if(!match)return <div className="min-h-[60vh] grid place-items-center">Loading game...</div>;
  const quarter=state?.current_quarter||1;
  const record=(side,type,points=0)=>{const player=rosters[side].find(p=>p.id===selected[side]);if(!player&&type!=="team_score")return toast.error("Select a player first");eventMutation.mutate({match_id:id,team_id:side==="home"?match.home_team_id:match.away_team_id,team_name:side==="home"?match.home_team_name:match.away_team_name,player_id:player?.profile_id||player?.id,player_name:player?.display_name,event_type:type,points,quarter});};
  return <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
    <p className="text-xs uppercase tracking-widest text-primary font-bold"><EntityLink type="competition" id={tournament?.competition_id} slug={tournament?.competition_slug} tournamentId={tournament?.id} name={tournament?.name}>{tournament?.name}</EntityLink> · {match.status === "Completed" ? "Final" : `Q${quarter}`}</p>
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 bg-card border border-border rounded-2xl p-6 text-center"><div><p className="font-semibold">{match.home_team_name}</p><p className="font-heading text-6xl">{match.home_score||0}</p></div><div className="text-muted-foreground">{match.status}</div><div><p className="font-semibold">{match.away_team_name}</p><p className="font-heading text-6xl">{match.away_score||0}</p></div></div>
    {canManage&&<div className="space-y-4">{["home","away"].map(side=><div key={side} className="bg-card border border-border rounded-xl p-4"><p className="font-semibold mb-3">{side==="home"?match.home_team_name:match.away_team_name}</p><Select value={selected[side]||""} onValueChange={v=>setSelected(p=>({...p,[side]:v}))}><SelectTrigger><SelectValue placeholder="Select player"/></SelectTrigger><SelectContent>{rosters[side].map(p=><SelectItem key={p.id} value={p.id}>{p.jersey_number?`#${p.jersey_number} `:""}{p.display_name}</SelectItem>)}</SelectContent></Select><div className="flex flex-wrap gap-2 mt-3"><Button onClick={()=>record(side,"free_throw_made",1)}>+1 FT</Button><Button onClick={()=>record(side,"two_point_made",2)}>+2</Button><Button onClick={()=>record(side,"three_point_made",3)}>+3</Button>{[["Assist","assist"],["O Reb","rebound_offensive"],["D Reb","rebound_defensive"],["Steal","steal"],["Block","block"],["Turnover","turnover"],["Foul","foul"]].map(([label,type])=><Button key={type} variant="outline" onClick={()=>record(side,type)}>{label}</Button>)}</div></div>)}
      <div className="rounded-xl border border-border bg-card p-4"><p className="font-semibold mb-3">Game clock</p><div className="flex flex-wrap gap-2 items-center"><input type="number" min="0" value={clock} onChange={e=>setClock(Number(e.target.value))} className="h-10 w-28 rounded-md bg-secondary px-3" aria-label="Game clock seconds"/><span className="text-xs text-muted-foreground">seconds</span><input type="number" min="0" value={shotClock} onChange={e=>setShotClock(Number(e.target.value))} className="h-10 w-24 rounded-md bg-secondary px-3" aria-label="Shot clock seconds"/><span className="text-xs text-muted-foreground">shot clock</span><Button variant="outline" onClick={()=>actionMutation.mutate({match_id:id,action:"set_clock",game_clock_seconds:clock,shot_clock_remaining_seconds:shotClock})}>Save clocks</Button></div></div>
      <div className="flex flex-wrap gap-2"><Button onClick={()=>actionMutation.mutate({match_id:id,action:"start"})}>Start game</Button><Button variant="outline" onClick={()=>actionMutation.mutate({match_id:id,action:"next_quarter"})}>End quarter</Button><Button variant="outline" onClick={()=>actionMutation.mutate({match_id:id,action:"timeout",side:"home"})}>Home timeout</Button><Button variant="outline" onClick={()=>actionMutation.mutate({match_id:id,action:"timeout",side:"away"})}>Away timeout</Button><Button variant="destructive" onClick={()=>actionMutation.mutate({match_id:id,action:"complete"})}>Complete game</Button></div>
    </div>}
    {canScore && !match.waug_event_id && <Link to={`/match-desk/basketball/${encodeURIComponent(id)}`} className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-4"><span><span className="block text-[10px] font-black uppercase tracking-[.2em] text-primary">Match Desk · advanced</span><span className="block font-heading text-xl">Open the stat console</span><span className="block text-xs text-muted-foreground">Full FIBA box score: shots made and missed, rebounds, assists, steals, blocks, turnovers, fouls, substitutions, minutes, +/- and the game clock.</span></span><BarChart3 className="h-8 w-8 shrink-0 text-primary" /></Link>}
    {canScore && !match.waug_event_id && <details className="rounded-2xl border border-border p-3"><summary className="cursor-pointer text-sm font-bold">Quick scoring (+1 / +2 / +3 per team)</summary><div className="mt-3"><BasketballLiveScorer match={match} /></div></details>}
    {canScore && !match.waug_event_id && <details className="rounded-2xl border border-border p-3"><summary className="cursor-pointer text-sm font-bold">Enter quarter totals instead (from the score sheet)</summary><div className="mt-3"><SportScoreEntry match={match} sport="basketball" onSaved={refresh} /></div></details>}
    <PeriodScoreTable matchId={id} />
    <PublicBasketballBox matchId={id} onAvailable={setHasConsole} />
    {!hasConsole && <BasketballBoxScore match={match} />}
    {!hasConsole && <section><h2 className="font-heading text-2xl mb-3">Play by play</h2><div className="rounded-xl border border-border overflow-hidden">{events.map(e=><div key={e.id} className="p-3 border-b border-border last:border-0 flex justify-between gap-3"><span>Q{e.quarter} {e.player_name?<EntityLink type="player" id={e.player_id} name={e.player_name}>{e.player_name}</EntityLink>:(e.team_name||"Team")} · {String(e.event_type).replaceAll("_"," ")}</span><div className="flex items-center gap-2">{e.points>0&&<strong>+{e.points}</strong>}{canManage&&<Button size="sm" variant="ghost" onClick={()=>deleteMutation.mutate(e.id)}>Undo</Button>}</div></div>)}{!events.length&&<p className="p-4 text-muted-foreground">Possession-level events have not been supplied.</p>}</div></section>}
  </div>;
}
