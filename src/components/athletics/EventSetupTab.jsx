import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus, ChevronRight, CheckCircle2, Clock, Radio } from "lucide-react";
import { Link } from "react-router-dom";
import AddEventModal from "@/components/athletics/AddEventModal";

function groupByDay(events) {
  const days = {};
  events.forEach(e => {
    const day = e.scheduled_date || "TBD";
    if (!days[day]) days[day] = [];
    days[day].push(e);
  });
  return Object.entries(days).sort(([a], [b]) => a.localeCompare(b));
}

const STATUS_ICON = {
  completed: <CheckCircle2 className="w-4 h-4 text-green-400" />,
  in_progress: <Radio className="w-4 h-4 text-red-400" />,
  upcoming: <Clock className="w-4 h-4 text-muted-foreground" />,
};

export default function EventSetupTab({ tournamentId, events, isOrganizer, onRefresh }) {
  const [showAdd, setShowAdd] = useState(false);
  const grouped = groupByDay(events);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-muted-foreground">{events.length} events in programme</p>
        {isOrganizer && (
          <Button onClick={() => setShowAdd(true)} size="sm" className="bg-primary text-primary-foreground gap-1">
            <Plus className="w-4 h-4" /> Add Event
          </Button>
        )}
      </div>

      {events.length === 0 ? (
        <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
          <p className="font-medium mb-2">No events yet</p>
          <p className="text-sm text-muted-foreground mb-4">Add events to build the programme</p>
          {isOrganizer && (
            <Button onClick={() => setShowAdd(true)} className="bg-primary text-primary-foreground gap-1">
              <Plus className="w-4 h-4" /> Add First Event
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(([day, dayEvents]) => (
            <div key={day}>
              <h3 className="font-heading text-lg mb-2 text-primary">
                {day === "TBD" ? "Date TBD" : new Date(day + "T00:00:00").toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" })}
              </h3>
              <div className="space-y-2">
                {dayEvents.map(event => (
                  <Link
                    key={event.id}
                    to={`/athletics/event?id=${event.id}&meet=${tournamentId}`}
                    className="flex items-center justify-between p-4 bg-card border border-border/50 rounded-xl hover:border-primary/30 transition-all group"
                  >
                    <div className="flex items-center gap-3">
                      {STATUS_ICON[event.status] || STATUS_ICON.upcoming}
                      <div>
                        <p className="font-semibold text-sm group-hover:text-primary transition-colors">{event.event_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {event.scheduled_time || "—"} · {event.venue || "Main venue"} · {event.result_type}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs px-2 py-0.5 rounded capitalize ${
                        event.status === "completed" ? "bg-green-500/10 text-green-400" :
                        event.status === "in_progress" ? "bg-red-500/10 text-red-400" :
                        "bg-secondary text-muted-foreground"
                      }`}>{event.status}</span>
                      <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <AddEventModal
        open={showAdd}
        onClose={() => { setShowAdd(false); onRefresh(); }}
        tournamentId={tournamentId}
      />
    </div>
  );
}