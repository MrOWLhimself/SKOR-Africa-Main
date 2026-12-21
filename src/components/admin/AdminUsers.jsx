import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Search, Mail, ShieldCheck, CheckCircle, Trophy } from "lucide-react";
import { getInitials } from "@/lib/constants";
import { useToast } from "@/components/ui/use-toast";

export default function AdminUsers() {
  const [search, setSearch] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [changingRole, setChangingRole] = useState(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: users = [], isLoading: loadingUsers } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const res = await skor.functions.invoke("adminGetUsers", {});
      return res.data?.users || [];
    },
  });

  const { data: tournaments = [] } = useQuery({
    queryKey: ["admin-tournaments"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 200),
  });

  const { data: playerProfiles = [], isLoading: loadingPlayers } = useQuery({
    queryKey: ["admin-player-profiles"],
    queryFn: () => skor.entities.PlayerProfile.list("-created_date", 500),
  });

  const { data: referees = [], isLoading: loadingReferees } = useQuery({
    queryKey: ["referees-admin"],
    queryFn: () => skor.entities.RefereeProfile.list("-created_date", 200),
  });

  const verifyRefereeMutation = useMutation({
    mutationFn: ({ id, verified }) => skor.entities.RefereeProfile.update(id, { is_verified: verified }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["referees-admin"] });
      toast({ title: "Updated" });
    },
  });

  const tournamentsByUser = tournaments.reduce((acc, t) => {
    acc[t.created_by] = (acc[t.created_by] || 0) + 1;
    return acc;
  }, {});

  // Organizers = users with organizer role OR who have created at least 1 tournament
  const organizers = users.filter(u => u.role === "organizer" || tournamentsByUser[u.email] > 0);
  const registeredPlayers = users.filter(u => u.role === "player");
  const registeredFans = users.filter(u => u.role === "fan");
  const registeredReferees = users.filter(u => u.role === "referee");
  const clubManagers = users.filter(u => u.role === "club_manager");

  const handleChangeRole = async (userId, newRole) => {
    setChangingRole(userId);
    try {
      await skor.functions.invoke("adminSetUserRole", { user_id: userId, role: newRole });
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast({ title: "Role updated", description: `Role changed to ${newRole}` });
    } catch {
      toast({ title: "Failed", description: "Could not update role", variant: "destructive" });
    } finally {
      setChangingRole(null);
    }
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      await skor.users.inviteUser(inviteEmail.trim(), "user");
      toast({ title: "Invite sent", description: `An invite has been sent to ${inviteEmail}.` });
      setInviteEmail("");
    } catch (e) {
      toast({ title: "Invite failed", description: e?.message || "Could not send the invite", variant: "destructive" });
    } finally {
      setInviting(false);
    }
  };

  const filterBySearch = (items, keys) =>
    items.filter(item => keys.some(k => item[k]?.toLowerCase().includes(search.toLowerCase())));

  const filteredUsers = filterBySearch(users, ["full_name", "email"]);
  const filteredOrganizers = filterBySearch(organizers, ["full_name", "email"]);
  const filteredPlayers = filterBySearch(playerProfiles, ["full_name", "nickname", "current_team"]);
  const filteredReferees = filterBySearch(referees, ["full_name", "email", "location_state"]);
  const filteredRegisteredPlayers = filterBySearch(registeredPlayers, ["full_name", "email"]);
  const filteredRegisteredFans = filterBySearch(registeredFans, ["full_name", "email"]);
  const filteredRegisteredReferees = filterBySearch(registeredReferees, ["full_name", "email"]);
  const filteredClubManagers = filterBySearch(clubManagers, ["full_name", "email"]);

  const badgeColors = {
    Grassroots: "bg-secondary text-muted-foreground",
    State: "bg-blue-500/20 text-blue-400",
    National: "bg-primary/20 text-primary",
    FIFA: "bg-yellow-500/20 text-yellow-400",
  };

  const SearchBar = ({ placeholder }) => (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
      <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={placeholder} className="pl-9 bg-secondary" />
    </div>
  );

  return (
    <div className="space-y-6">
      <Tabs defaultValue="all" onValueChange={() => setSearch("")}>
        <TabsList className="bg-secondary flex-wrap h-auto gap-1 p-1">
          <TabsTrigger value="all">All ({users.length})</TabsTrigger>
          <TabsTrigger value="organizers">Organizers ({organizers.length})</TabsTrigger>
          <TabsTrigger value="registered-players">Players ({registeredPlayers.length})</TabsTrigger>
          <TabsTrigger value="registered-fans">Fans ({registeredFans.length})</TabsTrigger>
          <TabsTrigger value="registered-referees">Referees ({registeredReferees.length})</TabsTrigger>
          <TabsTrigger value="club-managers">Club Managers ({clubManagers.length})</TabsTrigger>
          <TabsTrigger value="players">Player Profiles ({playerProfiles.length})</TabsTrigger>
          <TabsTrigger value="referees">Referee Profiles ({referees.length})</TabsTrigger>
        </TabsList>

        {/* ALL USERS */}
        <TabsContent value="all" className="space-y-4 mt-4">
          <div className="p-5 rounded-2xl bg-card border border-border/50">
            <h3 className="font-heading text-lg mb-3">Invite User</h3>
            <div className="flex gap-3">
              <Input value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="Enter email address..." className="bg-secondary flex-1" type="email" onKeyDown={e => e.key === "Enter" && handleInvite()} />
              <Button onClick={handleInvite} disabled={inviting || !inviteEmail.trim()} className="bg-primary text-primary-foreground gap-2">
                <Mail className="w-4 h-4" /> {inviting ? "Sending..." : "Invite"}
              </Button>
            </div>
          </div>
          <SearchBar placeholder="Search users..." />
          <p className="text-xs text-muted-foreground">{filteredUsers.length} users</p>
          <div className="rounded-xl border border-border/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">User</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Role</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Change Role</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Tournaments</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {loadingUsers ? (
                  <tr><td colSpan={4} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
                ) : filteredUsers.length === 0 ? (
                  <tr><td colSpan={4} className="text-center py-10 text-muted-foreground">No users found.</td></tr>
                ) : filteredUsers.map(u => (
                 <tr key={u.id} className="hover:bg-secondary/20 transition-colors">
                   <td className="px-4 py-3">
                     <div className="flex items-center gap-3">
                       <Avatar className="h-8 w-8">
                         <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">{getInitials(u.full_name)}</AvatarFallback>
                       </Avatar>
                       <div>
                         <p className="font-medium">{u.full_name || "—"}</p>
                         <p className="text-xs text-muted-foreground">{u.email}</p>
                       </div>
                     </div>
                   </td>
                   <td className="px-4 py-3">
                    <Badge className={`text-xs capitalize ${u.role === 'admin' ? 'bg-primary/20 text-primary' : u.role === 'organizer' ? 'bg-blue-500/20 text-blue-400' : u.role === 'club_manager' ? 'bg-purple-500/20 text-purple-400' : u.role === 'referee' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-secondary text-muted-foreground'}`}>
                      {(u.role || 'user').replace('_', ' ')}
                    </Badge>
                   </td>
                   <td className="px-4 py-3">
                     <select
                       disabled={changingRole === u.id}
                       defaultValue=""
                       onChange={e => { if (e.target.value) handleChangeRole(u.id, e.target.value); e.target.value = ""; }}
                       className="bg-secondary border border-border/50 rounded-md px-2 py-1 text-xs text-foreground outline-none cursor-pointer disabled:opacity-50"
                     >
                       <option value="" disabled>Change…</option>
                       {['organizer','player','fan','referee','club_manager','admin'].map(r => (
                         <option key={r} value={r}>{r.replace('_', ' ')}</option>
                       ))}
                     </select>
                   </td>
                   <td className="px-4 py-3 text-muted-foreground">{tournamentsByUser[u.email] || 0}</td>
                   <td className="px-4 py-3 text-xs text-muted-foreground">{u.created_date ? new Date(u.created_date).toLocaleDateString() : "—"}</td>
                 </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* ORGANIZERS */}
        <TabsContent value="organizers" className="space-y-4 mt-4">
          <SearchBar placeholder="Search organizers..." />
          <p className="text-xs text-muted-foreground">{filteredOrganizers.length} organizers</p>
          <div className="rounded-xl border border-border/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Organizer</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Tournaments</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {filteredOrganizers.length === 0 ? (
                  <tr><td colSpan={3} className="text-center py-10 text-muted-foreground">No organizers found.</td></tr>
                ) : filteredOrganizers.map(u => (
                  <tr key={u.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">{getInitials(u.full_name)}</AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium">{u.full_name || "—"}</p>
                          <p className="text-xs text-muted-foreground">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge className="bg-primary/10 text-primary text-xs flex items-center gap-1 w-fit">
                        <Trophy className="w-3 h-3" /> {tournamentsByUser[u.email] || 0}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.created_date ? new Date(u.created_date).toLocaleDateString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* REGISTERED PLAYERS BY ROLE */}
        <TabsContent value="registered-players" className="space-y-4 mt-4">
          <SearchBar placeholder="Search players..." />
          <p className="text-xs text-muted-foreground">{filteredRegisteredPlayers.length} registered players</p>
          <div className="rounded-xl border border-border/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">User</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Email</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {filteredRegisteredPlayers.length === 0 ? (
                  <tr><td colSpan={3} className="text-center py-10 text-muted-foreground">No players found.</td></tr>
                ) : filteredRegisteredPlayers.map(u => (
                  <tr key={u.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">{getInitials(u.full_name)}</AvatarFallback>
                        </Avatar>
                        <p className="font-medium">{u.full_name || "—"}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.email}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.created_date ? new Date(u.created_date).toLocaleDateString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* REGISTERED FANS BY ROLE */}
        <TabsContent value="registered-fans" className="space-y-4 mt-4">
          <SearchBar placeholder="Search fans..." />
          <p className="text-xs text-muted-foreground">{filteredRegisteredFans.length} registered fans</p>
          <div className="rounded-xl border border-border/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">User</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Email</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {filteredRegisteredFans.length === 0 ? (
                  <tr><td colSpan={3} className="text-center py-10 text-muted-foreground">No fans found.</td></tr>
                ) : filteredRegisteredFans.map(u => (
                  <tr key={u.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">{getInitials(u.full_name)}</AvatarFallback>
                        </Avatar>
                        <p className="font-medium">{u.full_name || "—"}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.email}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.created_date ? new Date(u.created_date).toLocaleDateString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* REGISTERED REFEREES BY ROLE */}
        <TabsContent value="registered-referees" className="space-y-4 mt-4">
          <SearchBar placeholder="Search referees..." />
          <p className="text-xs text-muted-foreground">{filteredRegisteredReferees.length} registered referees</p>
          <div className="rounded-xl border border-border/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">User</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Email</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {filteredRegisteredReferees.length === 0 ? (
                  <tr><td colSpan={3} className="text-center py-10 text-muted-foreground">No referees found.</td></tr>
                ) : filteredRegisteredReferees.map(u => (
                  <tr key={u.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">{getInitials(u.full_name)}</AvatarFallback>
                        </Avatar>
                        <p className="font-medium">{u.full_name || "—"}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.email}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.created_date ? new Date(u.created_date).toLocaleDateString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* CLUB MANAGERS */}
        <TabsContent value="club-managers" className="space-y-4 mt-4">
          <SearchBar placeholder="Search club managers..." />
          <p className="text-xs text-muted-foreground">{filteredClubManagers.length} club managers</p>
          <div className="rounded-xl border border-border/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">User</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Email</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Change Role</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {filteredClubManagers.length === 0 ? (
                  <tr><td colSpan={4} className="text-center py-10 text-muted-foreground">No club managers found.</td></tr>
                ) : filteredClubManagers.map(u => (
                  <tr key={u.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-purple-500/20 text-purple-400 text-xs font-bold">{getInitials(u.full_name)}</AvatarFallback>
                        </Avatar>
                        <p className="font-medium">{u.full_name || "—"}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.email}</td>
                    <td className="px-4 py-3">
                      <select
                        disabled={changingRole === u.id}
                        defaultValue=""
                        onChange={e => { if (e.target.value) handleChangeRole(u.id, e.target.value); e.target.value = ""; }}
                        className="bg-secondary border border-border/50 rounded-md px-2 py-1 text-xs text-foreground outline-none cursor-pointer disabled:opacity-50"
                      >
                        <option value="" disabled>Change…</option>
                        {['organizer','player','fan','referee','club_manager','admin'].map(r => (
                          <option key={r} value={r}>{r.replace('_', ' ')}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{u.created_date ? new Date(u.created_date).toLocaleDateString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* PLAYERS */}
        <TabsContent value="players" className="space-y-4 mt-4">
          <SearchBar placeholder="Search players..." />
          <p className="text-xs text-muted-foreground">{filteredPlayers.length} players</p>
          <div className="rounded-xl border border-border/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Player</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Position</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Team</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {loadingPlayers ? (
                  <tr><td colSpan={4} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
                ) : filteredPlayers.length === 0 ? (
                  <tr><td colSpan={4} className="text-center py-10 text-muted-foreground">No players found.</td></tr>
                ) : filteredPlayers.map(p => (
                  <tr key={p.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {p.photo_url ? (
                          <img src={p.photo_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                        ) : (
                          <Avatar className="h-8 w-8">
                            <AvatarFallback className="bg-secondary text-xs font-bold">{getInitials(p.full_name)}</AvatarFallback>
                          </Avatar>
                        )}
                        <div>
                          <p className="font-medium">{p.full_name}</p>
                          {p.nickname && <p className="text-xs text-muted-foreground">"{p.nickname}"</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{p.primary_position || "—"}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{p.current_team || "—"}</td>
                    <td className="px-4 py-3">
                      <Badge className={`text-xs ${p.availability === "Available" || p.availability === "Looking" ? "bg-green-500/20 text-green-400" : "bg-secondary text-muted-foreground"}`}>
                        {p.availability || "—"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* REFEREES */}
        <TabsContent value="referees" className="space-y-4 mt-4">
          <SearchBar placeholder="Search referees by name, email or state..." />
          <p className="text-xs text-muted-foreground">{filteredReferees.length} referees</p>
          <div className="rounded-xl border border-border/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Referee</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Badge</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Location</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Availability</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                  <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {loadingReferees ? (
                  <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
                ) : filteredReferees.length === 0 ? (
                  <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">No referees found.</td></tr>
                ) : filteredReferees.map(r => (
                  <tr key={r.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {r.photo_url ? (
                          <img src={r.photo_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center">
                            <ShieldCheck className="w-4 h-4 text-muted-foreground" />
                          </div>
                        )}
                        <div>
                          <p className="font-medium">{r.full_name}</p>
                          <p className="text-xs text-muted-foreground">{r.email || r.phone || "—"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={`text-xs ${badgeColors[r.badge_level] || "bg-secondary"}`}>{r.badge_level || "—"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{r.location_city ? `${r.location_city}, ${r.location_state}` : r.location_state || "—"}</td>
                    <td className="px-4 py-3">
                      <Badge className={`text-xs ${r.availability === "Available" ? "bg-green-500/20 text-green-400" : "bg-secondary text-muted-foreground"}`}>{r.availability || "—"}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      {r.is_verified
                        ? <Badge className="bg-primary/20 text-primary text-xs flex items-center gap-1 w-fit"><CheckCircle className="w-3 h-3" /> Verified</Badge>
                        : <Badge className="bg-secondary text-muted-foreground text-xs">Unverified</Badge>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant={r.is_verified ? "outline" : "default"}
                        className={r.is_verified ? "text-xs border-destructive/50 text-destructive" : "text-xs bg-primary text-primary-foreground"}
                        onClick={() => verifyRefereeMutation.mutate({ id: r.id, verified: !r.is_verified })}
                        disabled={verifyRefereeMutation.isPending}>
                        {r.is_verified ? "Unverify" : "Verify"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}