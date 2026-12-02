import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Users, CheckCircle2, ChevronDown, ChevronUp, UserPlus, Trophy, Calendar } from "lucide-react";
import { toast } from "sonner";
import SquadManagerPanel from "./SquadManagerPanel";
import { squadLimits } from "@/lib/competitionSquad";
import SquadDiagnosticPanel from "./SquadDiagnosticPanel";

const safe = (p, f = null) => p.catch(() => f);

const STATUS_STYLES = {
  approved: "bg-green-500/15 text-green-400 border-green-500/30",
  confirmed: "bg-green-500/15 text-green-400 border-green-500/30",
  Approved: "bg-green-500/15 text-green-400 border-green-500/30",
  Confirmed: "bg-green-500/15 text-green-400 border-green-500/30",
  Paid: "bg-green-500/15 text-green-400 border-green-500/30",
  paid: "bg-green-500/15 text-green-400 border-green-500/30",
  pending: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  Pending: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  rejected: "bg-red-500/15 text-red-400 border-red-500/30",
  Rejected: "bg-red-500/15 text-red-400 border-red-500/30",
};

const SQUAD_STATUS_STYLES = {
  not_submitted: "bg-muted text-muted-foreground border-border/50",
  "Not Submitted": "bg-muted text-muted-foreground border-border/50",
  submitted: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  Submitted: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  approved: "bg-green-500/15 text-green-400 border-green-500/30",
  Approved: "bg-green-500/15 text-green-400 border-green-500/30",
  rejected: "bg-red-500/15 text-red-400 border-red-500/30",
  Rejected: "bg-red-500/15 text-red-400 border-red-500/30",
};

