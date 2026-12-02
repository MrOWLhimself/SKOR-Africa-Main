import React from "react";

export default function AthleteStatsTab({ entries, pbs, pointsLog, tournamentMap, eventMap, registrations }) {
  // Group entries by discipline, then by year
  const disciplines = [...new Set(entries.map(e => eventMap[e.event_id]?.discipline).filter(Boolean))];

  const getYear = (entry) => {
    const t = tournamentMap[entry.tournament_id];
    return t?.start_date?.split("-")[0] || "Unknown";
  };

  const totalPoints = pointsLog.reduce((s, p) => s + (p.points_earned || 0), 0);

  // Points by year
  const pointsByYear = {};
  pointsLog.forEach(p => {
    const t = tournamentMap[p.tournament_id];
    const y = t?.start_date?.split("-")[0] || "Unknown";
    pointsByYear[y] = (pointsByYear[y] || 0) + (p.points_earned || 0);
  });

  return (
    <div className="space-y-6">
      {disciplines.map(discipline => {
        const disciplineEntries = entries.filter(e => eventMap[e.event_id]?.discipline === discipline && e.result_value && !e.special_code);
        if (disciplineEntries.length === 0) return null;

        // Group by year → best result per year
        const byYear = {};
        disciplineEntries.forEach(e => {
          const y = getYear(e);
          if (!byYear[y] || (eventMap[e.event_id]?.result_type === "time"
            ? e.result_value < byYear[y].result_value
            : e.result_value > byYear[y].result_value)) {
            byYear[y] = e;
          }
        });

        const years = Object.keys(byYear).sort();
        const pb = pbs.find(p => p.discipline === discipline);

        return (
          <div key={discipline} className="bg-card border border-border/50 rounded-2xl p-5">
            <h3 className="font-heading text-xl mb-1">{discipline}</h3>
            {pb && <p className="text-xs text-muted-foreground mb-3">PB: <span className="text-primary font-mono">{pb.result_display}</span></p>}
            <div className="space-y-1">
              {years.map((y, i) => {
                const entry = byYear[y];
                const prev = i > 0 ? byYear[years[i - 1]] : null;
                let trend = "";
                if (prev && entry.result_value && prev.result_value) {
                  const isTime = eventMap[entry.event_id]?.result_type === "time";
                  const improved = isTime ? entry.result_value < prev.result_value : entry.result_value > prev.result_value;
                  trend = improved ? "↑" : "→";
                }
                return (
                  <div key={y} className="flex items-center gap-3 py-1.5 border-b border-border/10 last:border-0">
                    <span className="text-sm text-muted-foreground w-10">{y}</span>
                    <span className="font-mono font-medium text-sm">{entry.result_display}</span>
                    {trend && <span className={trend === "↑" ? "text-green-400 text-xs" : "text-muted-foreground text-xs"}>{trend}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Championship Points */}
      {totalPoints > 0 && (
        <div className="bg-card border border-border/50 rounded-2xl p-5">
          <h3 className="font-heading text-xl mb-4">Championship Points Contributed</h3>
          <div className="space-y-2">
            {Object.entries(pointsByYear).sort(([a],[b]) => a.localeCompare(b)).map(([year, pts]) => (
              <div key={year} className="flex items-center justify-between py-1.5 border-b border-border/10 last:border-0">
                <span className="text-sm text-muted-foreground">{year}</span>
                <span className="font-heading text-lg text-primary">{pts} pts</span>
              </div>
            ))}
            <div className="flex items-center justify-between pt-2">
              <span className="text-sm font-semibold">Career Total</span>
              <span className="font-heading text-xl text-primary">{totalPoints} pts</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}