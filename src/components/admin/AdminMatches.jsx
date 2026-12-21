import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Trash2 } from "lucide-react";
import { toast } from "sonner";

const STATUS_COLORS = {
  Scheduled: "bg-muted text-muted-foreground",
  Live: "bg-red-500/20 text-red-400",
  Completed: "bg-green-500/20 text-green-400",
};

export default function AdminMatches() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const queryClient = useQueryClient();

  const { data: matches = [], isLoading } = useQuery({
    queryKey: ["admin-matches"],
    queryFn: () => skor.entities.Match.list("-created_date", 500),
  });

  const { data: tournaments = [] } = useQuery({
    queryKey: ["admin-tournaments"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 200),
  });

  const tournamentMap = Object.fromEntries(tournaments.map(t => [t.id, t.name]));

  const handleDelete = async (id) => {
    const match = matches.find((m) => m.id === id);
    const played = ["completed", "finished", "live"].includes(String(match?.status || "").toLowerCase()) || match?.home_score != null;
    if (played) {
      // Published results are never removed from here: they feed standings, player records and awards.
      toast.error("This match has a result. Use Data repair to correct it (every change is logged).");
      return;
    }
    if (!confirm("Delete this unplayed match?")) return;
    try {
      await skor.entities.Match.delete(id);
      queryClient.invalidateQueries({ queryKey: ["admin-matches"] });
      toast.success("Match deleted");
    } catch (e) {
      toast.error(e?.message || "Could not delete the match");
    }
  };

  const filtered = matches.filter(m => {
    const matchesSearch =
      m.home_team_name?.toLowerCase().includes(search.toLowerCase()) ||
      m.away_team_name?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "All" || m.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const completedMatches = filtered.filter(m => m.status === "Completed");
  const totalGoals = completedMatches.reduce((s, m) => s + (m.home_score || 0) + (m.away_score || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search teams..." className="pl-9 bg-secondary" />
        </div>
        <div className="flex gap-2 flex-wrap">
          {["All", "Scheduled", "Live", "Completed"].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
            >{s}</button>
          ))}
        </div>
      </div>

      <div className="flex gap-4 text-xs text-muted-foreground">
        <span>{filtered.length} matches</span>
        {completedMatches.length > 0 && <span>• {totalGoals} total goals in view</span>}
      </div>

      <div className="rounded-xl border border-border/50 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Match</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Tournament</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Round</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Score</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {isLoading ? (
                <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">No matches found.</td></tr>
              ) : filtered.map(m => (
                <tr key={m.id} className="hover:bg-secondary/20 transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-medium text-sm">{m.home_team_name} vs {m.away_team_name}</p>
                    {m.match_date && <p className="text-xs text-muted-foreground">{m.match_date}{m.match_time ? ` · ${m.match_time}` : ""}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{tournamentMap[m.tournament_id] || "—"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{m.round_name || `Round ${m.round_number || "?"}`}</td>
                  <td className="px-4 py-3">
                    {m.status === "Completed"
                      ? <span className="font-heading text-lg">{m.home_score} : {m.away_score}</span>
                      : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge className={`${STATUS_COLORS[m.status] || ""} text-xs`}>{m.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(m.id)}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}