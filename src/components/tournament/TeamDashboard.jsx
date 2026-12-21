import { manageOrganizerTeam } from "@/lib/organizerTeamManagement";
import { withPlayerContacts } from "@/lib/playerContacts";
import TeamPlayerListDownload from "./TeamPlayerListDownload";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Plus, Trash2, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { removeCompetitionPlayer, squadLimits, squadSizeMessage } from "@/lib/competitionSquad";
import { fetchMyClubs } from "@/lib/clubHub";
import PlayerRegistrationLink from "./PlayerRegistrationLink";
import AddPlayerModal from "@/components/team/AddPlayerModal";
import { isSuperAdmin } from "@/lib/permissionEngine";

function getPlayerRegLockState(team) {
  const lock = team.player_registration_lock;
  if (lock === "global_lock") return { open: false, label: "🔒 Registration Locked (Tournament-wide)", color: "text-red-400" };
  if (lock === "locked") return { open: false, label: "🔒 Player Registration Locked", color: "text-red-400" };
  if (lock === "open") return { open: true, label: "✅ Player Registration Open", color: "text-green-400" };
  if (lock === "temporarily_reopened") {
    const expiry = team.player_reg_reopen_until ? new Date(team.player_reg_reopen_until) : null;
    const expired = expiry && expiry < new Date();
    if (expired) return { open: false, label: "🔒 Temporary Reopen Expired", color: "text-red-400" };
    const timeLeft = expiry ? ` (until ${expiry.toLocaleString("en-NG", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })})` : "";
    return { open: true, label: `⏳ Temporarily Reopened${timeLeft}`, color: "text-yellow-400" };
  }
  return { open: false, label: "🔒 Player Registration Locked", color: "text-red-400" };
}

