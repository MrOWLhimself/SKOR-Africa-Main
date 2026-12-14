import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X } from "lucide-react";
import { skor } from "@/api/skorClient";
import { deleteEvent } from "@/services/data/eventService";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMatchEvents } from "@/hooks/useMatchEvents";
import { toast } from "sonner";
import { recordResultEvent, setCoreMatchResult } from "@/lib/coreMatchService";

const EVENT_TYPES = [
  { key: "goal", label: "Goals", color: "bg-green-500" },
  { key: "penalty_goal", label: "Penalties", color: "bg-green-600" },
  { key: "yellow_card", label: "Yellow Cards", color: "bg-yellow-400" },
  { key: "red_card", label: "Red Cards", color: "bg-red-500" },
  { key: "sub_on", label: "Substitutions", color: "bg-blue-500" },
  { key: "own_goal", label: "Own Goals", color: "bg-red-300" },
  { key: "foul", label: "Fouls", color: "bg-orange-500" },
];

function TeamResultSection({ team, teamId, match, tournamentId, events = [], onScore }) {
  const [activeEventType, setActiveEventType] = useState("goal");
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState("");
  const [assistPlayer, setAssistPlayer] = useState("");
  const [subOnPlayer, setSubOnPlayer] = useState("");
  const [subOffPlayer, setSubOffPlayer] = useState("");
  const [minute, setMinute] = useState("");
  const qc = useQueryClient();

  const { data: players = [] } = useQuery({
    queryKey: ["team-players", teamId],
    queryFn: () => skor.entities.TournamentPlayer.filter({ team_id: teamId, tournament_id: tournamentId }),
    enabled: !!teamId,
  });

  const teamEvents = events.filter(e => e.team_id === teamId && e.event_type === activeEventType);

  const handleAddEvent = async () => {
    if (!selectedPlayer || !minute) {
      toast.error("Please select player and minute");
      return;
    }

    // Validate player belongs to the team
    const player = players.find(p => p.id === selectedPlayer);
    if (!player || player.team_id !== teamId) {
      toast.error("Player does not belong to this team");
      return;
    }

    const eventData = {
      match_id: match.id,
      tournament_id: tournamentId,
      team_id: teamId,
      player_id: player?.player_id || selectedPlayer,
      tournament_player_id: selectedPlayer,
      player_name: player?.display_name || "",
      event_type: activeEventType,
      minute: parseInt(minute),
    };

    // Add assist for goals
    if ((activeEventType === "goal" || activeEventType === "penalty_goal") && assistPlayer) {
      const assistP = players.find(p => p.id === assistPlayer);
      eventData.related_player_id = assistP?.player_id || assistPlayer;
      eventData.related_tournament_player_id = assistPlayer;
      eventData.related_player_name = assistP?.display_name || "";
    }

    // Add substitution details
    if (activeEventType === "sub_on" && subOffPlayer) {
      const subOffP = players.find(p => p.id === subOffPlayer);
      eventData.related_player_id = subOffP?.player_id || subOffPlayer;
      eventData.related_tournament_player_id = subOffPlayer;
      eventData.related_player_name = subOffP?.display_name || "";
    }

    if (activeEventType === "sub_off" && subOnPlayer) {
      const subOnP = players.find(p => p.id === subOnPlayer);
      eventData.related_player_id = subOnP?.player_id || subOnPlayer;
      eventData.related_tournament_player_id = subOnPlayer;
      eventData.related_player_name = subOnP?.display_name || "";
    }

    try {
      const saved = await recordResultEvent(eventData);
      qc.invalidateQueries({ queryKey: ["match-events", match.id] });
      qc.invalidateQueries({ queryKey: ["match", match.id] });
      if (saved?.score) onScore?.(saved.score);
      setSelectedPlayer("");
      setAssistPlayer("");
      setSubOnPlayer("");
      setSubOffPlayer("");
      setMinute("");
      setShowAddEvent(false);
      toast.success("Event added!");
    } catch (error) {
      toast.error(error?.message || "Could not add the event");
    }
  };

  const handleDeleteEvent = async (eventId) => {
    try {
      await deleteEvent(eventId);
      // Invalidate all affected queries after event deletion + stats recalc
      qc.invalidateQueries({ queryKey: ["match-events", match.id] });
      qc.invalidateQueries({ queryKey: ["tournament-standings", tournamentId] });
      qc.invalidateQueries({ queryKey: ["top-scorers", tournamentId] });
      qc.invalidateQueries({ queryKey: ["group-standings", tournamentId] });
      qc.invalidateQueries({ queryKey: ["tournament-table", tournamentId] });
      toast.success("Event removed and stats updated!");
    } catch (error) {
      toast.error(error?.message || "Failed to remove event");
    }
  };

  return (
    <div className="mb-6 rounded-xl overflow-hidden" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)" }}>
      {/* Team header */}
      <div className="px-4 py-3 font-heading font-bold text-lg" style={{ background: "#0D1117", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        {team === "home" ? match.home_team_name : match.away_team_name}
      </div>

      {/* Event type tabs */}
      <div className="flex overflow-x-auto gap-1 px-3 pt-3 no-scrollbar">
        {EVENT_TYPES.map(et => (
          <button
            key={et.key}
            onClick={() => setActiveEventType(et.key)}
            className="shrink-0 px-3 py-1.5 text-xs font-bold uppercase tracking-wide rounded-lg transition-all"
            style={{
              background: activeEventType === et.key ? et.color : "rgba(255,255,255,0.05)",
              color: activeEventType === et.key ? (et.key.includes("yellow") ? "#000" : "#fff") : "rgba(255,255,255,0.5)",
            }}
          >
            {et.label}
          </button>
        ))}
      </div>

      {/* Events list */}
      <div className="px-4 py-3 space-y-2 max-h-48 overflow-y-auto">
        {teamEvents.length === 0 ? (
          <p className="text-xs text-center py-4" style={{ color: "rgba(255,255,255,0.3)" }}>No events yet</p>
        ) : (
          teamEvents.map(evt => (
            <div key={evt.id} className="flex items-center justify-between p-2 rounded-lg" style={{ background: "rgba(255,255,255,0.04)" }}>
              <div>
                <p className="text-sm font-semibold text-white">{evt.player_name}</p>
                <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>{evt.minute}'</p>
              </div>
              <button
                onClick={() => handleDeleteEvent(evt.id)}
                className="p-1 rounded hover:bg-destructive/20"
              >
                <X className="w-4 h-4 text-destructive" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Add event button */}
      <div className="px-4 pb-3">
        {!showAddEvent ? (
          <button
            onClick={() => setShowAddEvent(true)}
            className="w-full py-2 rounded-lg font-bold text-sm"
            style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}
          >
            + Add Event
          </button>
        ) : (
          <div className="space-y-3 p-3 rounded-lg" style={{ background: "rgba(255,255,255,0.04)" }}>
            {/* Main player */}
            <div>
              <label className="text-xs font-bold uppercase mb-1 block text-foreground">
                {activeEventType === "sub_on" ? "Player In" : activeEventType === "sub_off" ? "Player Out" : "Player"}
              </label>
              <select
                value={selectedPlayer}
                onChange={(e) => setSelectedPlayer(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-secondary border border-border text-foreground text-sm"
              >
                <option value="">— Select Player —</option>
                {players.map(p => (
                  <option key={p.id} value={p.id}>{p.display_name}</option>
                ))}
              </select>
            </div>

            {/* Assist for goals */}
            {(activeEventType === "goal" || activeEventType === "penalty_goal") && (
              <div>
                <label className="text-xs font-bold uppercase mb-1 block text-foreground">Assist (Optional)</label>
                <select
                  value={assistPlayer}
                  onChange={(e) => setAssistPlayer(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-secondary border border-border text-foreground text-sm"
                >
                  <option value="">— No Assist —</option>
                  {players.map(p => (
                    <option key={p.id} value={p.id}>{p.display_name}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Substitution pairing */}
            {activeEventType === "sub_on" && (
              <div>
                <label className="text-xs font-bold uppercase mb-1 block text-foreground">Player Out</label>
                <select
                  value={subOffPlayer}
                  onChange={(e) => setSubOffPlayer(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-secondary border border-border text-foreground text-sm"
                >
                  <option value="">— Select Player —</option>
                  {players.map(p => (
                    <option key={p.id} value={p.id}>{p.display_name}</option>
                  ))}
                </select>
              </div>
            )}

            {activeEventType === "sub_off" && (
              <div>
                <label className="text-xs font-bold uppercase mb-1 block text-foreground">Player In</label>
                <select
                  value={subOnPlayer}
                  onChange={(e) => setSubOnPlayer(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-secondary border border-border text-foreground text-sm"
                >
                  <option value="">— Select Player —</option>
                  {players.map(p => (
                    <option key={p.id} value={p.id}>{p.display_name}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Minute */}
            <div>
              <label className="text-xs font-bold uppercase mb-1 block text-foreground">Minute</label>
              <Input
                type="number"
                min="0"
                max="120"
                placeholder="Minute"
                value={minute}
                onChange={(e) => setMinute(e.target.value)}
              />
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowAddEvent(false)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleAddEvent}
                className="flex-1"
                style={{ background: "#BFFE00", color: "#000" }}
              >
                Add
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ComprehensiveMatchResultModal({ open, onOpenChange, match, tournamentId }) {
  const [homeScore, setHomeScore] = useState(match?.home_score || "");
  const [awayScore, setAwayScore] = useState(match?.away_score || "");
  const [matchStatus, setMatchStatus] = useState("Completed");
  const [motmName, setMotmName] = useState(match?.man_of_match_name || "");
  const [motmPlayerId, setMotmPlayerId] = useState(match?.man_of_match_player_id || "");
  const [confirmedAppearances, setConfirmedAppearances] = useState(new Set());
  const [startingPlayers, setStartingPlayers] = useState(new Set());
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const { data: canonicalEvents = [] } = useMatchEvents(match?.id, {
    enabled: open && !!match?.id,
    isLive: String(match?.status || "").toLowerCase() === "live",
  });

  const { data: homeSquad = [] } = useQuery({
    queryKey: ["motm-squad", match?.home_team_id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ team_id: match.home_team_id, tournament_id: tournamentId }),
    enabled: open && !!match?.home_team_id,
  });
  const { data: awaySquad = [] } = useQuery({
    queryKey: ["motm-squad", match?.away_team_id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ team_id: match.away_team_id, tournament_id: tournamentId }),
    enabled: open && !!match?.away_team_id,
  });
  const bothSquads = [...homeSquad, ...awaySquad];

  const { data: appearanceRecords = [] } = useQuery({
    queryKey: ["match-player-records-editor", match?.id],
    queryFn: async () => {
      const { data, error } = await skor.supabase.from("player_match_records").select("tournament_player_id,is_starter,verification_status").eq("match_id", match.id).eq("appearance_confirmed", true);
      if (error) throw error;
      return data || [];
    },
    enabled: open && !!match?.id,
  });

  useEffect(() => {
    if (!open) return;
    setConfirmedAppearances(new Set(appearanceRecords.map(row => row.tournament_player_id).filter(Boolean)));
    setStartingPlayers(new Set(appearanceRecords.filter(row => row.is_starter).map(row => row.tournament_player_id).filter(Boolean)));
  }, [open, appearanceRecords]);

  const calculateScoresFromGoals = () => {
    const cachedEvents = qc.getQueryData(["match-events", match?.id]) || [];
    const goalEvents = cachedEvents.filter(e => ["goal", "penalty_goal", "own_goal"].includes(e.event_type));
    let homeGoals = 0;
    let awayGoals = 0;
    goalEvents.forEach(goal => {
      if (goal.team_id === match.home_team_id) homeGoals++;
      else if (goal.team_id === match.away_team_id) awayGoals++;
    });
    return { homeGoals, awayGoals };
  };

  useEffect(() => {
    if (open) {
      setHomeScore(match?.home_score ?? 0);
      setAwayScore(match?.away_score ?? 0);
      setMatchStatus("Completed");
    }
  }, [open, match]);

  const handleSaveScore = async () => {
    setSaving(true);
    try {
      await setCoreMatchResult(
        match.id,
        Number(homeScore) || 0,
        Number(awayScore) || 0,
        matchStatus || match?.status || "Completed",
      );

      if (match.waug_event_id) {
        await qc.invalidateQueries({ queryKey: ["match", match.id] });
        await qc.invalidateQueries({ queryKey: ["tournament-matches-public", match.tournament_id] });
        toast.success("Result submitted for Games verification.");
        onOpenChange(false);
        return;
      }

      // Saved directly rather than through updateMatchResult's payload --
      // that function only forwards score/status fields, so MOTM would
      // otherwise be silently dropped.
      await skor.entities.Match.update(match.id, {
        man_of_match_name: motmName || null,
        man_of_match_player_id: motmPlayerId || null,
      });

      const selectedPlayers = bothSquads.filter(player => confirmedAppearances.has(player.id));
      if (selectedPlayers.length > 0) {
        const payload = selectedPlayers.map(player => ({
          match_id: match.id,
          tournament_id: tournamentId,
          team_id: player.team_id,
          tournament_player_id: player.id,
          profile_id: player.profile_id || null,
          player_name: player.display_name,
          appearance_confirmed: true,
          is_starter: startingPlayers.has(player.id),
          entered_minute: startingPlayers.has(player.id) ? 0 : null,
          evidence_type: "organizer_confirmation",
          notes: "Confirmed in Match Result Editor",
        }));
        const { error } = await skor.supabase.from("player_appearance_confirmations").upsert(payload, { onConflict: "match_id,tournament_player_id" });
        if (error) throw error;
      }
      const { data: savedConfirmations, error: confirmationReadError } = await skor.supabase.from("player_appearance_confirmations").select("id,tournament_player_id").eq("match_id", match.id);
      if (confirmationReadError) throw confirmationReadError;
      const removedIds = (savedConfirmations || []).filter(row => !confirmedAppearances.has(row.tournament_player_id)).map(row => row.id);
      if (removedIds.length > 0) {
        const { error } = await skor.supabase.from("player_appearance_confirmations").delete().in("id", removedIds);
        if (error) throw error;
      }
      // MOTM totals are synchronized centrally from the match_player_awards ledger.
      
      // Invalidate all related queries for instant UI refresh
      qc.invalidateQueries({ queryKey: ["match", match.id] });
      qc.invalidateQueries({ queryKey: ["tournament-matches-public", match.tournament_id] });
      qc.invalidateQueries({ queryKey: ["match-events", match.id] });
      qc.invalidateQueries({ queryKey: ["tournament-standings", tournamentId] });
      qc.invalidateQueries({ queryKey: ["tournament-teams", tournamentId] });
      qc.invalidateQueries({ queryKey: ["tournament"] });
      qc.invalidateQueries({ queryKey: ["tournament-matches", tournamentId] });
      qc.invalidateQueries({ queryKey: ["tournament-table", tournamentId] });
      qc.invalidateQueries({ queryKey: ["top-scorers", tournamentId] });
      qc.invalidateQueries({ queryKey: ["group-standings", tournamentId] });
      qc.invalidateQueries({ queryKey: ["match-player-records-editor", match.id] });
      qc.invalidateQueries({ queryKey: ["player-match-records"] });
      
      toast.success("Match saved! All stats updated.");
      setTimeout(() => onOpenChange(false), 500);
    } catch (error) {
      console.error(error);
      toast.error("Failed to save match");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Match Result Editor</DialogTitle>
        </DialogHeader>

        {/* Score and Status section */}
         <div className="space-y-4 mb-6">
           <div className="grid grid-cols-2 gap-4 p-4 rounded-lg" style={{ background: "rgba(191,254,0,0.08)" }}>
             <div>
               <label className="text-xs font-bold uppercase mb-2 block">{match?.home_team_name}</label>
               <Input
                 type="number"
                 min="0"
                 value={homeScore}
                 onChange={e => setHomeScore(e.target.value)}
                 className="text-2xl text-center font-bold h-14 bg-secondary"
               />
             </div>
             <div>
               <label className="text-xs font-bold uppercase mb-2 block">{match?.away_team_name}</label>
               <Input
                 type="number"
                 min="0"
                 value={awayScore}
                 onChange={e => setAwayScore(e.target.value)}
                 className="text-2xl text-center font-bold h-14 bg-secondary"
               />
             </div>
           </div>

           {/* Set Result is a direct final-score publication path for organizer-entered results. */}
           <div className="p-4 rounded-lg" style={{ background: "rgba(255,255,255,0.04)" }}>
             <label className="text-xs font-bold uppercase mb-2 block">Result Action</label>
             <div className="w-full px-3 py-2 rounded-lg bg-secondary border border-border text-foreground text-sm font-semibold">
               Publish as Completed / Full Time
             </div>
             <p className="mt-2 text-[11px] text-muted-foreground">This publishes the score immediately. It does not fabricate scorers, assists, cards, passes or player statistics.</p>
           </div>
         </div>

        {/* Home team events */}
        <TeamResultSection
          onScore={(sc) => { if (sc.home_score > (Number(homeScore) || 0)) setHomeScore(sc.home_score); if (sc.away_score > (Number(awayScore) || 0)) setAwayScore(sc.away_score); }}
          team="home"
          teamId={match?.home_team_id}
          match={match}
          tournamentId={tournamentId}
          events={canonicalEvents}
        />

        {/* Away team events */}
        <TeamResultSection
          onScore={(sc) => { if (sc.home_score > (Number(homeScore) || 0)) setHomeScore(sc.home_score); if (sc.away_score > (Number(awayScore) || 0)) setAwayScore(sc.away_score); }}
          team="away"
          teamId={match?.away_team_id}
          match={match}
          tournamentId={tournamentId}
          events={canonicalEvents}
        />

        {/* Man of the Match */}
        <div className="mt-6 p-4 rounded-lg" style={{ background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.15)" }}>
          <label className="text-xs font-bold uppercase mb-2 block">⭐ Man of the Match</label>
          <Input
            value={motmName}
            onChange={(e) => { setMotmName(e.target.value); setMotmPlayerId(""); }}
            placeholder="Type a name, or pick from either squad below"
            className="bg-secondary mb-3"
          />
          {bothSquads.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {bothSquads.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => { setMotmPlayerId(p.id); setMotmName(p.display_name); }}
                  className="text-xs px-2.5 py-1 rounded-full border transition-colors"
                  style={motmPlayerId === p.id
                    ? { borderColor: "#BFFE00", background: "rgba(191,254,0,0.15)", color: "#BFFE00" }
                    : { borderColor: "rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.6)" }}
                >
                  {p.display_name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 rounded-xl border border-border bg-secondary/30 p-4">
          <div className="mb-3">
            <p className="text-sm font-bold">Confirm player appearances</p>
            <p className="mt-1 text-xs text-muted-foreground">Check every player who entered this match. Mark starters separately. Registered squad members are not counted automatically.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              [match?.home_team_name, homeSquad],
              [match?.away_team_name, awaySquad],
            ].map(([teamName, squad]) => <div key={teamName} className="rounded-lg border border-border p-3"><p className="mb-2 text-xs font-bold uppercase">{teamName}</p><div className="max-h-56 space-y-2 overflow-y-auto">{squad.map(player => <div key={player.id} className="flex items-center gap-2 rounded-lg bg-background/50 p-2 text-xs"><input type="checkbox" checked={confirmedAppearances.has(player.id)} onChange={() => setConfirmedAppearances(current => { const next = new Set(current); next.has(player.id) ? next.delete(player.id) : next.add(player.id); return next; })} aria-label={`Confirm ${player.display_name} appearance`} /><span className="min-w-0 flex-1 truncate">{player.display_name}</span><label className="flex items-center gap-1 text-[10px] text-muted-foreground"><input type="checkbox" disabled={!confirmedAppearances.has(player.id)} checked={startingPlayers.has(player.id)} onChange={() => setStartingPlayers(current => { const next = new Set(current); next.has(player.id) ? next.delete(player.id) : next.add(player.id); return next; })} /> Starter</label></div>)}</div></div>)}
          </div>
        </div>

        {/* Save button */}
         <Button
           onClick={handleSaveScore}
           disabled={saving}
           className="w-full mt-4"
         >
           {saving ? "Saving..." : "Save"}
         </Button>
      </DialogContent>
    </Dialog>
  );
}
