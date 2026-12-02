import React from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Radio, Clock } from "lucide-react";

function groupByDay(events) {
  const days = {};
  events.forEach(e => {
    const day = e.scheduled_date || "TBD";
    if (!days[day]) days[day] = [];
    days[day].push(e);
  });
  return Object.entries(days).sort(([a], [b]) => a.localeCompare(b));
}

function StatusBadge({ status }) {
  if (status === "completed") return <span className="flex items-center gap-1 text-xs text-green-400"><CheckCircle2 className="w-3 h-3" /> DONE</span>;
  if (status === "in_progress") return <span className="flex items-center gap-1 text-xs text-red-400"><Radio className="w-3 h-3 animate-pulse" /> LIVE</span>;
  return <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="w-3 h-3" /> UPCOMING</span>;
}

export default function MeetProgramme({ events, tournamentId }) {
  const grouped = groupByDay(events);

  if (events.length === 0) {
    return (
      <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
        <p className="text-muted-foreground">No events scheduled yet</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {grouped.map(([day, dayEvents]) => (
        <div key={day}>
          <h3 className="font-heading text-2xl mb-3 text-primary">
            {day === "TBD" ? "TBD" : new Date(day + "T00:00:00").toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </h3>
          <div className="space-y-2">
            {dayEvents.map(event => (
              <Link
                key={event.id}
                to={`/athletics/event?id=${event.id}&meet=${tournamentId}`}
                className="flex items-center justify-between p-4 bg-card border border-border/50 rounded-xl hover:border-primary/30 transition-all group"
              >
                <div className="flex items-center gap-4">
                  <span className="text-xs text-muted-foreground w-14 shrink-0 font-mono">{event.scheduled_time || "—"}</span>
                  <div>
                    <p className="font-semibold text-sm group-hover:text-primary transition-colors">
                      {event.event_name}
                      {event.status === "completed" && event.championship_points_multiplier > 1 && (
                        <span className="ml-1 text-xs text-yellow-500">⭐</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">{event.event_category?.replace("_", " ")} · {event.result_type}</p>
                  </div>
                </div>
                <StatusBadge status={event.status} />
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}