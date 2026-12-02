import React from "react";

const MEDAL_CONFIG = [
  { position: 1, emoji: "🥇", label: "Gold" },
  { position: 2, emoji: "🥈", label: "Silver" },
  { position: 3, emoji: "🥉", label: "Bronze" },
];

export default function AthleteMedalsTab({ entries, eventMap, tournamentMap }) {
  const total = entries.length;

  if (total === 0) {
    return <div className="text-center py-16 text-muted-foreground">No medals yet. Keep competing!</div>;
  }

  return (
    <div className="space-y-5">
      {MEDAL_CONFIG.map(({ position, emoji, label }) => {
        const group = entries.filter(e => e.position === position);
        if (group.length === 0) return null;
        return (
          <div key={position} className="bg-card border border-border/50 rounded-2xl p-5">
            <h3 className="font-heading text-xl mb-3">{emoji} {label} ({group.length})</h3>
            <div className="space-y-2">
              {group.map(entry => {
                const ev = eventMap[entry.event_id];
                const meet = tournamentMap[entry.tournament_id];
                const year = meet?.start_date?.split("-")[0] || "";
                return (
                  <div key={entry.id} className="flex items-center justify-between py-2 border-b border-border/20 last:border-0">
                    <div>
                      <p className="text-sm font-medium">{ev?.event_name || "Unknown Event"}</p>
                      <p className="text-xs text-muted-foreground">{meet?.name || "—"}{year && ` · ${year}`}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-mono text-primary">{entry.result_display}</p>
                      {entry.is_meet_record && <p className="text-xs text-yellow-400">⭐ Meet Record</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}