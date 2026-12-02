import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Edit2 } from "lucide-react";
import { POSITION_MEDALS } from "@/lib/athletics";

export default function RoundCard({ round, event, isOrganizer, onEnterResults, onRefresh }) {
  const { data: entries = [] } = useQuery({
    queryKey: ["entries", round.id],
    queryFn: () => skor.entities.AthleticsEntry.filter({ round_id: round.id }, "position", 80),
    enabled: !!round.id,
  });

  const ranked = entries.filter(e => e.position && !e.special_code).sort((a, b) => a.position - b.position);
  const dnx = entries.filter(e => e.special_code);
  const isCompleted = round.status === "completed";

  return (
    <div className={`bg-card border rounded-xl overflow-hidden ${isCompleted ? "border-green-500/20" : "border-border/50"}`}>
      <div className="px-4 py-3 flex items-center justify-between border-b border-border/30">
        <div>
          <p className="font-semibold">{round.round_name}</p>
          <p className="text-xs text-muted-foreground">
            {round.scheduled_time || ""} · {entries.length} athletes
            {round.wind_reading != null && ` · Wind: ${round.wind_reading > 0 ? "+" : ""}${round.wind_reading} m/s`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-xs px-2 py-0.5 rounded ${isCompleted ? "bg-green-500/10 text-green-400" : round.status === "in_progress" ? "bg-red-500/10 text-red-400" : "bg-secondary text-muted-foreground"}`}>
            {round.status}
          </span>
          {isOrganizer && (
            <Button size="sm" variant="outline" onClick={onEnterResults} className="gap-1 border-border text-xs">
              <Edit2 className="w-3 h-3" /> {entries.length > 0 ? "Edit" : "Enter Results"}
            </Button>
          )}
        </div>
      </div>

      {entries.length > 0 && (
        <div className="p-3 space-y-1">
          {ranked.map(entry => (
            <div key={entry.id} className="flex items-center justify-between p-2 hover:bg-secondary/30 rounded-lg">
              <div className="flex items-center gap-2 text-sm">
                <span className="w-6 text-center">{POSITION_MEDALS[entry.position] || entry.position}</span>
                <span className={entry.qualified_for_next ? "text-primary font-medium" : ""}>
                  {entry.athlete_name || `Bib ${entry.bib_number}`}
                </span>
                {entry.qualified_for_next && <span className="text-xs font-bold text-primary">{entry.description === "q" ? "q" : "Q"}</span>}
              </div>
              <div className="flex items-center gap-2">
                {entry.is_meet_record && <span className="text-xs font-bold text-yellow-400">MR</span>}
                {entry.is_personal_best && <span className="text-xs font-bold text-sky-400">PB</span>}
                <span className="font-mono text-sm font-medium">{entry.result_display || "—"}</span>
                {entry.wind_reading != null && <span className="text-xs text-muted-foreground">({entry.wind_reading > 0 ? "+" : ""}{entry.wind_reading}{entry.wind_reading > 2 ? " w" : ""})</span>}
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
      )}
    </div>
  );
}