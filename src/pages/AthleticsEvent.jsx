import useCanManageTournament from '@/hooks/useCanManageTournament';
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { ChevronLeft, Plus, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import RoundCard from "@/components/athletics/RoundCard";
import AddRoundModal from "@/components/athletics/AddRoundModal";
import ResultEntryModal from "@/components/athletics/ResultEntryModal";
import QualificationSummary from "@/components/athletics/QualificationSummary";
import { isSuperAdmin } from "@/lib/permissionEngine";

export default function AthleticsEvent() {
  const urlParams = new URLSearchParams(window.location.search);
  const eventId = urlParams.get("id");
  const meetId = urlParams.get("meet");
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [showAddRound, setShowAddRound] = useState(false);
  const [selectedRound, setSelectedRound] = useState(null);

  const { data: event } = useQuery({
    queryKey: ["athletics-event", eventId],
    queryFn: () => skor.entities.AthleticsEvent.filter({ id: eventId }),
    select: d => d?.[0],
    enabled: !!eventId,
  });

  const { data: tournament } = useQuery({
    queryKey: ["tournament", meetId],
    queryFn: () => skor.entities.Tournament.filter({ id: meetId }),
    select: d => d?.[0],
    enabled: !!meetId,
  });

  const { data: rounds = [], refetch: refetchRounds } = useQuery({
    queryKey: ["rounds", eventId],
    queryFn: () => skor.entities.AthleticsRound.filter({ event_id: eventId }, "round_number", 20),
    enabled: !!eventId,
  });

  const canManage = useCanManageTournament(tournament?.id);
  const isOrganizer = canManage || user?.id === tournament?.created_by || isSuperAdmin(user);

  const markEventComplete = async () => {
    await skor.entities.AthleticsEvent.update(eventId, { status: "completed" });
    qc.invalidateQueries({ queryKey: ["athletics-event", eventId] });
    qc.invalidateQueries({ queryKey: ["athletics-events", meetId] });
  };

  if (!event) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
    </div>
  );

  const finalRound = rounds.find(r => r.is_final);
  const isCompleted = event.status === "completed";

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="w-5 h-5" />
        <span className="text-sm">Back to Meet</span>
      </button>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">
              {event.event_category?.replace("_", " ")} · {event.result_type}
            </p>
            <h1 className="font-heading text-4xl">{event.event_name}</h1>
            <p className="text-muted-foreground text-sm mt-1">
              {event.scheduled_date || ""} {event.scheduled_time ? `· ${event.scheduled_time}` : ""} {event.venue ? `· ${event.venue}` : ""}
            </p>
          </div>
          <div className="flex gap-2 items-center flex-wrap">
            <span className={`text-xs px-2 py-1 rounded capitalize ${
              isCompleted ? "bg-green-500/10 text-green-400" :
              event.status === "in_progress" ? "bg-red-500/10 text-red-400" :
              "bg-secondary text-muted-foreground"
            }`}>{event.status}</span>
            {isOrganizer && !isCompleted && (
              <>
                <Button onClick={() => setShowAddRound(true)} size="sm" className="bg-primary text-primary-foreground gap-1">
                  <Plus className="w-4 h-4" /> Add Round
                </Button>
                {rounds.length > 0 && (
                  <Button onClick={markEventComplete} size="sm" variant="outline" className="gap-1 border-green-500/30 text-green-400 hover:bg-green-500/10">
                    <CheckCircle2 className="w-4 h-4" /> Mark Complete
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Rounds */}
      {rounds.length === 0 ? (
        <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
          <p className="font-medium mb-1">No rounds yet</p>
          <p className="text-sm text-muted-foreground mb-4">Add heats, semi-finals and finals to this event</p>
          {isOrganizer && (
            <Button onClick={() => setShowAddRound(true)} className="bg-primary text-primary-foreground gap-1">
              <Plus className="w-4 h-4" /> Add Round
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {rounds.map(round => (
            <RoundCard
              key={round.id}
              round={round}
              event={event}
              isOrganizer={isOrganizer}
              onEnterResults={() => setSelectedRound(round)}
              onRefresh={() => { refetchRounds(); qc.invalidateQueries({ queryKey: ["entries", round.id] }); }}
            />
          ))}
        </div>
      )}

      {/* Qualification Summary (after heats) */}
      {rounds.length > 1 && (
        <QualificationSummary rounds={rounds} eventId={eventId} />
      )}

      <AddRoundModal
        open={showAddRound}
        onClose={() => { setShowAddRound(false); refetchRounds(); }}
        eventId={eventId}
        tournamentId={meetId}
        existingRounds={rounds}
        event={event}
      />

      {selectedRound && (
        <ResultEntryModal
          open={!!selectedRound}
          onClose={() => { setSelectedRound(null); qc.invalidateQueries({ queryKey: ["entries", selectedRound.id] }); }}
          round={selectedRound}
          event={event}
          tournamentId={meetId}
          isOrganizer={isOrganizer}
        />
      )}
    </div>
  );
}