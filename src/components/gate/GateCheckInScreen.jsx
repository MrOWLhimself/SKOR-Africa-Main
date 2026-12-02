import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Check } from "lucide-react";
import { toast } from "sonner";

export default function GateCheckInScreen({ matchId, tournamentId, teamId }) {
  const qc = useQueryClient();
  const [manualSearch, setManualSearch] = useState("");
  const [selectedPlayer, setSelectedPlayer] = useState(null);

  const { data: squad = [] } = useQuery({
    queryKey: ["match-squad", matchId, teamId],
    queryFn: () => skor.entities.MatchSquad.filter({ match_id: matchId, team_id: teamId }),
    enabled: !!matchId && !!teamId,
  });

  const { data: checkIns = [] } = useQuery({
    queryKey: ["gate-checkins", matchId, teamId],
    queryFn: () => skor.entities.GateCheckIn.filter({ match_id: matchId, team_id: teamId }),
    enabled: !!matchId && !!teamId,
  });

  const checkInMutation = useMutation({
    mutationFn: (data) => skor.entities.GateCheckIn.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gate-checkins"] });
      toast.success("Player checked in!");
      setSelectedPlayer(null);
    },
  });
  const lockLineup = useMutation({
    mutationFn: () => skor.entities.Match.update(matchId, { locked: true }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["match", matchId] }); toast.success("Lineup locked"); },
    onError: error => toast.error(error.message || "Could not lock lineup"),
  });

  const handleCheckIn = (playerId, verification) => {
    const player = squad.find(p => p.player_id === playerId);
    if (!player) return;

    checkInMutation.mutate({
      match_id: matchId,
      tournament_id: tournamentId,
      team_id: teamId,
      player_id: playerId,
      player_name: player.player_name,
      jersey_number: player.jersey_number,
      checked_in_by: "organizer@example.com",
      verification_method: verification,
      status: "approved",
      checked_in_at: new Date().toISOString(),
    });
  };

  const checkedInIds = new Set(checkIns.map(c => c.player_id));
  const checkedInCount = checkedInIds.size;

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      {/* Progress */}
      <div className="bg-card border border-border/50 p-4 rounded-xl">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-heading">CHECK-IN PROGRESS</h3>
          <span className="text-2xl font-heading text-primary">{checkedInCount} / {squad.length}</span>
        </div>
        <div className="w-full bg-secondary rounded-full h-3 overflow-hidden">
          <div className="bg-primary h-full transition-all" style={{ width: `${(checkedInCount / squad.length) * 100}%` }} />
        </div>
      </div>

      <p className="text-sm text-muted-foreground">Manual verified check-in</p>

      {/* Manual search */}
      <div>
        <Input
          placeholder="Search by name or jersey..."
          value={manualSearch}
          onChange={(e) => setManualSearch(e.target.value)}
          className="bg-secondary"
        />
      </div>

      {/* Squad list */}
      <div className="space-y-2">
        {squad
          .filter(p => !manualSearch || p.player_name.toLowerCase().includes(manualSearch.toLowerCase()))
          .map((player) => {
            const isCheckedIn = checkedInIds.has(player.player_id);
            return (
              <div key={player.player_id} className={`p-4 rounded-xl border transition-all ${isCheckedIn ? "bg-green-500/10 border-green-500/30" : "bg-card border-border/50"}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 flex-1">
                    {isCheckedIn ? <Check className="w-5 h-5 text-green-400" /> : <span className="w-5 h-5" />}
                    <div>
                      <p className="font-semibold">{player.player_name}</p>
                      <p className="text-xs text-muted-foreground">#{player.jersey_number}</p>
                    </div>
                  </div>
                  {isCheckedIn ? (
                    <Badge className="bg-green-500/20 text-green-400">✓ Checked In</Badge>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => handleCheckIn(player.player_id, "manual")}
                      disabled={checkInMutation.isPending}
                      className="bg-primary text-primary-foreground text-xs"
                    >
                      Check In
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
      </div>

      {/* Complete match */}
      {checkedInCount === squad.length && (
        <Button onClick={() => lockLineup.mutate()} disabled={lockLineup.isPending} className="w-full bg-green-600 text-white font-bold h-12">
          🎯 ALL PLAYERS CHECKED IN — LOCK LINEUP
        </Button>
      )}
    </div>
  );
}
