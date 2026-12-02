import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { POSITION_MEDALS } from "@/lib/athletics";

export default function MeetResults({ events, tournamentId }) {
  const [filter, setFilter] = useState("all");

  const completedEvents = events.filter(e => e.status === "completed");
  const filtered = filter === "all" ? completedEvents : completedEvents.filter(e => {
    if (filter === "track") return e.event_category === "track" || e.event_category === "relay";
    if (filter === "field") return e.event_category?.startsWith("field");
    return true;
  });

  return (
    <div>
      <div className="flex gap-2 mb-4">
        {["all", "track", "field"].map(f => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1 rounded-full text-xs font-medium capitalize transition-colors ${filter === f ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>
            {f}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 bg-card rounded-2xl border border-border/50">
          <p className="text-muted-foreground">No completed results yet</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(event => (
            <EventResultCard key={event.id} event={event} />
          ))}
        </div>
      )}
    </div>
  );
}

function EventResultCard({ event }) {
  const { data: rounds = [] } = useQuery({
    queryKey: ["rounds", event.id],
    queryFn: () => skor.entities.AthleticsRound.filter({ event_id: event.id }),
  });

  const finalRound = rounds.find(r => r.is_final) || rounds[rounds.length - 1];

  const { data: entries = [] } = useQuery({
    queryKey: ["entries", finalRound?.id],
    queryFn: () => skor.entities.AthleticsEntry.filter({ round_id: finalRound.id }, "position", 20),
    enabled: !!finalRound?.id,
  });

  const ranked = entries.filter(e => e.position && !e.special_code).sort((a, b) => a.position - b.position);
  const dnx = entries.filter(e => e.special_code);

  return (
    <div className="bg-card border border-border/50 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-border/30 flex justify-between items-center">
        <div>
          <p className="font-heading text-lg">
            {event.event_name}
            {entries.some(e => e.is_meet_record) && <span className="ml-2 text-xs bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded-full">⭐ MR</span>}
          </p>
          <p className="text-xs text-muted-foreground">{finalRound?.round_name || "Final"} · {event.scheduled_date}</p>
        </div>
      </div>
      <div className="p-4 space-y-1">
        {ranked.map(entry => (
          <div key={entry.id} className={`flex items-center justify-between p-2 rounded-lg ${entry.position <= 3 ? "bg-secondary/50" : ""}`}>
            <div className="flex items-center gap-3">
              <span className="w-6 text-center text-sm">{POSITION_MEDALS[entry.position] || entry.position}</span>
              <div>
                <span className="font-medium text-sm">{entry.athlete_name || `Bib ${entry.bib_number}`}</span>
                {entry.team_name && <span className="text-xs text-muted-foreground ml-2">({entry.team_name})</span>}
              </div>
            </div>
            <div className="text-right">
              <span className={`font-mono font-semibold text-sm ${entry.is_meet_record ? "text-yellow-400" : ""}`}>{entry.result_display}</span>
              {entry.wind_reading != null && <span className="text-xs text-muted-foreground ml-1">(+{entry.wind_reading})</span>}
              {entry.is_meet_record && <span className="ml-1 text-xs text-yellow-400">⭐MR</span>}
            </div>
          </div>
        ))}
        {dnx.map(entry => (
          <div key={entry.id} className="flex items-center justify-between p-2 text-muted-foreground">
            <span className="text-sm">{entry.athlete_name || `Bib ${entry.bib_number}`}</span>
            <span className="text-xs font-mono bg-secondary px-2 py-0.5 rounded">{entry.special_code}</span>
          </div>
        ))}
      </div>
    </div>
  );
}