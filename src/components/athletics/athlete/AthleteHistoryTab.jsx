import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { POSITION_MEDALS } from "@/lib/athletics";

export default function AthleteHistoryTab({ registrations, entries, tournamentMap, eventMap }) {
  const [expanded, setExpanded] = useState({});

  if (registrations.length === 0) {
    return <div className="text-center py-16 text-muted-foreground">No competition history yet.</div>;
  }

  const sortedRegs = [...registrations].sort((a, b) => {
    const ta = tournamentMap[a.tournament_id]?.start_date || "";
    const tb = tournamentMap[b.tournament_id]?.start_date || "";
    return tb.localeCompare(ta);
  });

  return (
    <div className="space-y-3">
      {sortedRegs.map(reg => {
        const tournament = tournamentMap[reg.tournament_id];
        const regEntries = entries.filter(e => e.athlete_id === reg.id || e.tournament_id === reg.tournament_id);
        const open = expanded[reg.id];

        return (
          <div key={reg.id} className="bg-card border border-border/50 rounded-2xl overflow-hidden">
            <button
              onClick={() => setExpanded(p => ({ ...p, [reg.id]: !p[reg.id] }))}
              className="w-full flex items-center justify-between p-4 hover:bg-secondary/30 transition-colors"
            >
              <div className="text-left">
                <p className="font-heading text-lg">{tournament?.name || "Unknown Meet"}</p>
                <p className="text-sm text-muted-foreground">
                  {reg.team_name && `${reg.team_name} · `}
                  {tournament?.status || ""}
                  {tournament?.start_date && ` · ${tournament.start_date}`}
                </p>
              </div>
              {open ? <ChevronDown className="w-5 h-5 text-muted-foreground" /> : <ChevronRight className="w-5 h-5 text-muted-foreground" />}
            </button>

            {open && (
              <div className="border-t border-border/30 px-4 pb-4">
                {regEntries.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-3">No results recorded.</p>
                ) : (
                  <table className="w-full mt-2">
                    <tbody>
                      {regEntries.map(entry => {
                        const ev = eventMap[entry.event_id];
                        const medal = POSITION_MEDALS[entry.position];
                        return (
                          <tr key={entry.id} className="border-b border-border/10 last:border-0">
                            <td className="py-2 text-sm">{ev?.event_name || "—"}</td>
                            <td className="py-2 text-sm text-muted-foreground">
                              {entry.position ? `${entry.position}${medal ? ` ${medal}` : ""}` : entry.special_code || "—"}
                            </td>
                            <td className="py-2 text-sm font-mono text-primary">
                              {entry.special_code || entry.result_display || "—"}
                              {entry.wind_reading != null && !entry.special_code && (
                                <span className="text-xs text-muted-foreground ml-1">
                                  ({entry.wind_reading > 0 ? "+" : ""}{entry.wind_reading})
                                </span>
                              )}
                            </td>
                            <td className="py-2 text-xs text-muted-foreground">
                              {entry.is_meet_record && <span className="text-yellow-400">⭐ MR</span>}
                              {entry.is_personal_best && <span className="text-primary ml-1">PB</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}