import React from "react";

export default function AthletePBsTab({ pbs, tournamentMap }) {
  if (pbs.length === 0) {
    return <div className="text-center py-16 text-muted-foreground">No personal bests recorded yet.</div>;
  }

  return (
    <div className="bg-card border border-border/50 rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-border/50">
        <h3 className="font-heading text-xl">Personal Bests</h3>
      </div>
      <table className="w-full">
        <thead>
          <tr className="text-xs text-muted-foreground border-b border-border/30">
            <th className="text-left p-3">Event</th>
            <th className="text-left p-3">PB</th>
            <th className="text-left p-3 hidden sm:table-cell">Wind</th>
            <th className="text-left p-3 hidden sm:table-cell">Date</th>
            <th className="text-left p-3 hidden md:table-cell">Meet</th>
          </tr>
        </thead>
        <tbody>
          {pbs.map(pb => {
            const meet = tournamentMap[pb.set_at_tournament_id];
            return (
              <tr key={pb.id} className="border-b border-border/20 hover:bg-secondary/30 transition-colors">
                <td className="p-3 font-medium text-sm">{pb.discipline}</td>
                <td className="p-3">
                  <span className="font-heading text-lg text-primary">{pb.result_display}</span>
                </td>
                <td className="p-3 text-sm text-muted-foreground hidden sm:table-cell">
                  {pb.wind_reading != null ? `${pb.wind_reading > 0 ? "+" : ""}${pb.wind_reading}` : "—"}
                </td>
                <td className="p-3 text-sm text-muted-foreground hidden sm:table-cell">
                  {pb.set_at_date || "—"}
                </td>
                <td className="p-3 text-sm text-muted-foreground hidden md:table-cell">
                  {meet?.name || pb.set_at_tournament_name || "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}