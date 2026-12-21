import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Link } from "react-router-dom";
import { Search, Trash2, ExternalLink, MapPin, Pencil, UserPlus, Users, Layers, Loader2 } from "lucide-react";
import { SPORT_ICONS, STATUS_COLORS, formatNaira } from "@/lib/constants";
import { toast } from "sonner";

const ALL_STATUSES = ["Draft", "Open", "Live", "Ended"];

export default function AdminTournaments() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [editing, setEditing] = useState(null);
  const [assigning, setAssigning] = useState(null); // tournament for assign modal
  const [saving, setSaving] = useState(false);
  const [assignData, setAssignData] = useState({ organizer_email: "", team_name: "", team_captain: "", team_whatsapp: "" });
  const [assignSaving, setAssignSaving] = useState(false);
  const [migratingId, setMigratingId] = useState(null);
  const queryClient = useQueryClient();

  const { data: tournaments = [], isLoading } = useQuery({
    queryKey: ["admin-tournaments"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 200),
  });

  const adminUpdate = (tournamentId, updates) =>
    skor.functions.invoke("adminUpdateTournament", { tournament_id: tournamentId, updates }).then(r => r.data);

  const handleDelete = async (id) => {
    if (!confirm("Delete this tournament and all its data? This cannot be undone.")) return;
    try {
      await skor.functions.invoke("adminDeleteTournament", { tournamentId: id });
      queryClient.invalidateQueries({ queryKey: ["admin-tournaments"] });
      toast.success("Tournament deleted");
    } catch (error) {
      console.error("Delete error:", error);
      toast.error("Failed to delete tournament: " + (error?.message || "Unknown error"));
    }
  };

  const handleStatusChange = async (t, newStatus) => {
    try {
      await adminUpdate(t.id, { status: newStatus });
      queryClient.invalidateQueries({ queryKey: ["admin-tournaments"] });
      toast.success(`Status set to ${newStatus}`);
    } catch (error) {
      toast.error(error?.message || "Could not change the status");
    }
  };

  const handleSaveEdit = async () => {
    setSaving(true);
    await adminUpdate(editing.id, {
      name: editing.name,
      organizer_name: editing.organizer_name,
      location_city: editing.location_city,
      location_state: editing.location_state,
      registration_fee: Number(editing.registration_fee) || 0,
      max_teams: Number(editing.max_teams) || 16,
      is_public: editing.is_public,
    });
    queryClient.invalidateQueries({ queryKey: ["admin-tournaments"] });
    setSaving(false);
    setEditing(null);
    toast.success("Tournament updated");
  };

  const handleAssignOrganizer = async () => {
    if (!assignData.organizer_email.trim()) {
      toast.error("Enter an organizer email");
      return;
    }
    setAssignSaving(true);
    try {
      // Resolve the email to the account id here: the gateway lookup only scans the first 1,000 accounts.
      const email = assignData.organizer_email.trim().toLowerCase();
      const { data: account, error: accountError } = await skor.supabase.from("app_users").select("id").ilike("email", email).maybeSingle();
      if (accountError) throw accountError;
      if (!account?.id) throw new Error(`No SKOR account found for ${email}`);
      await adminUpdate(assigning.id, { created_by: account.id });
      queryClient.invalidateQueries({ queryKey: ["admin-tournaments"] });
      toast.success("Organizer reassigned");
      setAssigning(null);
      setAssignData({ organizer_email: "", team_name: "", team_captain: "", team_whatsapp: "" });
    } catch (error) {
      toast.error(error?.message || "Could not reassign the organiser");
    } finally {
      setAssignSaving(false);
    }
  };

  const handleMigrateTournament = async (t) => {
    if (t.competition_id) {
      window.location.href = `/organizer/competition?id=${t.competition_id}`;
      return;
    }
    if (!confirm("Migrate this tournament to a Competition + Season? This cannot be undone.")) return;
    setMigratingId(t.id);
    try {
      await skor.functions.invoke("migrateTournamentToCompetitionSeason", { tournament_id: t.id });
      queryClient.invalidateQueries({ queryKey: ["admin-tournaments"] });
      toast.success("Tournament migrated successfully");
    } catch (error) {
      toast.error("Migration failed: " + (error?.message || "Unknown error"));
    }
    setMigratingId(null);
  };

  const handleAddTeam = async () => {
    if (!assignData.team_name.trim()) {
      toast.error("Enter a team name");
      return;
    }
    setAssignSaving(true);
    try {
      await skor.entities.Team.create({
        tournament_id: assigning.id,
        name: assignData.team_name.trim(),
        captain_name: assignData.team_captain || "",
        captain_whatsapp: assignData.team_whatsapp || "",
        registration_status: "Confirmed",
        amount_due: assigning.registration_fee || 0,
        amount_paid: 0,
      });
      queryClient.invalidateQueries({ queryKey: ["admin-teams"] });
      toast.success("Team added to tournament");
      setAssignData(p => ({ ...p, team_name: "", team_captain: "", team_whatsapp: "" }));
    } catch (error) {
      toast.error(error?.message || "Could not add the team");
    } finally {
      setAssignSaving(false);
    }
  };

  const filtered = tournaments.filter(t => {
    const matchesSearch = t.name?.toLowerCase().includes(search.toLowerCase()) ||
      t.created_by?.toLowerCase().includes(search.toLowerCase()) ||
      t.organizer_name?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "All" || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, organizer, email..." className="pl-9 bg-secondary" />
        </div>
        <div className="flex gap-2 flex-wrap">
          {["All", ...ALL_STATUSES].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
            >{s}</button>
          ))}
        </div>
      </div>

      <div className="text-xs text-muted-foreground">{filtered.length} tournaments</div>

      <div className="rounded-xl border border-border/50 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Tournament</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Organizer</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Location</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Fee</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Teams</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground">No tournaments found.</td></tr>
              ) : filtered.map(t => (
                <tr key={t.id} className="hover:bg-secondary/20 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span>{SPORT_ICONS[t.sport] || "🏆"}</span>
                      <div>
                        <p className="font-medium">{t.name}</p>
                        <p className="text-xs text-muted-foreground">{t.sport} • {t.tournament_type}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">
                    <p>{t.organizer_name || "—"}</p>
                    <p className="text-muted-foreground/60 truncate max-w-[140px]">{t.created_by}</p>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">
                    <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{[t.location_city, t.location_state].filter(Boolean).join(", ") || "—"}</span>
                  </td>
                  <td className="px-4 py-3 text-xs">{t.registration_fee > 0 ? formatNaira(t.registration_fee) : "Free"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{t.max_teams || "—"} max</td>
                  <td className="px-4 py-3">
                    <Select value={t.status} onValueChange={v => handleStatusChange(t, v)}>
                      <SelectTrigger className="w-24 h-7 text-xs bg-transparent border-0 p-0 focus:ring-0">
                        <Badge className={`${STATUS_COLORS[t.status] || ""} text-xs cursor-pointer`}>{t.status}</Badge>
                      </SelectTrigger>
                      <SelectContent>
                        {ALL_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Edit" onClick={() => setEditing({ ...t })}>
                        <Pencil className="w-3 h-3" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Assign Organizer / Add Team" onClick={() => { setAssigning(t); setAssignData({ organizer_email: t.created_by || "", team_name: "", team_captain: "", team_whatsapp: "" }); }}>
                        <UserPlus className="w-3 h-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className={`h-7 w-7 ${t.competition_id ? "text-primary" : ""}`}
                        title={t.competition_id ? "View Competition" : "Migrate to Competition + Season"}
                        disabled={migratingId === t.id}
                        onClick={() => handleMigrateTournament(t)}
                      >
                        {migratingId === t.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Layers className="w-3 h-3" />}
                      </Button>
                      <Link to={`/settings?id=${t.id}`}>
                        <Button size="icon" variant="ghost" className="h-7 w-7"><ExternalLink className="w-3 h-3" /></Button>
                      </Link>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(t.id)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editing} onOpenChange={() => setEditing(null)}>
        <DialogContent className="sm:max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Edit Tournament</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-xs text-muted-foreground">Name</Label>
                <Input value={editing.name} onChange={e => setEditing(p => ({ ...p, name: e.target.value }))} className="bg-secondary mt-1" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Organizer Name</Label>
                <Input value={editing.organizer_name || ""} onChange={e => setEditing(p => ({ ...p, organizer_name: e.target.value }))} className="bg-secondary mt-1" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-muted-foreground">City</Label>
                  <Input value={editing.location_city || ""} onChange={e => setEditing(p => ({ ...p, location_city: e.target.value }))} className="bg-secondary mt-1" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">State</Label>
                  <Input value={editing.location_state || ""} onChange={e => setEditing(p => ({ ...p, location_state: e.target.value }))} className="bg-secondary mt-1" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-muted-foreground">Registration Fee (₦)</Label>
                  <Input type="number" value={editing.registration_fee || 0} onChange={e => setEditing(p => ({ ...p, registration_fee: e.target.value }))} className="bg-secondary mt-1" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Max Teams</Label>
                  <Input type="number" value={editing.max_teams || 16} onChange={e => setEditing(p => ({ ...p, max_teams: e.target.value }))} className="bg-secondary mt-1" />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <input type="checkbox" id="is_public" checked={editing.is_public !== false} onChange={e => setEditing(p => ({ ...p, is_public: e.target.checked }))} />
                <Label htmlFor="is_public" className="text-sm cursor-pointer">Public tournament</Label>
              </div>
              <div className="flex gap-3 pt-2">
                <Button variant="outline" className="flex-1" onClick={() => setEditing(null)}>Cancel</Button>
                <Button className="flex-1 bg-primary text-primary-foreground" onClick={handleSaveEdit} disabled={saving}>
                  {saving ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Assign Dialog */}
      <Dialog open={!!assigning} onOpenChange={() => setAssigning(null)}>
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Assign — {assigning?.name}</DialogTitle>
          </DialogHeader>
          {assigning && (
            <div className="space-y-6 py-2">
              {/* Reassign Organizer */}
              <div className="space-y-3 p-4 rounded-xl bg-secondary/30 border border-border/50">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-primary" />
                  <p className="text-sm font-semibold">Reassign Organizer</p>
                </div>
                <p className="text-xs text-muted-foreground">Current: <span className="text-foreground">{assigning.created_by || "—"}</span></p>
                <div>
                  <Label className="text-xs text-muted-foreground">New Organizer Email</Label>
                  <Input
                    value={assignData.organizer_email}
                    onChange={e => setAssignData(p => ({ ...p, organizer_email: e.target.value }))}
                    placeholder="organizer@email.com"
                    className="bg-secondary mt-1"
                  />
                </div>
                <Button className="w-full bg-primary text-primary-foreground" onClick={handleAssignOrganizer} disabled={assignSaving}>
                  {assignSaving ? "Saving..." : "Reassign Organizer"}
                </Button>
              </div>

              {/* Add Team */}
              <div className="space-y-3 p-4 rounded-xl bg-secondary/30 border border-border/50">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  <p className="text-sm font-semibold">Add Team to Tournament</p>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Team Name *</Label>
                  <Input
                    value={assignData.team_name}
                    onChange={e => setAssignData(p => ({ ...p, team_name: e.target.value }))}
                    placeholder="e.g. Lagos Warriors FC"
                    className="bg-secondary mt-1"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs text-muted-foreground">Captain Name</Label>
                    <Input
                      value={assignData.team_captain}
                      onChange={e => setAssignData(p => ({ ...p, team_captain: e.target.value }))}
                      placeholder="Captain"
                      className="bg-secondary mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">WhatsApp</Label>
                    <Input
                      value={assignData.team_whatsapp}
                      onChange={e => setAssignData(p => ({ ...p, team_whatsapp: e.target.value }))}
                      placeholder="+country code + number"
                      className="bg-secondary mt-1"
                    />
                  </div>
                </div>
                <Button variant="outline" className="w-full" onClick={handleAddTeam} disabled={assignSaving}>
                  {assignSaving ? "Adding..." : "Add Team"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}