import TeamPlayerListDownload from "@/components/tournament/TeamPlayerListDownload";
import TeamListUpload from "@/components/tournament/TeamListUpload";
import TeamPlayerInvite from "@/components/tournament/TeamPlayerInvite";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Users, UserPlus, X, CheckCircle2 } from "lucide-react";
import { skor } from "@/api/skorClient";
import { toast } from "sonner";

const STATUS_COLORS = {
  Confirmed: "bg-primary/20 text-primary",
  Paid: "bg-green-500/20 text-green-400",
  Partial: "bg-yellow-500/20 text-yellow-400",
  Pending: "bg-muted text-muted-foreground",
  Approved: "bg-green-500/20 text-green-400",
  Registered: "bg-blue-500/20 text-blue-400",
  Rejected: "bg-red-500/20 text-red-400",
};

const APPROVED_STATUSES = { has: (s) => ["approved", "confirmed", "paid", "registered"].includes(String(s || "").toLowerCase()) };

function ClubSquadModal({ team, tournamentId, onClose }) {
  const [adding, setAdding] = useState(null);
  const [added, setAdded] = useState(new Set());

  const { data: clubPlayers = [], isLoading } = useQuery({
    queryKey: ["club-squad", team.club_id || team.id],
    queryFn: () => {
      const id = team.club_id || team.id;
      return skor.entities.TeamPlayer.filter({ club_id: id }, "display_name", 200).catch(() => []);
    },
    enabled: !!(team.club_id || team.id),
  });

  const { data: existingPlayers = [] } = useQuery({
    queryKey: ["tournament-players-team", tournamentId, team.id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId, team_id: team.id }, "display_name", 200).catch(() => []),
    enabled: !!tournamentId && !!team.id,
  });

  const existingNames = new Set(existingPlayers.map(p => (p.display_name || "").toLowerCase()));

  const addPlayer = async (player) => {
    setAdding(player.id);
    try {
      await skor.entities.TournamentPlayer.create({
        tournament_id: tournamentId,
        team_id: team.id,
        display_name: player.display_name,
        player_id: player.player_id || player.id,
        photo_url: player.photo_url || "",
        position: player.position || "",
        jersey_number: player.jersey_number || null,
        player_email: player.player_email || "",
        status: "active",
        source: "tournament_registration",
      });
      setAdded(prev => new Set([...prev, player.id]));
      toast.success(`${player.display_name} added to tournament`);
    } catch {
      toast.error("Failed to add player");
    } finally {
      setAdding(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div>
            <p className="font-semibold">Add Squad Players</p>
            <p className="text-xs text-muted-foreground">{team.name} · {clubPlayers.length} club players</p>
          </div>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {isLoading && <p className="text-sm text-muted-foreground text-center py-8">Loading club squad...</p>}
          {!isLoading && clubPlayers.length === 0 && (
            <div className="text-center py-8">
              <Users className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No players found in this club's squad</p>
            </div>
          )}
          {clubPlayers.filter(p => p.status !== "released" && p.status !== "transferred").map(player => {
            const alreadyAdded = added.has(player.id) || existingNames.has((player.display_name || "").toLowerCase());
            return (
              <div key={player.id} className="flex items-center gap-3 p-3 bg-secondary rounded-xl">
                <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center shrink-0 overflow-hidden">
                  {player.photo_url ? <img src={player.photo_url} className="w-full h-full object-cover" alt={player.display_name} /> : <span className="text-sm font-bold">{(player.display_name || "?")[0]}</span>}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm truncate">{player.display_name}</p>
                  <p className="text-xs text-muted-foreground">{player.position || "Player"}{player.jersey_number ? ` · #${player.jersey_number}` : ""}</p>
                </div>
                {alreadyAdded ? (
                  <span className="flex items-center gap-1 text-xs font-bold text-green-400">
                    <CheckCircle2 className="w-4 h-4" /> Added
                  </span>
                ) : (
                  <button
                    onClick={() => addPlayer(player)}
                    disabled={adding === player.id}
                    className="text-xs font-bold bg-primary text-primary-foreground px-3 py-1.5 rounded-lg disabled:opacity-50"
                  >
                    {adding === player.id ? "..." : "Add"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="p-4 border-t border-border">
          <button onClick={onClose} className="w-full py-2 text-sm font-semibold border border-border rounded-xl hover:bg-secondary transition-colors">Done</button>
        </div>
      </div>
    </div>
  );
}

function RegisterPlayerModal({ team, tournamentId, onClose }) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [linking, setLinking] = useState(null);

  const searchPlayers = async (q) => {
    setSearch(q);
    if (q.trim().length < 2) { setResults([]); return; }
    setLoading(true);
    const [byName, byEmail] = await Promise.all([
      skor.entities.PlayerProfile.filter({ full_name: q }, "full_name", 10).catch(() => []),
      skor.entities.PlayerProfile.filter({ email: q }, "full_name", 10).catch(() => []),
    ]);
    const seen = new Set();
    setResults([...byName, ...byEmail].filter(p => { if (seen.has(p.id)) return false; seen.add(p.id); return true; }));
    setLoading(false);
  };

  const linkPlayer = async (profile) => {
    setLinking(profile.id);
    try {
      await skor.entities.TournamentPlayer.create({
        tournament_id: tournamentId,
        team_id: team.id,
        display_name: profile.full_name,
        profile_id: profile.id,
        photo_url: profile.photo_url || "",
        position: profile.primary_position || "",
        status: "active",
        source: "tournament_registration",
      });
      toast.success(`${profile.full_name} linked to ${team.name}`);
      onClose();
    } catch (e) {
      toast.error("Failed to link player");
    } finally {
      setLinking(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <p className="font-semibold">Register Player — {team.name}</p>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-3">
          <input
            value={search}
            onChange={e => searchPlayers(e.target.value)}
            placeholder="Search player by name or email..."
            className="w-full bg-secondary border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-primary/50"
          />
          {loading && <p className="text-xs text-muted-foreground text-center">Searching...</p>}
          {results.length > 0 && (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {results.map(p => (
                <div key={p.id} className="flex items-center gap-3 p-3 bg-secondary rounded-xl">
                  <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center shrink-0 overflow-hidden">
                    {p.photo_url ? <img src={p.photo_url} className="w-full h-full object-cover" alt={p.full_name} /> : <span className="text-sm font-bold">{(p.full_name||"?")[0]}</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm truncate">{p.full_name}</p>
                    <p className="text-xs text-muted-foreground">{p.primary_position || "Player"}</p>
                  </div>
                  <button
                    onClick={() => linkPlayer(p)}
                    disabled={linking === p.id}
                    className="text-xs font-bold bg-primary text-primary-foreground px-3 py-1.5 rounded-lg disabled:opacity-50"
                  >
                    {linking === p.id ? "..." : "Link"}
                  </button>
                </div>
              ))}
            </div>
          )}
          {search.trim().length >= 2 && !loading && results.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-2">No profiles found</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SeasonTeamsTab({ teams, registrationFee, tournamentId }) {
  const [registerTeam, setRegisterTeam] = useState(null);
  const [squadTeam, setSquadTeam] = useState(null);
  if (teams.length === 0) {
    return (
      <div className="text-center py-12 bg-card rounded-xl border border-border/50">
        <Users className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
        <p className="font-medium">No teams registered yet</p>
        <p className="text-sm text-muted-foreground mt-1">Use the registration link to invite teams</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {registerTeam && (
        <RegisterPlayerModal
          team={registerTeam}
          tournamentId={tournamentId}
          onClose={() => setRegisterTeam(null)}
        />
      )}
      {squadTeam && (
        <ClubSquadModal
          team={squadTeam}
          tournamentId={tournamentId}
          onClose={() => setSquadTeam(null)}
        />
      )}
      {teams.map((team, idx) => (
        <div key={team.id} className="flex flex-wrap gap-3 items-center justify-between p-4 bg-card rounded-xl border border-border/50">
          <div className="flex items-center gap-3">
            <span className="text-muted-foreground text-sm w-6">{idx + 1}</span>
            <div>
              <p className="font-semibold">{team.name}</p>
              {team.captain_name && <p className="text-xs text-muted-foreground">{team.captain_name}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <TeamPlayerInvite team={team} tournamentId={tournamentId} />
            <TeamListUpload team={team} tournamentId={tournamentId} /><TeamPlayerListDownload team={team} tournamentId={tournamentId}/>
            {tournamentId && (
              <button
                onClick={() => setRegisterTeam(team)}
                className="flex items-center gap-1 text-xs font-bold text-primary border border-primary/30 rounded-lg px-2.5 py-1.5 hover:bg-primary/10 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" /> Register Player
              </button>
            )}
            {tournamentId && APPROVED_STATUSES.has(team.registration_status) && (
              <button
                onClick={() => setSquadTeam(team)}
                className="flex items-center gap-1 text-xs font-bold text-green-400 border border-green-500/30 rounded-lg px-2.5 py-1.5 hover:bg-green-500/10 transition-colors"
              >
                <Users className="w-3.5 h-3.5" /> Add Squad
              </button>
            )}
            {registrationFee > 0 && (
              <span className="text-xs text-muted-foreground">
                ₦{(team.amount_paid || 0).toLocaleString()} / ₦{(team.amount_due || registrationFee).toLocaleString()}
              </span>
            )}
            <Badge className={`text-xs ${STATUS_COLORS[team.registration_status] || "bg-muted text-muted-foreground"}`}>
              {team.registration_status}
            </Badge>
          </div>
        </div>
      ))}
    </div>
  );
}