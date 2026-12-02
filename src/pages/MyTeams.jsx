import React, { useState } from "react";
import { getMyCompetitionEntries } from "@/lib/playerContacts";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, Trophy, Plus, Shield, ChevronRight } from "lucide-react";
import TeamDashboard from "@/components/tournament/TeamDashboard";
import TeamSquadManager from "@/components/team/TeamSquadManager";
import CreateTeamModal from "@/components/team/CreateTeamModal";
import ConvertToClubButton from "@/components/team/ConvertToClubButton";

export default function MyTeams() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState(() => searchParams.get("team"));
  const [squadTeam, setSquadTeam] = useState(null); // team for squad manager

  // Permanent clubs. Club is now the canonical team identity.
  const { data: permanentTeams = [], isLoading: loadingPermanent } = useQuery({
    queryKey: ["my-clubs", user?.email, user?.id],
    queryFn: async () => {
      const [byManagerEmail, byOwnerId] = await Promise.all([
        user?.email ? skor.entities.Club.filter({ manager_email: user.email }, "-created_date", 100).catch(() => []) : [],
        user?.id ? skor.entities.Club.filter({ owner_user_id: user.id }, "-created_date", 100).catch(() => []) : [],
      ]);
      const map = new Map([...byManagerEmail, ...byOwnerId].map(c => [c.id, c]));
      return [...map.values()];
    },
    enabled: !!user,
  });

  // Tournament-specific team registrations
  const { data: tournamentTeams = [] } = useQuery({
    queryKey: ["my-registered-teams", user?.email, user?.id],
    queryFn: async () => {
      const byOwner = user?.id
        ? await skor.entities.Team.filter({ created_by: user.id }, "-created_date", 150).catch(() => [])
        : [];
      const byManagerEmail = user?.email
        ? await skor.entities.Team.filter({ manager_email: user.email }, "-created_date", 150).catch(() => [])
        : [];
      const byManagerId = user?.id
        ? await skor.entities.Team.filter({ manager_user_id: user.id }, "-created_date", 150).catch(() => [])
        : [];
      const map = new Map([...byOwner, ...byManagerEmail, ...byManagerId].map(t => [t.id, t]));
      return [...map.values()].filter(t => t.registration_kind !== "club" && !t.is_permanent);
    },
    enabled: !!user,
  });

  const { data: tournaments = [] } = useQuery({
    queryKey: ["tournaments-for-teams"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 100),
    enabled: tournamentTeams.length > 0,
  });

  // Playing as a player
  const { data: playerTeams = [] } = useQuery({
    queryKey: ["my-player-teams"],
    queryFn: () => getMyCompetitionEntries(100),
    enabled: !!user,
  });

  const getTournamentName = (id) => tournaments.find(t => t.id === id)?.name || "Tournament";

  // TeamDashboard view
  const selectedTeam = tournamentTeams.find(t => t.id === selectedTeamId);
  const selectedTournament = tournaments.find(t => t.id === selectedTeam?.tournament_id);
  if (selectedTeamId && selectedTeam && selectedTournament) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-8">
        <button onClick={() => setSelectedTeamId(null)} className="flex items-center gap-1 text-primary hover:text-primary/80 mb-6 text-sm">
          ← Back to My Teams
        </button>
        <TeamDashboard teamId={selectedTeamId} tournament={selectedTournament} onTeamDeleted={() => setSelectedTeamId(null)} />
      </div>
    );
  }

  // Squad manager view
  if (squadTeam) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <button onClick={() => setSquadTeam(null)} className="flex items-center gap-1 text-primary hover:text-primary/80 mb-6 text-sm">
          ← Back to My Teams
        </button>
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center">
            {squadTeam.logo_url
              ? <img src={squadTeam.logo_url} className="w-full h-full object-cover rounded-xl" alt={squadTeam.name} />
              : <Shield className="w-6 h-6 text-primary" />}
          </div>
          <div>
            <h1 className="font-heading text-2xl">{squadTeam.name}</h1>
            <p className="text-xs text-muted-foreground">Permanent Club • Squad Management</p>
          </div>
        </div>
        <TeamSquadManager team={squadTeam} />
      </div>
    );
  }

  // Filter tournament teams to only non-permanent ones (legacy registrations)
  const legacyTeams = tournamentTeams.filter(t => !t.is_permanent);

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-heading text-4xl">My Teams</h1>
          <p className="text-muted-foreground mt-1">Manage your clubs, squad, and tournament registrations</p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="bg-primary text-primary-foreground gap-2">
          <Plus className="w-4 h-4" /> New Club
        </Button>
      </div>

      <Tabs defaultValue="clubs">
        <TabsList className="bg-secondary mb-6">
          <TabsTrigger value="clubs" className="gap-1.5">
            <Shield className="w-3.5 h-3.5" /> My Clubs
            {permanentTeams.length > 0 && <Badge className="bg-primary/20 text-primary border-0 text-xs ml-1">{permanentTeams.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="tournaments" className="gap-1.5">
            <Trophy className="w-3.5 h-3.5" /> Tournament Registrations
            {legacyTeams.length > 0 && <Badge className="bg-secondary text-muted-foreground border-0 text-xs ml-1">{legacyTeams.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="playing" className="gap-1.5">
            <Users className="w-3.5 h-3.5" /> Playing For
            {playerTeams.length > 0 && <Badge className="bg-secondary text-muted-foreground border-0 text-xs ml-1">{playerTeams.length}</Badge>}
          </TabsTrigger>
        </TabsList>

        {/* My Clubs tab */}
        <TabsContent value="clubs">
          {loadingPermanent ? (
            <div className="py-12 text-center text-muted-foreground">Loading...</div>
          ) : permanentTeams.length === 0 ? (
            <div className="text-center py-16 bg-card rounded-2xl border border-dashed border-border">
              <Shield className="w-14 h-14 text-muted-foreground mx-auto mb-3" />
              <p className="font-heading text-xl mb-1">No clubs yet</p>
              <p className="text-muted-foreground text-sm mb-5">Create a permanent club to manage your squad outside of any tournament.</p>
              <Button onClick={() => setShowCreate(true)} className="bg-primary text-primary-foreground gap-2">
                <Plus className="w-4 h-4" /> Create Club
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {permanentTeams.map(team => (
                <div key={team.id} className="p-5 rounded-2xl bg-card border border-border/50 hover:border-primary/30 transition-all">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-xl bg-secondary flex items-center justify-center overflow-hidden">
                      {team.logo_url
                        ? <img src={team.logo_url} className="w-full h-full object-cover" alt={team.name} />
                        : <Shield className="w-5 h-5 text-primary" />}
                    </div>
                    <div>
                      <h3 className="font-heading text-lg">{team.name}</h3>
                      <p className="text-xs text-muted-foreground">Manager: {team.captain_name || "—"}</p>
                    </div>
                  </div>
                  <Button
                    onClick={() => setSquadTeam(team)}
                    variant="outline"
                    className="w-full justify-between"
                  >
                    <span className="flex items-center gap-2"><Users className="w-4 h-4" /> Manage Squad</span>
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tournament Registrations tab */}
        <TabsContent value="tournaments">
          {legacyTeams.length === 0 ? (
            <div className="text-center py-12 bg-card rounded-2xl border border-border/50">
              <Trophy className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No tournament registrations yet.</p>
              <Link to="/discover">
                <Button className="mt-4">Browse Tournaments</Button>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {legacyTeams.map(team => {
                const tournament = tournaments.find(t => t.id === team.tournament_id);
                return (
                  <div key={team.id} className="p-5 rounded-2xl bg-card border border-border/50 hover:border-primary/30 transition-all">
                    <Link to={`/tournament?id=${team.tournament_id}`} className="block mb-3">
                      <h3 className="font-heading text-lg text-primary hover:text-primary/80">{team.name}</h3>
                      <p className="text-sm text-muted-foreground">{tournament?.name || "—"}</p>
                    </Link>
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <div className="bg-secondary/50 rounded-lg p-2">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Status</p>
                        <p className="font-heading text-sm">{team.registration_status}</p>
                      </div>
                      <div className="bg-secondary/50 rounded-lg p-2">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Paid</p>
                        <p className="font-heading text-sm">₦{(team.amount_paid || 0).toLocaleString()}</p>
                      </div>
                    </div>
                    <div className="flex gap-2 mt-3">
                      {team.registration_status === "Confirmed" && (
                        <Button size="sm" variant="outline" onClick={() => setSelectedTeamId(team.id)} className="flex-1">
                          Manage Team
                        </Button>
                      )}
                      {!team.club_id && (
                        <ConvertToClubButton team={team} tournament={tournament} />
                      )}
                      {team.club_id && (
                        <span className="text-xs text-primary flex items-center gap-1">✓ Linked to Club</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Playing for tab */}
        <TabsContent value="playing">
          {playerTeams.length === 0 ? (
            <div className="text-center py-12 bg-card rounded-2xl border border-border/50">
              <Users className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground text-sm">You haven't been registered as a player in any tournament yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {playerTeams.map(pr => {
                const tournament = tournaments.find(t => t.id === pr.tournament_id);
                return (
                  <div key={pr.id} className="p-5 rounded-2xl bg-card border border-border/50">
                    <h3 className="font-heading text-lg">{pr.display_name}</h3>
                    <p className="text-sm text-muted-foreground">{tournament?.name || "—"}</p>
                    <div className="mt-3 space-y-1.5 text-sm">
                      <div className="flex justify-between"><span className="text-muted-foreground">Jersey</span><span>#{pr.jersey_number || "—"}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Position</span><span>{pr.position || "—"}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Goals</span><span className="text-primary font-medium">{pr.goals || 0}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Assists</span><span>{pr.assists || 0}</span></div>
                    </div>
                    <Badge className={`mt-3 text-xs border-0 ${pr.claim_status === "claimed" ? "bg-green-500/20 text-green-400" : "bg-muted text-muted-foreground"}`}>
                      {pr.claim_status}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <CreateTeamModal open={showCreate} onClose={() => setShowCreate(false)} />
    </div>
  );
}
