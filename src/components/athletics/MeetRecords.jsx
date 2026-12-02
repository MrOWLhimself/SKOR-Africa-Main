import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";

export default function MeetRecords({ tournamentId }) {
  const { data: records = [] } = useQuery({
    queryKey: ["athletics-records", tournamentId],
    queryFn: () => skor.entities.AthleticsRecord.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const mrRecords = records.filter(r => r.record_type === "MR");
  const crRecords = records.filter(r => r.record_type === "CR");

  return (
    <div className="space-y-6">
      {[{ label: "Meet Records", list: mrRecords, type: "MR" }, { label: "Competition Records", list: crRecords, type: "CR" }].map(({ label, list, type }) => (
        <div key={type}>
          <h2 className="font-heading text-2xl mb-3">{label}</h2>
          {list.length === 0 ? (
            <div className="text-center py-8 bg-card rounded-xl border border-border/50">
              <p className="text-muted-foreground text-sm">No records set yet</p>
            </div>
          ) : (
            <div className="bg-card rounded-2xl border border-border/50 overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="text-xs text-muted-foreground border-b border-border/50">
                    <th className="text-left p-3">Event</th>
                    <th className="text-left p-3">Athlete</th>
                    <th className="text-left p-3">Team</th>
                    <th className="text-right p-3">Result</th>
                    <th className="text-right p-3">Year</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map(rec => (
                    <tr key={rec.id} className="border-b border-border/20 hover:bg-secondary/30 transition-colors">
                      <td className="p-3 text-sm font-medium">
                        {rec.discipline} {rec.gender}
                        <span className="ml-1 text-xs bg-yellow-500/20 text-yellow-400 px-1.5 py-0.5 rounded">{type}</span>
                      </td>
                      <td className="p-3 text-sm">{rec.athlete_name || "—"}</td>
                      <td className="p-3 text-sm text-muted-foreground">{rec.team_name || "—"}</td>
                      <td className="p-3 text-right font-mono font-bold text-primary">
                        {rec.result_display}
                        {rec.wind_reading != null && <span className="text-xs text-muted-foreground ml-1">(+{rec.wind_reading})</span>}
                      </td>
                      <td className="p-3 text-right text-sm text-muted-foreground">
                        {rec.set_at ? new Date(rec.set_at).getFullYear() : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}