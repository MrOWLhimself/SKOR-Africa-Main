import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Award, Medal, Star, Trophy } from "lucide-react";

const Card = ({ label, value, icon: Icon }) => <div className="rounded-xl border border-border/50 bg-card p-4"><div className="flex justify-between mb-2"><p className="text-xs uppercase text-muted-foreground">{label}</p>{Icon && <Icon className="w-4 h-4 text-primary" />}</div><p className="font-heading text-3xl">{Number(value || 0).toLocaleString()}</p></div>;

function nameOf(p) { return p.display_name || p.name || p.full_name || p.player_name || "Unknown"; }
function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }

export default function AdminRankingsHall() {
  const { data: players = [] } = useQuery({ queryKey: ["ranking-players"], queryFn: () => skor.entities.PlayerProfile.list("-career_goals", 3000).catch(() => []) });
  const { data: tournamentPlayers = [] } = useQuery({ queryKey: ["ranking-tournament-players"], queryFn: () => skor.entities.TournamentPlayer.list("-goals", 3000).catch(() => []) });
  const { data: clubs = [] } = useQuery({ queryKey: ["ranking-clubs"], queryFn: () => skor.entities.Club.list("-created_date", 1000).catch(() => []) });
  const { data: hof = [] } = useQuery({ queryKey: ["ranking-hof"], queryFn: () => skor.entities.CompetitionHallOfFame.list("-created_date", 1000).catch(() => []) });

  const playerRanking = useMemo(() => {
    const fromPermanent = players.map((p) => ({ id: p.id, name: nameOf(p), goals: num(p.career_goals), assists: num(p.career_assists), score: num(p.career_goals) * 5 + num(p.career_assists) * 3 + num(p.career_appearances || p.career_matches) }));
    const hasPermanentStats = fromPermanent.some((p) => p.score > 0);
    if (hasPermanentStats) return fromPermanent.sort((a, b) => b.score - a.score).slice(0, 20);
    return tournamentPlayers.reduce((acc, p) => {
      const key = p.player_id || p.id;
      if (!acc[key]) acc[key] = { id: key, name: nameOf(p), goals: 0, assists: 0, score: 0 };
      acc[key].goals += num(p.goals);
      acc[key].assists += num(p.assists);
      acc[key].score += num(p.goals) * 5 + num(p.assists) * 3;
      return acc;
    }, {});
  }, [players, tournamentPlayers]);

  const rankingRows = Array.isArray(playerRanking) ? playerRanking : Object.values(playerRanking).sort((a, b) => b.score - a.score).slice(0, 20);

  return <div className="space-y-6">
    <div><h2 className="font-heading text-2xl flex items-center gap-2"><Trophy className="w-6 h-6 text-primary" /> Rankings / Hall of Fame</h2><p className="text-sm text-muted-foreground">View all-time player rankings, club records, and Hall of Fame entries from Skôr data.</p></div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Card label="Players Ranked" value={rankingRows.length} icon={Medal} /><Card label="Clubs" value={clubs.length} icon={Trophy} /><Card label="Hall Records" value={hof.length} icon={Award} /><Card label="Top Score" value={rankingRows[0]?.score || 0} icon={Star} /></div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6"><div className="rounded-xl border border-border/50 bg-card overflow-hidden"><div className="p-4 border-b border-border/50"><h3 className="font-heading text-xl">All-Time Player Ranking</h3></div><table className="w-full text-sm"><thead className="bg-secondary text-muted-foreground"><tr><th className="p-3 text-left">#</th><th className="p-3 text-left">Player</th><th className="p-3 text-right">Goals</th><th className="p-3 text-right">Assists</th><th className="p-3 text-right">Score</th></tr></thead><tbody>{rankingRows.map((p, i) => <tr key={p.id} className="border-t border-border/40"><td className="p-3">{i + 1}</td><td className="p-3 font-medium">{p.name}</td><td className="p-3 text-right">{p.goals}</td><td className="p-3 text-right">{p.assists}</td><td className="p-3 text-right"><Badge>{p.score}</Badge></td></tr>)}{rankingRows.length === 0 && <tr><td colSpan="5" className="p-8 text-center text-muted-foreground">No ranking data yet.</td></tr>}</tbody></table></div><div className="rounded-xl border border-border/50 bg-card overflow-hidden"><div className="p-4 border-b border-border/50"><h3 className="font-heading text-xl">Recent Hall of Fame</h3></div><div className="p-4 space-y-2">{hof.slice(0, 12).map((r) => <div key={r.id} className="p-3 rounded-lg bg-secondary"><p className="font-semibold">{r.title || r.entity_name || r.notes || "Hall Record"}</p><p className="text-xs text-muted-foreground">{r.record_type || r.category || "record"}</p></div>)}{hof.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">No Hall of Fame records yet.</p>}</div></div></div>
  </div>;
}