export default function TeamDashboard({ teamId, tournament, onTeamDeleted }) {
  const { user } = useAuth();
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const queryClient = useQueryClient();

  const { data: team } = useQuery({
    queryKey: ["team-dashboard", teamId],
    queryFn: () => skor.entities.Team.get(teamId),
    enabled: !!teamId,
  });

  const isTeamManager = !!user && !!team && (
    user.id === team.manager_user_id ||
    (user.email && team.manager_email && user.email.toLowerCase() === team.manager_email.toLowerCase()) ||
    user.id === team.created_by ||
    isSuperAdmin(user)
  );

  const { data: myClubs = [] } = useQuery({ queryKey: ["my-clubs", user?.id], queryFn: fetchMyClubs, enabled: !!user?.id && !!team?.club_id });
  const canEditSquad = isTeamManager || (!!team?.club_id && myClubs.some(c => c.id === team.club_id && ["owner", "manager", "admin"].includes(String(c.role || "").toLowerCase())));
  const [removingId, setRemovingId] = useState(null);
  const removePlayer = async (p) => {
    if (!window.confirm(`Remove ${p.display_name} from this competition squad?`)) return;
    setRemovingId(p.id);
    try {
      await removeCompetitionPlayer(p.id);
      queryClient.invalidateQueries({ queryKey: ["team-players", teamId] });
      toast.success(`${p.display_name} removed`);
    } catch (e) { toast.error(e.message); } finally { setRemovingId(null); }
  };

  const { data: pendingClaims = [] } = useQuery({
    queryKey: ["team-pending-claims", teamId],
    queryFn: () => skor.entities.TournamentPlayer.filter({ team_id: teamId, claim_status: "pending" }, "", 50),
    enabled: !!teamId && isTeamManager,
  });

  const approveClaimMutation = useMutation({
    mutationFn: async (player) => {
      // Resolve (or create) a real PlayerProfile for the requester and
      // link to *that* id -- matches the pattern used everywhere else
      // profile_id is read, rather than any raw auth id.
      let profileId = null;
      const existing = await skor.entities.PlayerProfile.filter({ user_id: player.claimed_by_user_id });
      if (existing.length > 0) {
        profileId = existing[0].id;
      } else {
        const created = await skor.entities.PlayerProfile.create({
          user_id: player.claimed_by_user_id,
          full_name: player.claim_requester_name || player.display_name,
          is_public: true,
        });
        profileId = created.id;
      }
      return skor.entities.TournamentPlayer.update(player.id, {
        claim_status: "claimed",
        profile_id: profileId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-pending-claims", teamId] });
      toast.success("Claim approved");
    },
  });

  const rejectClaimMutation = useMutation({
    mutationFn: (player) =>
      skor.entities.TournamentPlayer.update(player.id, {
        claim_status: "unclaimed",
        claimed_by_user_id: null,
        claim_requester_name: null,
        claim_requester_email: null,
        claim_requested_at: null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-pending-claims", teamId] });
      toast.success("Claim rejected");
    },
  });

  const { data: players = [] } = useQuery({
    queryKey: ["team-players", teamId],
    queryFn: async () => withPlayerContacts("tournament_players", await skor.entities.TournamentPlayer.filter({ team_id: teamId })),
    enabled: !!teamId,
  });

  const { data: standing } = useQuery({
    queryKey: ["team-standing", teamId, tournament?.id],
    queryFn: () => skor.entities.Standing.filter({ team_id: teamId, tournament_id: tournament?.id }),
    enabled: !!teamId && !!tournament?.id,
    select: d => d[0] || null,
  });

  const { data: fixtures = [] } = useQuery({
    queryKey: ["team-fixtures", teamId, tournament?.id],
    queryFn: async () => {
      if (!teamId || !tournament?.id) return [];
      const matches = await skor.entities.Match.filter({ tournament_id: tournament.id }, "-match_date", 200);
      return matches.filter(m => m.home_team_id === teamId || m.away_team_id === teamId);
    },
    enabled: !!teamId && !!tournament?.id,
  });

  const { data: redCardEvents = [] } = useQuery({
    queryKey: ["team-red-cards", teamId],
    queryFn: () => skor.entities.MatchEvent.filter({ team_id: teamId, event_type: "red_card" }, "minute", 200),
    enabled: !!teamId,
  });

  const { data: yellowCardEvents = [] } = useQuery({
    queryKey: ["team-yellow-cards", teamId],
    queryFn: () => skor.entities.MatchEvent.filter({ team_id: teamId, event_type: "yellow_card" }, "minute", 200),
    enabled: !!teamId,
  });

  // Identify suspended players (red card or 2 yellow cards)
  const suspendedPlayers = new Map();
  redCardEvents.forEach(e => {
    if (!suspendedPlayers.has(e.player_id)) {
      suspendedPlayers.set(e.player_id, { name: e.player_name, reason: "Red card" });
    }
  });
  yellowCardEvents.forEach(e => {
    const count = yellowCardEvents.filter(y => y.player_id === e.player_id).length;
    if (count >= 2 && !suspendedPlayers.has(e.player_id)) {
      suspendedPlayers.set(e.player_id, { name: e.player_name, reason: "2 yellow cards" });
    }
  });

  if (!team) return null;

  const isApproved = team.registration_status === "Confirmed";
  const lockState = getPlayerRegLockState(team);
  const canAddPlayers = isApproved; // Team manager can add players anytime once approved

  const handleDeleteTeam = async () => {
    if (!window.confirm(`Are you sure you want to delete "${team.name}"? This cannot be undone.`)) {
      return;
    }

    try {
      setIsDeleting(true);
      await manageOrganizerTeam(team.tournament_id, teamId, "delete");
      toast.success("Team deleted successfully");
      queryClient.invalidateQueries();
      if (onTeamDeleted) {
        onTeamDeleted();
      }
    } catch (error) {
      console.error("Delete team error:", error);
      toast.error(error.message || "Failed to delete team");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Suspensions Alert */}
      {suspendedPlayers.size > 0 && (
        <div className="rounded-2xl p-4 bg-destructive/10 border border-destructive/30">
          <h3 className="font-semibold text-destructive mb-2">⚠️ Player Suspensions</h3>
          <div className="space-y-1 text-sm">
            {Array.from(suspendedPlayers.values()).map((player, i) => (
              <p key={i} className="text-destructive/80">{player.name} — {player.reason}</p>
            ))}
          </div>
        </div>
      )}

      {/* Pending Profile Claim Requests -- team manager or admin only */}
      {isTeamManager && pendingClaims.length > 0 && (
        <div className="rounded-2xl p-4 bg-primary/5 border border-primary/20">
          <h3 className="font-semibold mb-3 flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-primary" /> Pending Profile Claims
          </h3>
          <div className="space-y-2">
            {pendingClaims.map(player => (
              <div key={player.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-card border border-border flex-wrap">
                <div>
                  <p className="text-sm font-medium">{player.display_name}</p>
                  <p className="text-xs text-muted-foreground">
                    Requested by {player.claim_requester_name || "a SKOR user"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => approveClaimMutation.mutate(player)}
                    disabled={approveClaimMutation.isPending}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
                  >
                    <UserCheck className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => rejectClaimMutation.mutate(player)}
                    disabled={rejectClaimMutation.isPending}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border text-muted-foreground disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Current Standing */}
      {standing && (
        <div className="rounded-2xl p-5 bg-card border border-border">
          <h3 className="font-semibold text-lg mb-4">League Standing</h3>
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-2xl font-bold text-primary">{standing.points || 0}</p>
              <p className="text-xs text-muted-foreground">Points</p>
            </div>
            <div>
              <p className="text-2xl font-bold">
                {(standing.played || 0)}W-{(standing.drawn || 0)}D-{(standing.lost || 0)}L
              </p>
              <p className="text-xs text-muted-foreground">Record</p>
            </div>
            <div>
              <p className="text-2xl font-bold">
                {(standing.goals_for || 0)}:{(standing.goals_against || 0)}
              </p>
              <p className="text-xs text-muted-foreground">GF:GA</p>
            </div>
          </div>
        </div>
      )}

      {/* Upcoming Fixtures */}
      {fixtures.filter(m => m.status === "Scheduled").length > 0 && (
        <div className="rounded-2xl p-5 bg-card border border-border">
          <h3 className="font-semibold text-lg mb-4">Upcoming Fixtures</h3>
          <div className="space-y-2">
            {fixtures.filter(m => m.status === "Scheduled").map(m => (
              <div key={m.id} className="flex items-center justify-between p-3 bg-secondary rounded-lg text-sm">
                <div className="flex-1">
                  <p className="font-medium">
                    {m.home_team_id === teamId ? m.home_team_name : m.away_team_name} vs {m.home_team_id === teamId ? m.away_team_name : m.home_team_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {m.match_date ? new Date(m.match_date).toLocaleDateString() : "TBD"}
                    {m.match_time ? ` at ${m.match_time}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Past Results */}
      {fixtures.filter(m => m.status === "Completed").length > 0 && (
        <div className="rounded-2xl p-5 bg-card border border-border">
          <h3 className="font-semibold text-lg mb-4">Past Results</h3>
          <div className="space-y-2">
            {fixtures.filter(m => m.status === "Completed").map(m => {
              const isHome = m.home_team_id === teamId;
              const myScore = isHome ? m.home_score : m.away_score;
              const oppScore = isHome ? m.away_score : m.home_score;
              const oppName = isHome ? m.away_team_name : m.home_team_name;
              const result = myScore > oppScore ? "W" : myScore < oppScore ? "L" : "D";
              const resultColor = result === "W" ? "text-green-400" : result === "L" ? "text-red-400" : "text-yellow-400";
              return (
                <div key={m.id} className="flex items-center justify-between p-3 bg-secondary rounded-lg text-sm">
                  <div className="flex-1">
                    <p className="font-medium">vs {oppName}</p>
                    <p className="text-xs text-muted-foreground">
                      {m.match_date ? new Date(m.match_date).toLocaleDateString() : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{myScore ?? "—"} – {oppScore ?? "—"}</span>
                    <span className={`font-heading text-lg font-bold ${resultColor}`}>{result}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Team Status */}
      <div className="rounded-2xl p-5 bg-card border border-border">
        <h3 className="font-heading text-lg mb-4">{team.name}</h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Registration Status</span>
            <span className="text-sm font-semibold">
              {team.registration_status === "Confirmed" ? (
                <span className="text-green-600">✅ APPROVED</span>
              ) : team.registration_status === "Pending" ? (
                <span className="text-yellow-600">⏳ PENDING APPROVAL</span>
              ) : (
                <span className="text-red-600">❌ REJECTED</span>
              )}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Payment Status</span>
            <span className="text-sm font-semibold">
              {team.payment_status === "fully_paid" ? (
                <span className="text-green-600">💚 PAID</span>
              ) : team.payment_status === "pending_manual" ? (
                <span className="text-yellow-600">⏳ AWAITING PAYMENT</span>
              ) : (
                <span className="text-blue-600">🔄 {team.payment_status || "PENDING"}</span>
              )}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Player Registration</span>
            <span className={`text-sm font-semibold ${lockState.color}`}>{lockState.label}</span>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-border">
            <span className="text-sm text-muted-foreground">Players</span>
            <span className={`text-sm font-semibold ${squadSizeMessage(players.length, squadLimits(tournament)).tone === "bad" ? "text-red-400" : ""}`}>{players.length}{squadLimits(tournament).max ? ` / ${squadLimits(tournament).max}` : ""}</span>
          </div>

          <button
            onClick={handleDeleteTeam}
            disabled={isDeleting}
            className="w-full mt-4 py-2 px-4 rounded-lg bg-destructive text-destructive-foreground font-medium hover:bg-destructive/90 transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" />
            {isDeleting ? "Deleting..." : "Delete Team"}
          </button>
          </div>
          </div>

      {/* Player Registration Link */}
      {isApproved && (
        <PlayerRegistrationLink team={team} tournament={tournament} />
      )}

      {/* Add Player Manually */}
      {canAddPlayers && (
        <div className="rounded-2xl p-5 bg-card border border-border">
          <button
            onClick={() => setShowAddPlayer(true)}
            className="w-full py-3 px-4 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-all flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Player Manually
          </button>
        </div>
      )}

      {/* Add Player Modal */}
      {team && tournament && (
        <AddPlayerModal
          open={showAddPlayer}
          onClose={() => setShowAddPlayer(false)}
          team={team}
          tournament={tournament}
        />
      )}

      {/* Players List */}
      {players.length > 0 && (
        <div className="rounded-2xl p-5 bg-card border border-border">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-lg">Registered Players</h3>{(() => { const m = squadSizeMessage(players.length, squadLimits(tournament)); return m.tone !== "ok" ? <p className={`mt-1 text-xs ${m.tone === "bad" ? "text-red-400" : "text-amber-300"}`}>{m.text}</p> : null; })()}</div>{isTeamManager&&<TeamPlayerListDownload team={team} tournamentId={tournament?.id}/>}</div>
          <div className="space-y-2">
            {players.map(p => (
              <div key={p.id} className="flex items-center justify-between p-3 bg-secondary rounded-lg">
                <div>
                  <p className="font-medium">{p.display_name}</p>
                  <p className="text-xs text-muted-foreground">{p.position || "Position TBD"}</p>
                  {p.player_email && (
                    <p className="text-xs text-muted-foreground/60 mt-0.5">{p.player_email}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {p.claim_status === "claimed" && (
                    <span className="text-xs text-green-400 font-semibold">✅ Claimed</span>
                  )}
                  {(p.claim_status === "unclaimed" || p.claim_status === "pending") && p.player_email && (
                    <span className="text-xs text-yellow-400 font-semibold">⏳ Pending</span>
                  )}
                  {p.jersey_number && <span className="font-bold text-lg">#{p.jersey_number}</span>}
                  {canEditSquad && <button type="button" onClick={() => removePlayer(p)} disabled={removingId === p.id} aria-label={`Remove ${p.display_name}`} className="grid h-10 w-10 place-items-center rounded-lg text-red-300 hover:bg-red-500/10 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}