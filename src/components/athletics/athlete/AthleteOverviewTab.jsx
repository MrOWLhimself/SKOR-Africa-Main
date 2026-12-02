import React from "react";

export default function AthleteOverviewTab({ registrations, entries, pbs, pointsLog, tournamentMap, eventMap }) {
  const medals = entries.filter(e => e.position && e.position <= 3 && !e.special_code);
  const totalPoints = pointsLog.reduce((s, p) => s + (p.points_earned || 0), 0);

  const disciplines = [...new Set(entries.map(e => eventMap[e.event_id]?.discipline).filter(Boolean))];

  const meetRecords = entries.filter(e => e.is_meet_record);
  const compRecords = entries.filter(e => e.is_competition_record);

  // Current year
  const year = new Date().getFullYear().toString();
  const currentRegs = registrations.filter(r => tournamentMap[r.tournament_id]?.start_date?.startsWith(year));
  const currentEntries = entries.filter(e => {
    const tid = e.tournament_id;
    return tournamentMap[tid]?.start_date?.startsWith(year);
  });

  return (
    <div className="space-y-6">
      {/* Career Snapshot */}
      <div className="bg-card border border-border/50 rounded-2xl p-5">
        <h3 className="font-heading text-xl mb-4">Career Snapshot</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {[
            { label: "Meets Competed", value: registrations.length },
            { label: "Events Entered", value: entries.length },
            { label: "Medals", value: `🥇${medals.filter(e=>e.position===1).length} 🥈${medals.filter(e=>e.position===2).length} 🥉${medals.filter(e=>e.position===3).length}` },
            { label: "Personal Bests", value: pbs.length },
            { label: "Meet Records", value: meetRecords.length + (meetRecords.length ? " ⭐" : "") },
            { label: "Championship Pts", value: totalPoints },
          ].map(({ label, value }) => (
            <div key={label} className="bg-secondary rounded-xl p-3">
              <p className="font-heading text-xl">{value}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Events Competed */}
      {disciplines.length > 0 && (
        <div className="bg-card border border-border/50 rounded-2xl p-5">
          <h3 className="font-heading text-xl mb-3">Events Competed</h3>
          <div className="flex flex-wrap gap-2">
            {disciplines.map(d => (
              <span key={d} className="px-3 py-1 rounded-full bg-secondary text-sm">{d}</span>
            ))}
          </div>
        </div>
      )}

      {/* Current Season */}
      {currentRegs.length > 0 && (
        <div className="bg-card border border-border/50 rounded-2xl p-5">
          <h3 className="font-heading text-xl mb-3">Current Season ({year})</h3>
          <div className="flex gap-6 text-sm">
            <div><p className="font-heading text-2xl">{currentRegs.length}</p><p className="text-muted-foreground">Meets</p></div>
            <div><p className="font-heading text-2xl">{currentEntries.length}</p><p className="text-muted-foreground">Events</p></div>
            <div>
              <p className="font-heading text-2xl">
                {["🥇","🥈","🥉"].map((m, i) => `${m}${currentEntries.filter(e=>e.position===i+1).length}`).join(" ")}
              </p>
              <p className="text-muted-foreground">Medals</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}