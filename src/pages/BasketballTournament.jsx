import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, ChevronLeft, Trophy, Users } from "lucide-react";

export default function BasketballTournament() {
  const id = new URLSearchParams(window.location.search).get("id");
  const navigate = useNavigate();
  const { data: tournament, isLoading } = useQuery({ queryKey: ["basketball-tournament", id], queryFn: () => skor.entities.Tournament.get(id), enabled: !!id });
  const { data: teams = [] } = useQuery({ queryKey: ["basketball-teams", id], queryFn: () => skor.entities.Team.filter({ tournament_id: id }, "name", 100), enabled: !!id });
  const { data: matches = [] } = useQuery({ queryKey: ["basketball-fixtures", id], queryFn: () => skor.entities.Match.filter({ tournament_id: id }, "match_date", 200), enabled: !!id, refetchInterval: 15000 });
  const { data: stats = [] } = useQuery({ queryKey: ["basketball-leaders", id], queryFn: () => skor.entities.BasketballPlayerStat.filter({ tournament_id: id }, "-points", 500), enabled: !!id });
  if (isLoading || !tournament) return <div className="min-h-[60vh] grid place-items-center"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>;
  const records = Object.values(matches.filter(m => m.status === "Completed" && m.home_score != null && m.away_score != null).reduce((acc,m) => {
    for (const side of ["home","away"]) { const other = side === "home" ? "away" : "home"; const key = m[`${side}_team_id`] || m[`${side}_team_name`]; if (!acc[key]) acc[key] = { id:key, name:m[`${side}_team_name`], played:0, won:0, lost:0, scored:0, allowed:0 }; const r=acc[key]; r.played++; r.won += Number(m[`${side}_score`] > m[`${other}_score`]); r.lost += Number(m[`${side}_score`] < m[`${other}_score`]); r.scored += Number(m[`${side}_score`]); r.allowed += Number(m[`${other}_score`]); } return acc;
  },{})).sort((a,b) => a.name.localeCompare(b.name));
  const leaders = Object.values(stats.filter(r => !r.did_not_play).reduce((acc, row) => {
    const key = row.player_id || `${row.player_name}-${row.team_id}`;
    if (!acc[key]) acc[key] = { ...row, points: 0, reb: 0, ast: 0 };
    acc[key].points += Number(row.points || 0); acc[key].reb += Number(row.reb || 0); acc[key].ast += Number(row.ast || 0);
    return acc;
  }, {})).sort((a, b) => b.points - a.points).slice(0, 10);
  return <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
    <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-sm text-muted-foreground"><ChevronLeft className="w-4 h-4" />Back</button>
    <section className="rounded-3xl border border-border bg-card overflow-hidden">
      {tournament.banner_url && <img src={tournament.banner_url} alt="" className="w-full h-44 object-cover" />}
      <div className="p-6"><p className="text-xs uppercase tracking-widest text-primary font-bold">Basketball competition</p><div className="flex justify-between gap-4 flex-wrap"><h1 className="font-heading text-4xl">{tournament.name}</h1><Badge>{tournament.status}</Badge></div>
      <div className="grid grid-cols-3 gap-3 mt-6">{[[Users,"Teams",teams.length],[Calendar,"Games",matches.length],[Trophy,"Completed",matches.filter(m=>m.status==="Completed").length]].map(([Icon,label,value])=><div key={label} className="rounded-xl bg-secondary p-4"><Icon className="w-4 h-4 text-primary"/><p className="font-heading text-2xl mt-2">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}</div></div>
    </section>
    <section><h2 className="font-heading text-2xl mb-4">Fixtures and results</h2><div className="space-y-3">{matches.length ? matches.map(match=><Link key={match.id} to={`/basketball/game?id=${match.id}`} className="block rounded-xl border border-border bg-card p-4 hover:border-primary/40"><div className="flex items-center justify-between gap-4"><div className="flex-1 text-right font-semibold">{match.home_team_name}</div><div className="font-heading text-2xl min-w-24 text-center">{match.status === "Scheduled" ? "VS" : `${match.home_score || 0} : ${match.away_score || 0}`}</div><div className="flex-1 font-semibold">{match.away_team_name}</div></div><p className="text-center text-xs text-muted-foreground mt-2">{match.round_name || "Game"} · {match.match_date || "Date TBC"} · {match.status}</p></Link>) : <p className="text-muted-foreground">No games have been scheduled.</p>}</div></section>
    <section><h2 className="font-heading text-2xl mb-4">Team records</h2><p className="text-sm text-muted-foreground mb-3">Results summary. Competition rankings await confirmed standings rules. PF is points for, PA is points against.</p><div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-sm"><thead className="bg-secondary"><tr>{["Team","P","W","L","PF","PA","DIFF"].map(label => <th key={label} className="p-3 text-left">{label}</th>)}</tr></thead><tbody>{records.map(r => <tr key={r.id} className="border-t border-border"><th className="p-3 text-left">{r.name}</th>{[r.played,r.won,r.lost,r.scored,r.allowed,r.scored-r.allowed].map((v,i) => <td key={i} className="p-3">{v}</td>)}</tr>)}</tbody></table>{!records.length && <p className="p-4 text-muted-foreground">No completed results yet.</p>}</div></section>
    <section><h2 className="font-heading text-2xl mb-4">Scoring leaders</h2><div className="rounded-xl border border-border overflow-hidden">{leaders.length ? leaders.map((p,i)=><div key={`${p.player_id}-${i}`} className="grid grid-cols-[32px_1fr_auto_auto_auto] gap-3 p-3 border-b border-border last:border-0 items-center"><span>{i+1}</span><div><p className="font-semibold">{p.player_name || "Unlisted player"}</p><p className="text-xs text-muted-foreground">{p.team_name}</p></div><span>{p.points} PTS</span><span>{p.reb} REB</span><span>{p.ast} AST</span></div>) : <p className="p-5 text-muted-foreground">Player statistics will appear after the first game.</p>}</div></section>
    <div className="flex gap-2 flex-wrap">{tournament.registration_open === true && <Link to={`/tournament/register?id=${id}`}><Button>Register a team</Button></Link>}{tournament.competition_id&&<Link to={`/hall-of-fame?competition=${tournament.competition_id}`}><Button variant="outline">Hall of Fame</Button></Link>}</div>
  </div>;
}
