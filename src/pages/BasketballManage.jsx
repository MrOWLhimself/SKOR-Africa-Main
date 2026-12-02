import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ExternalLink, Settings } from "lucide-react";
import { toast } from "sonner";

export default function BasketballManage() {
  const id = new URLSearchParams(window.location.search).get("id"); const navigate = useNavigate(); const qc=useQueryClient();
  const { data: tournament } = useQuery({ queryKey:["basketball-tournament",id], queryFn:()=>skor.entities.Tournament.get(id), enabled:!!id });
  const { data: teams=[] } = useQuery({ queryKey:["basketball-teams",id], queryFn:()=>skor.entities.Team.filter({tournament_id:id},"name",100), enabled:!!id });
  const { data: matches=[] } = useQuery({ queryKey:["basketball-fixtures",id], queryFn:()=>skor.entities.Match.filter({tournament_id:id},"match_date",200), enabled:!!id });
  const rebuild=useMutation({mutationFn:()=>skor.functions.invoke("rebuildBasketballTournament",{tournament_id:id}),onSuccess:()=>{toast.success("Scores and standings rebuilt");qc.invalidateQueries();},onError:e=>toast.error(e.message||"Rebuild failed")});
  const close=useMutation({mutationFn:()=>skor.functions.invoke("closeSportTournament",{tournament_id:id}),onSuccess:result=>{toast.success("Basketball competition closed and published");qc.invalidateQueries();if(result?.data?.competition_id)navigate(`/hall-of-fame?competition=${result.data.competition_id}`);},onError:e=>toast.error(e.message||"Could not close competition")});
  if (!tournament) return <div className="min-h-[60vh] grid place-items-center">Loading basketball competition...</div>;
  return <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
    <button onClick={()=>navigate(-1)} className="flex items-center gap-2 text-sm text-muted-foreground"><ChevronLeft className="w-4 h-4"/>Back</button>
    <div className="flex justify-between gap-4 flex-wrap"><div><p className="text-xs text-primary font-bold uppercase tracking-widest">Basketball control room</p><h1 className="font-heading text-4xl">{tournament.name}</h1></div><div className="flex gap-2 flex-wrap"><Button variant="outline" onClick={()=>rebuild.mutate()} disabled={rebuild.isPending}>Rebuild statistics</Button><Button variant="destructive" onClick={()=>close.mutate()} disabled={close.isPending||tournament.status==="Completed"}>{tournament.status==="Completed"?"Competition closed":"Close competition"}</Button>{tournament.competition_id&&<Link to={`/hall-of-fame?competition=${tournament.competition_id}`}><Button variant="outline">Hall of Fame</Button></Link>}<Link to={`/settings?id=${id}`}><Button variant="outline"><Settings className="w-4 h-4 mr-2"/>Settings</Button></Link><Link to={`/basketball?id=${id}`}><Button><ExternalLink className="w-4 h-4 mr-2"/>Public page</Button></Link></div></div>
    <div className="grid md:grid-cols-3 gap-4">{[["Teams",teams.length],["Games",matches.length],["Completed",matches.filter(m=>m.status==="Completed").length]].map(([label,value])=><div key={label} className="bg-card border border-border rounded-xl p-5"><p className="font-heading text-3xl">{value}</p><p className="text-sm text-muted-foreground">{label}</p></div>)}</div>
    <section><div className="flex justify-between items-center mb-4"><h2 className="font-heading text-2xl">Game management</h2><Link to={`/settings?id=${id}`}><Button size="sm" variant="outline">Create fixtures</Button></Link></div><div className="space-y-3">{matches.map(match=><div key={match.id} className="rounded-xl bg-card border border-border p-4 flex items-center justify-between gap-4 flex-wrap"><div><p className="font-semibold">{match.home_team_name} vs {match.away_team_name}</p><p className="text-xs text-muted-foreground">{match.match_date || "Date TBC"} · {match.match_time || "Time TBC"} · {match.status}</p></div><Link to={`/basketball/game?id=${match.id}&manage=1`}><Button size="sm">Open scorekeeper</Button></Link></div>)}{!matches.length&&<p className="text-muted-foreground">Create fixtures in tournament settings, then return here to run each game.</p>}</div></section>
    <section><h2 className="font-heading text-2xl mb-4">Registered teams</h2><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{teams.map(team=><div key={team.id} className="rounded-xl bg-card border border-border p-4"><p className="font-semibold">{team.name}</p><p className="text-xs text-muted-foreground">{team.registration_status}</p></div>)}</div></section>
  </div>;
}
