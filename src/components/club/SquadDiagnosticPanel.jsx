/**
 * SquadDiagnosticPanel
 * Shows club managers which of their players are missing from a tournament squad
 * and lets them sync them with one click.
 */
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, CheckCircle2, RefreshCw, Zap, Users } from "lucide-react";
import { toast } from "sonner";

export default function SquadDiagnosticPanel({ clubId, registration, onFixed }) {
  const qc = useQueryClient();
  const [syncing, setSyncing] = useState(false);

  const { data: clubPlayers = [], isLoading: loadingClub } = useQuery({
    queryKey: ["diag-club-players", clubId],
    queryFn: () => skor.entities.TeamPlayer.filter({ club_id: clubId }, "display_name", 200),
    enabled: !!clubId,
  });

  const { data: squadPlayers = [], isLoading: loadingSquad, refetch: refetchSquad } = useQuery({
    queryKey: ["diag-squad-players", registration?.team_id],
    queryFn: () =>
      registration?.team_id
        ? skor.entities.TournamentPlayer.filter({ team_id: registration.team_id }, "display_name", 200)
        : Promise.resolve([]),
    enabled: !!registration?.team_id,
  });

  const activePlayers = clubPlayers.filter(p => !["released", "transferred"].includes(p.status));
  const squadNames = new Set(squadPlayers.map(p => (p.display_name || "").toLowerCase().trim()));
  const missingFromSquad = activePlayers.filter(p => !squadNames.has((p.display_name || "").toLowerCase().trim()));
  const inSquadButNotClub = squadPlayers.filter(p => !activePlayers.some(cp => cp.display_name.toLowerCase().trim() === (p.display_name || "").toLowerCase().trim()));

  const syncAll = async () => {
    if (!missingFromSquad.length) return;
    setSyncing(true);
    try {
      const res = await skor.functions.invoke("syncRosterToSquad", { club_id: clubId });
      await refetchSquad();
      qc.invalidateQueries({ queryKey: ["comp-squad-count", registration?.team_id] });
      onFixed?.();
      toast.success(`Synced! ${res.data?.results?.[0]?.newly_added || missingFromSquad.length} player(s) added to squad.`);
    } catch {
      toast.error("Sync failed. Try again.");
    } finally {
      setSyncing(false);
    }
  };

  if (loadingClub || loadingSquad) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="w-5 h-5 border-2 border-border border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const allGood = missingFromSquad.length === 0;

  return (
    <div className="space-y-4 p-4">
      {/* Summary row */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Club Players", value: activePlayers.length, color: "text-foreground" },
          { label: "In Squad", value: squadPlayers.length, color: "text-primary" },
          { label: "Missing", value: missingFromSquad.length, color: missingFromSquad.length > 0 ? "text-amber-400" : "text-green-400" },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-secondary rounded-xl p-3 text-center">
            <p className={`font-heading text-2xl ${color}`}>{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>

      {allGood ? (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-green-500/10 border border-green-500/20 text-green-400 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          All club players are registered in the tournament squad.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-400 mb-1">
                {missingFromSquad.length} player{missingFromSquad.length !== 1 ? "s" : ""} missing from tournament squad
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                {missingFromSquad.map(p => (
                  <div key={p.id} className="flex items-center gap-2 bg-secondary/60 rounded-lg px-2 py-1.5">
                    <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                      {p.jersey_number || "—"}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{p.display_name}</p>
                      <p className="text-[10px] text-muted-foreground">{p.position || "Player"}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <Button onClick={syncAll} disabled={syncing} className="w-full gap-2">
            {syncing
              ? <><RefreshCw className="w-4 h-4 animate-spin" /> Syncing...</>
              : <><Zap className="w-4 h-4" /> Sync {missingFromSquad.length} Missing Player{missingFromSquad.length !== 1 ? "s" : ""} to Squad</>}
          </Button>
        </div>
      )}

      {/* Players in squad but not in club roster (orphaned) */}
      {inSquadButNotClub.length > 0 && (
        <div className="border-t border-border/40 pt-3">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1">
            <Users className="w-3 h-3" /> In Squad Only ({inSquadButNotClub.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {inSquadButNotClub.map(p => (
              <div key={p.id} className="flex items-center gap-2 bg-secondary/40 rounded-lg px-2 py-1.5">
                <div className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-[10px] font-bold text-muted-foreground shrink-0">
                  {p.jersey_number || "—"}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium truncate">{p.display_name}</p>
                  <p className="text-[10px] text-muted-foreground">Not in club roster</p>
                </div>
                <Badge variant="outline" className="text-[10px] ml-auto shrink-0">Squad only</Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}