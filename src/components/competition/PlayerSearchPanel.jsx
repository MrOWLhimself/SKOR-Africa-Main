import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { withPlayerContacts } from "@/lib/playerContacts";
import { Search, UserCheck } from "lucide-react";

export default function PlayerSearchPanel({ tournamentId, teams = [] }) {
  const [query, setQuery] = useState("");

  const teamMap = Object.fromEntries(teams.map(t => [t.id, t.name]));

  const { data: players = [], isLoading } = useQuery({
    queryKey: ["player-search", tournamentId],
    queryFn: async () => withPlayerContacts("tournament_players", await skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId }, "display_name", 500)),
    enabled: !!tournamentId,
    staleTime: 30000,
  });

  const filtered = query.trim().length < 2 ? [] : players.filter(p => {
    const q = query.toLowerCase();
    return (
      (p.display_name || "").toLowerCase().includes(q) ||
      String(p.jersey_number ?? "").includes(q) ||
      (teamMap[p.team_id] || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search player by name, shirt number or team..."
          className="w-full bg-secondary border border-border rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-primary/50"
        />
      </div>

      {query.trim().length >= 2 && (
        <div>
          {isLoading ? (
            <p className="text-sm text-muted-foreground py-4 text-center">Searching...</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No players found matching "{query}"</p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">{filtered.length} result{filtered.length !== 1 ? "s" : ""}</p>
              {filtered.map(p => (
                <div key={p.id} className="flex items-center gap-3 p-3 bg-card border border-border/50 rounded-xl">
                  <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center overflow-hidden shrink-0">
                    {p.photo_url ? (
                      <img src={p.photo_url} alt={p.display_name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-sm font-bold">{(p.display_name || "?")[0]}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm truncate">{p.display_name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {p.contact_on_file ? (p.player_phone || p.player_email || "Contact on file") : "No contact on file"} · {p.position || "Player"} {p.jersey_number ? `#${p.jersey_number}` : ""}
                    </p>
                    {p.team_id && <p className="text-xs text-primary mt-0.5">Team: {teamMap[p.team_id] || p.team_id}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="flex gap-3 text-center">
                      <div>
                        <p className="font-heading text-base leading-none">{p.goals || 0}</p>
                        <p className="text-[10px] text-muted-foreground">G</p>
                      </div>
                      <div>
                        <p className="font-heading text-base leading-none">{p.assists || 0}</p>
                        <p className="text-[10px] text-muted-foreground">A</p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {query.trim().length === 0 && (
        <div className="text-center py-8 text-muted-foreground">
          <UserCheck className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">Type at least 2 characters to search players in this tournament</p>
        </div>
      )}
    </div>
  );
}