export default function CompetitionRegistrationCard({ registration, clubId, clubPlayers = [], readOnly = false, canEditEntries = false }) {
  const [showSquad, setShowSquad] = useState(false);
  const [coachName, setCoachName] = useState(registration.season_coach_name || "");
  const [savingCoach, setSavingCoach] = useState(false);
  const saveCoach = async () => {
    setSavingCoach(true);
    try {
      await skor.entities.TeamRegistration.update(registration.id, { season_coach_name: coachName.trim() });
      qc.invalidateQueries({ queryKey: ["manager-club-regs"] });
      toast.success("Competition coach saved");
    } catch (error) { toast.error(error.message || "Could not save competition coach"); }
    finally { setSavingCoach(false); }
  };
  const [showDiagnostic, setShowDiagnostic] = useState(false);
  const qc = useQueryClient();

  // ── Resolve competition/tournament name ─────────────────────────────────
  const { data: competition } = useQuery({
    queryKey: ["reg-card-comp", registration.competition_id],
    queryFn: () => safe(
      skor.entities.Competition.filter({ id: registration.competition_id }).then(r => r?.[0] || null),
      null
    ),
    enabled: !!registration.competition_id,
    staleTime: 5 * 60 * 1000,
  });

  const { data: tournament } = useQuery({
    queryKey: ["reg-card-tour", registration.tournament_id],
    queryFn: () => safe(
      skor.entities.Tournament.filter({ id: registration.tournament_id }).then(r => r?.[0] || null),
      null
    ),
    enabled: !!registration.tournament_id,
    staleTime: 5 * 60 * 1000,
  });

  const { data: season } = useQuery({
    queryKey: ["reg-card-season", registration.season_id],
    queryFn: () => safe(
      skor.entities.Season.filter({ id: registration.season_id }).then(r => r?.[0] || null),
      null
    ),
    enabled: !!registration.season_id,
    staleTime: 5 * 60 * 1000,
  });

  // Resolved display names — never show raw IDs
  const competitionName =
    registration.competition_name ||
    competition?.name ||
    registration.tournament_name ||
    tournament?.name ||
    "Unknown Competition";

  const seasonName =
    registration.season_name ||
    season?.name ||
    (registration.season_year ? `Season ${registration.season_year}` : null);

  const eventLogo = competition?.logo_url || tournament?.logo_url || null;

  // Count tournament players for this specific team
  const { data: tournamentPlayers = [] } = useQuery({
    queryKey: ["comp-squad-count", registration.team_id],
    queryFn: () => registration.team_id
      ? safe(skor.entities.TournamentPlayer.filter({
          team_id: registration.team_id,
          ...(registration.tournament_id ? { tournament_id: registration.tournament_id } : {}),
        }, "jersey_number", 100), [])
      : Promise.resolve([]),
    enabled: !!registration.team_id,
  });

  const regStatus = registration.registration_status || registration.status || "pending";
  const squadStatus = registration.squad_submission_status || "not_submitted";
  const playerCount = tournamentPlayers.length;
  const submittedCount = registration.submitted_players_count || 0;
  const registrationApproved = ["approved", "confirmed", "paid"].includes(String(regStatus).toLowerCase());
  const squadLocked = String(squadStatus).toLowerCase() === "approved";
  const limits = squadLimits(tournament);

  const handleSubmitSquad = async () => {
    if (readOnly || !registration.id) return;
    if (!registrationApproved) {
      toast.error("The club must be approved before submitting a competition squad");
      return;
    }
    if (!playerCount) {
      toast.error("Add players to the squad before submitting");
      return;
    }
    if (limits.max && playerCount > limits.max) {
      toast.error(`This competition allows ${limits.max} players. Remove ${playerCount - limits.max} before submitting.`);
      setShowSquad(true);
      return;
    }
    if (limits.min && playerCount < limits.min) {
      toast.error(`This competition needs at least ${limits.min} players.`);
      return;
    }
    try {
      await skor.entities.TeamRegistration.update(registration.id, {
        squad_submission_status: "submitted",
        submitted_players_count: playerCount,
        players_submitted_at: new Date().toISOString(),
      });
      qc.invalidateQueries({ queryKey: ["manager-club-regs"] });
      toast.success("Squad submitted for approval!");
    } catch {
      toast.error("Failed to submit squad");
    }
  };

  return (
    <div className="bg-secondary border border-border/50 rounded-xl overflow-hidden">
      {/* Card header */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            {/* Logo or icon */}
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-border/40 flex items-center justify-center shrink-0 overflow-hidden">
              {eventLogo
                ? <img src={eventLogo} alt={competitionName} className="w-full h-full object-cover" />
                : <Trophy className="w-5 h-5 text-primary" />}
            </div>

            <div className="flex-1 min-w-0">
              {/* Competition name */}
              <p className="font-bold text-sm leading-tight truncate">{competitionName}</p>

              {/* Season + team name */}
              <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                {seasonName && (
                  <span className="flex items-center gap-1 text-xs text-primary font-medium">
                    <Calendar className="w-3 h-3" /> {seasonName}
                  </span>
                )}
                {registration.team_name && (
                  <span className="text-xs text-muted-foreground">
                    {seasonName ? "·" : ""} {registration.team_name}
                  </span>
                )}
              </div>

              {/* Registered date */}
              <p className="text-xs text-muted-foreground mt-0.5">
                Registered {registration.created_date
                  ? new Date(registration.created_date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
                  : "—"}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            <Badge className={`text-xs border ${STATUS_STYLES[regStatus] || "bg-muted text-muted-foreground border-border/50"}`}>
              {regStatus}
            </Badge>
            <Badge className={`text-xs border ${SQUAD_STATUS_STYLES[squadStatus] || "bg-muted text-muted-foreground border-border/50"}`}>
              Squad: {(squadStatus || "not_submitted").replace(/_/g, " ")}
            </Badge>
          </div>
        </div>

        {/* Squad stats row */}
        <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Users className="w-3 h-3" />
            <span className="font-semibold text-foreground">{playerCount}</span> players in squad
          </span>
          {squadStatus === "submitted" || squadStatus === "Submitted" ? (
            <span className="flex items-center gap-1 text-blue-400">
              <CheckCircle2 className="w-3 h-3" /> Submitted for approval
            </span>
          ) : squadStatus === "approved" || squadStatus === "Approved" ? (
            <span className="flex items-center gap-1 text-green-400">
              <CheckCircle2 className="w-3 h-3" /> Approved
            </span>
          ) : playerCount === 0 ? (
            <span className="text-amber-400">⚠ No players added yet</span>
          ) : (
            <span className="text-amber-400">⚠ Not yet submitted</span>
          )}
        </div>

        {registration.source_team_entry && <p className="mt-3 text-xs text-muted-foreground">This team is linked to the tournament. The organizer needs to reconcile its registration record before squad submission.</p>}
      {/* CTA prompt */}
        {playerCount === 0 && clubPlayers.length > 0 && (
          <div className="mt-2 p-2 rounded-lg bg-primary/5 border border-primary/20 text-xs text-primary">
            You have {clubPlayers.length} club player{clubPlayers.length !== 1 ? "s" : ""}. Import them into this competition squad.
          </div>
        )}
        {playerCount === 0 && clubPlayers.length === 0 && (
          <div className="mt-2 p-2 rounded-lg bg-muted text-xs text-muted-foreground">
            No club players yet. Add your first player to get started.
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div className="px-4 pb-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          className="gap-1.5"
          onClick={() => { setShowSquad(v => !v); setShowDiagnostic(false); }}
          disabled={!registrationApproved && !registration.source_team_entry}
        >
          {showSquad ? <ChevronUp className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
          {registration.source_team_entry ? (showSquad ? "Hide squad" : "View competition squad") : !registrationApproved ? "Awaiting Club Approval" : showSquad ? "Hide Squad" : squadLocked ? "View Squad" : (playerCount > 0 ? "Manage Squad" : "Add Players")}
        </Button>

        {!readOnly && registration.id && registrationApproved && playerCount > 0 && !squadLocked && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 border-green-600/40 text-green-400 hover:bg-green-500/10"
            onClick={handleSubmitSquad}
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Submit Squad
          </Button>
        )}

        <Button
          size="sm"
          variant="ghost"
          className="gap-1"
          disabled={readOnly || !registration.id}
          onClick={() => { setShowDiagnostic(v => !v); setShowSquad(false); }}
        >
          {showDiagnostic ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          Diagnose
        </Button>
      </div>

      {/* Diagnostic panel */}
      {!readOnly && registration.id && showDiagnostic && clubId && registration?.team_id && (
        <div className="border-t border-border/50 bg-background/50">
          <SquadDiagnosticPanel
            clubId={clubId}
            registration={registration}
            onFixed={() => {
              qc.invalidateQueries({ queryKey: ["comp-squad-count", registration.team_id] });
              setShowDiagnostic(false);
            }}
          />
        </div>
      )}

      <div className="border-t border-border/50 p-4 space-y-2">
        <label className="block text-sm font-semibold">Coach for this competition</label>
        <p className="text-xs text-muted-foreground">Record the coach here. Give dashboard access separately under Staff by inviting them as Coach.</p>
        <div className="flex gap-2"><input aria-label="Competition coach name" className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2" value={coachName} disabled={readOnly || squadLocked} onChange={event => setCoachName(event.target.value)} placeholder="Coach full name" />{!readOnly && !squadLocked && <Button disabled={savingCoach || !registration.id || !coachName.trim()} onClick={saveCoach}>{savingCoach ? "Saving..." : "Save coach"}</Button>}</div>
      </div>
      {/* Inline squad panel */}
      {showSquad && (
        <div className="border-t border-border/50 bg-background/50">
          <SquadManagerPanel
            registration={registration}
            clubId={clubId}
            clubPlayers={clubPlayers}
            tournamentPlayers={tournamentPlayers}
            readOnly={readOnly || squadLocked || !registration.id}
            canEditEntries={!squadLocked && (!readOnly || canEditEntries)}
            locked={squadLocked}
            canRequestChanges={squadLocked && (!readOnly || canEditEntries) && !!registration.id}
            onChanged={() => qc.invalidateQueries({ queryKey: ["comp-squad-count", registration.team_id] })}
            limits={limits}
          />
        </div>
      )}
    </div>
  );
}
