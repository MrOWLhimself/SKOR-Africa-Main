import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Trophy, Target, AlertTriangle, Users, Swords, Zap, HelpCircle } from "lucide-react";

export default function TournamentReportModal({ open, onClose, tournament }) {
  const id = tournament?.id;

  const { data: matches = [] } = useQuery({
    queryKey: ["report-matches", id],
    queryFn: () => skor.entities.Match.filter({ tournament_id: id, status: "Completed" }),
    enabled: open && !!id,
  });

  const { data: players = [] } = useQuery({
    queryKey: ["report-players", id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ tournament_id: id }),
    enabled: open && !!id,
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["report-teams", id],
    queryFn: () => skor.entities.Team.filter({ tournament_id: id }),
    enabled: open && !!id,
  });

  const { data: knockoutSlots = [] } = useQuery({
    queryKey: ["report-knockout-slots", id],
    queryFn: () => skor.entities.KnockoutSlot.filter({ tournament_id: id }),
    enabled: open && !!id,
  });

  // Fetch all match events for completed matches in one pass
  const completedMatchIds = matches.map(m => m.id);
  const { data: allEvents = [] } = useQuery({
    queryKey: ["report-events", id, completedMatchIds.join(",")],
    queryFn: async () => {
      if (completedMatchIds.length === 0) return [];
      const results = await Promise.all(
        completedMatchIds.map(mid => skor.entities.MatchEvent.filter({ match_id: mid }, "minute", 500))
      );
      return results.flat();
    },
    enabled: open && completedMatchIds.length > 0,
  });

  // Total goals from completed match scores (authoritative)
  const totalGoalsFromScores = matches.reduce((sum, m) => sum + (m.home_score || 0) + (m.away_score || 0), 0);

  // Assigned player goals from MatchEvents (goal + penalty_goal only, not own_goal)
  const assignedGoalEvents = allEvents.filter(e => e.event_type === "goal" || e.event_type === "penalty_goal");
  const ownGoalEvents = allEvents.filter(e => e.event_type === "own_goal");
  const assignedPlayerGoals = assignedGoalEvents.length + ownGoalEvents.length; // own goals still "assigned" to a player
  const unassignedGoals = Math.max(0, totalGoalsFromScores - assignedPlayerGoals);

  // Penalty goals
  const penaltyGoals = allEvents.filter(e => e.event_type === "penalty_goal").length;

  // Cards
  const yellowCards = players.reduce((sum, p) => sum + (p.yellow_cards || 0), 0);
  const redCards = players.reduce((sum, p) => sum + (p.red_cards || 0), 0);

  const avgGoals = matches.length > 0 ? (totalGoalsFromScores / matches.length).toFixed(1) : 0;

  // Knockout results
  const knockoutResults = knockoutSlots.filter(s => s.winner_team_id && !s.is_bye);
  const penaltySlots = knockoutSlots.filter(s => s.went_to_pens);

  // Top scorer from TournamentPlayer
  const topScorer = [...players].sort((a, b) => (b.goals || 0) - (a.goals || 0))[0];

  const mainStats = [
    { label: "Total Goals (All Matches)", value: totalGoalsFromScores, icon: Target, color: "text-primary" },
    { label: "Matches Played", value: matches.length, icon: Swords, color: "text-blue-400" },
    { label: "Avg Goals / Match", value: avgGoals, icon: Trophy, color: "text-yellow-400" },
    { label: "Assigned Goals", value: assignedPlayerGoals, icon: Target, color: "text-green-400" },
    { label: "Unassigned Goals", value: unassignedGoals, icon: HelpCircle, color: "text-muted-foreground" },
    { label: "Penalty Goals", value: penaltyGoals, icon: Zap, color: "text-orange-400" },
    { label: "Yellow Cards", value: yellowCards, icon: AlertTriangle, color: "text-yellow-500" },
    { label: "Red Cards", value: redCards, icon: AlertTriangle, color: "text-red-500" },
    { label: "Teams", value: teams.length, icon: Users, color: "text-green-400" },
    { label: "Players Registered", value: players.length, icon: Users, color: "text-blue-400" },
  ];

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-lg bg-card border-border max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">Tournament Report</DialogTitle>
          {tournament && <p className="text-sm text-muted-foreground">{tournament.name}</p>}
        </DialogHeader>

        {/* Main stats grid */}
        <div className="grid grid-cols-2 gap-3 py-2">
          {mainStats.map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="p-3 rounded-xl bg-secondary/40 border border-border/50">
              <div className="flex items-center gap-2 mb-1">
                <Icon className={`w-3.5 h-3.5 ${color}`} />
                <span className="text-xs text-muted-foreground">{label}</span>
              </div>
              <p className={`font-heading text-2xl ${color}`}>{value}</p>
            </div>
          ))}
        </div>

        {/* Top Scorer */}
        {topScorer && (topScorer.goals || 0) > 0 && (
          <div className="p-4 rounded-xl bg-primary/10 border border-primary/30">
            <p className="text-xs text-muted-foreground mb-1">🏆 Top Scorer</p>
            <p className="font-medium">{topScorer.display_name}</p>
            <p className="text-sm text-muted-foreground">
              {topScorer.goals} goals{topScorer.assists ? `, ${topScorer.assists} assists` : ""}
            </p>
          </div>
        )}

        {/* Knockout Results */}
        {knockoutResults.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-2 mt-1">
              🏆 Knockout Results
            </p>
            <div className="space-y-2">
              {knockoutResults.map((slot) => (
                <div key={slot.id} className="p-3 rounded-xl bg-secondary/30 border border-border/40 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground font-medium">{slot.round_name}</span>
                    {slot.went_to_pens && (
                      <span className="text-xs bg-orange-500/15 text-orange-400 rounded-full px-2 py-0.5">Pens</span>
                    )}
                    {slot.went_to_et && !slot.went_to_pens && (
                      <span className="text-xs bg-blue-500/15 text-blue-400 rounded-full px-2 py-0.5">AET</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={slot.winner_team_id === slot.home_team_id ? "font-bold text-primary" : "text-muted-foreground"}>
                      {slot.home_team_name || "TBD"}
                    </span>
                    <span className="font-heading text-base text-white">
                      {slot.home_score_90 ?? "–"}
                      {slot.went_to_et ? `+${slot.home_score_et ?? 0}` : ""}
                      {slot.went_to_pens ? ` (${slot.home_score_pens ?? 0})` : ""}
                      {" · "}
                      {slot.away_score_90 ?? "–"}
                      {slot.went_to_et ? `+${slot.away_score_et ?? 0}` : ""}
                      {slot.went_to_pens ? ` (${slot.away_score_pens ?? 0})` : ""}
                    </span>
                    <span className={slot.winner_team_id === slot.away_team_id ? "font-bold text-primary" : "text-muted-foreground"}>
                      {slot.away_team_name || "TBD"}
                    </span>
                  </div>
                  {slot.went_to_pens && (
                    <p className="text-xs text-muted-foreground mt-1">
                      🏆 Winner on penalties: <span className="text-foreground">{slot.winner_team_name}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Penalty summary */}
        {penaltySlots.length > 0 && (
          <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/20 text-sm">
            <p className="text-xs text-orange-400 font-semibold mb-1">⚡ Penalty Shootout Matches: {penaltySlots.length}</p>
            {penaltySlots.map(s => (
              <p key={s.id} className="text-muted-foreground text-xs">
                {s.round_name}: {s.home_team_name} {s.home_score_pens ?? 0}–{s.away_score_pens ?? 0} {s.away_team_name} → Winner: {s.winner_team_name}
              </p>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}