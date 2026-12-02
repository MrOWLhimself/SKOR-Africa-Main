import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Users, Shield, UserPlus, AlertTriangle } from "lucide-react";

const Stat = ({ label, value, icon: Icon }) => <div className="rounded-xl border border-border/50 bg-card p-4"><div className="flex justify-between mb-2"><p className="text-xs uppercase text-muted-foreground">{label}</p>{Icon && <Icon className="w-4 h-4 text-primary" />}</div><p className="font-heading text-3xl">{Number(value || 0).toLocaleString()}</p></div>;

export default function AdminSquadHealth() {
  const { data: clubs = [] } = useQuery({ queryKey: ["squad-clubs"], queryFn: () => skor.entities.Club.list("-created_date", 1000).catch(() => []) });
  const { data: teamPlayers = [] } = useQuery({ queryKey: ["squad-teamplayers"], queryFn: () => skor.entities.TeamPlayer.list("-created_date", 3000).catch(() => []) });
  const { data: players = [] } = useQuery({ queryKey: ["squad-players"], queryFn: () => skor.entities.Player.list("-created_date", 3000).catch(() => []) });
  const { data: tournamentPlayers = [] } = useQuery({ queryKey: ["squad-tournamentplayers"], queryFn: () => skor.entities.TournamentPlayer.list("-created_date", 3000).catch(() => []) });

  const clubRows = useMemo(() => clubs.map((club) => {
    const squad = teamPlayers.filter((p) => p.club_id === club.id || p.team_id === club.id);
    const active = squad.filter((p) => !p.status || p.status === "active");
    const linked = squad.filter((p) => p.player_id);
    return { club, squad: squad.length, active: active.length, linked: linked.length, unlinked: squad.length - linked.length };
  }).sort((a, b) => b.squad - a.squad), [clubs, teamPlayers]);

  const unlinkedTournamentPlayers = tournamentPlayers.filter((p) => !p.player_id).length;

  return <div className="space-y-6">
    <div><h2 className="font-heading text-2xl flex items-center gap-2"><Users className="w-6 h-6 text-primary" /> Team / Club Squad System</h2><p className="text-sm text-muted-foreground">Monitor permanent club squads, linked player profiles, and old tournament-only players that still need migration.</p></div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Stat label="Clubs" value={clubs.length} icon={Shield} /><Stat label="Team Players" value={teamPlayers.length} icon={Users} /><Stat label="Player Profiles" value={players.length} icon={UserPlus} /><Stat label="Tournament-only Players" value={unlinkedTournamentPlayers} icon={AlertTriangle} /></div>
    <div className="rounded-xl border border-border/50 bg-card overflow-hidden"><div className="p-4 border-b border-border/50"><h3 className="font-heading text-xl">Club Squad Health</h3></div><table className="w-full text-sm"><thead className="bg-secondary text-muted-foreground"><tr><th className="p-3 text-left">Club</th><th className="p-3 text-right">Squad</th><th className="p-3 text-right">Active</th><th className="p-3 text-right">Linked Profiles</th><th className="p-3 text-right">Needs Link</th></tr></thead><tbody>{clubRows.map(({ club, squad, active, linked, unlinked }) => <tr key={club.id} className="border-t border-border/40"><td className="p-3 font-medium">{club.name || club.team_name || "Unnamed Club"}</td><td className="p-3 text-right">{squad}</td><td className="p-3 text-right">{active}</td><td className="p-3 text-right">{linked}</td><td className={`p-3 text-right ${unlinked ? "text-yellow-400" : ""}`}>{unlinked}</td></tr>)}{clubRows.length === 0 && <tr><td colSpan="5" className="p-8 text-center text-muted-foreground">No clubs found yet.</td></tr>}</tbody></table></div>
  </div>;
}
