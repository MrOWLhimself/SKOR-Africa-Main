import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export default function ChampionshipStandings({ tournamentId, pointsLog = [], showBreakdown = false }) {
  const [expandedTeam, setExpandedTeam] = useState(null);

  // Aggregate by team
  const teamTotals = {};
  pointsLog.forEach(row => {
    if (!teamTotals[row.team_id]) {
      teamTotals[row.team_id] = { team_id: row.team_id, team_name: row.team_name, points: 0, gold: 0, silver: 0, bronze: 0, rows: [] };
    }
    teamTotals[row.team_id].points += row.points_earned || 0;
    if (row.position === 1) teamTotals[row.team_id].gold++;
    if (row.position === 2) teamTotals[row.team_id].silver++;
    if (row.position === 3) teamTotals[row.team_id].bronze++;
    teamTotals[row.team_id].rows.push(row);
  });

  const sorted = Object.values(teamTotals).sort((a, b) =>
    b.points - a.points || b.gold - a.gold || b.silver - a.silver
  );

  if (sorted.length === 0) {
    return (
      <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
        <p className="text-muted-foreground">No championship points awarded yet</p>
      </div>
    );
  }

  return (
    <div className="bg-card rounded-2xl border border-border/50 overflow-hidden">
      <div className="px-4 py-3 border-b border-border/50 flex justify-between items-center">
        <h2 className="font-heading text-lg">Championship Standings</h2>
        <span className="text-xs text-muted-foreground">{pointsLog.length} points entries</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-xs text-muted-foreground border-b border-border/50">
              <th className="text-left p-3">#</th>
              <th className="text-left p-3">Team</th>
              <th className="text-center p-3">🥇</th>
              <th className="text-center p-3">🥈</th>
              <th className="text-center p-3">🥉</th>
              <th className="text-right p-3 font-bold text-foreground">Pts</th>
              {showBreakdown && <th className="p-3"></th>}
            </tr>
          </thead>
          <tbody>
            {sorted.map((team, idx) => (
              <>
                <tr key={team.team_id} className={`border-b border-border/30 ${idx === 0 ? "bg-primary/5" : "hover:bg-secondary/50"} transition-colors`}>
                  <td className="p-3 text-sm font-bold text-muted-foreground">{idx + 1}</td>
                  <td className="p-3 font-semibold text-sm">{team.team_name}</td>
                  <td className="p-3 text-center text-sm">{team.gold || "—"}</td>
                  <td className="p-3 text-center text-sm">{team.silver || "—"}</td>
                  <td className="p-3 text-center text-sm">{team.bronze || "—"}</td>
                  <td className="p-3 text-right font-heading text-xl text-primary">{team.points}</td>
                  {showBreakdown && (
                    <td className="p-3">
                      <button onClick={() => setExpandedTeam(expandedTeam === team.team_id ? null : team.team_id)} className="text-muted-foreground hover:text-foreground">
                        {expandedTeam === team.team_id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </td>
                  )}
                </tr>
                {showBreakdown && expandedTeam === team.team_id && (
                  <tr key={`${team.team_id}-breakdown`} className="bg-secondary/30">
                    <td colSpan={7} className="p-4">
                      <p className="text-xs font-bold text-muted-foreground uppercase mb-2">{team.team_name} — Points Breakdown</p>
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-muted-foreground">
                            <th className="text-left py-1">Event</th>
                            <th className="text-left py-1">Athlete</th>
                            <th className="text-center py-1">Pos</th>
                            <th className="text-right py-1">Pts</th>
                          </tr>
                        </thead>
                        <tbody>
                          {team.rows.map(r => (
                            <tr key={r.id} className="border-t border-border/20">
                              <td className="py-1">{r.event_name}</td>
                              <td className="py-1 text-muted-foreground">{r.athlete_name}{r.is_relay ? " (Relay)" : ""}</td>
                              <td className="py-1 text-center">{r.position === 1 ? "🥇" : r.position === 2 ? "🥈" : r.position === 3 ? "🥉" : r.position + "th"}</td>
                              <td className="py-1 text-right font-bold text-primary">{r.points_earned}</td>
                            </tr>
                          ))}
                          <tr className="border-t border-border/50 font-bold">
                            <td colSpan={3} className="py-1">Total</td>
                            <td className="py-1 text-right text-primary">{team.points}</td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}