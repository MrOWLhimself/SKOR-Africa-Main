import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, User } from "lucide-react";
import { POSITIONS } from "@/lib/constants";

export default function SeasonPlayersTab({ seasonPlayers, seasonId, teams, isOrganizer }) {
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ display_name: "", club_id: "", position: "Midfielder", jersey_number: "" });

  const update = (f, v) => setForm(p => ({ ...p, [f]: v }));

  const handleAdd = async () => {
    setSaving(true);
    await skor.entities.SeasonPlayer.create({
      season_id: seasonId,
      club_id: form.club_id,
      display_name: form.display_name,
      position: form.position,
      jersey_number: form.jersey_number ? parseInt(form.jersey_number) : undefined,
      registered_via: "manual",
    });
    queryClient.invalidateQueries({ queryKey: ["season-players", seasonId] });
    setSaving(false);
    setShowAdd(false);
    setForm({ display_name: "", club_id: "", position: "Midfielder", jersey_number: "" });
  };

  // Group players by team
  const byTeam = teams.reduce((acc, t) => {
    acc[t.id] = { team: t, players: seasonPlayers.filter(p => p.club_id === t.id) };
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      {isOrganizer && (
        <div className="flex justify-end">
          <Button onClick={() => setShowAdd(true)} size="sm" className="bg-primary text-primary-foreground gap-1">
            <Plus className="w-4 h-4" /> Add Player
          </Button>
        </div>
      )}

      {seasonPlayers.length === 0 ? (
        <div className="text-center py-12 bg-card rounded-xl border border-border/50">
          <User className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">No players registered this season</p>
          <p className="text-sm text-muted-foreground mt-1">Players are registered per-season to their club</p>
        </div>
      ) : (
        Object.values(byTeam).filter(g => g.players.length > 0).map(({ team, players }) => (
          <div key={team.id} className="bg-card border border-border/50 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border/50 bg-secondary/30">
              <p className="font-semibold">{team.name}</p>
              <p className="text-xs text-muted-foreground">{players.length} players registered</p>
            </div>
            <div className="divide-y divide-border/30">
              {players.map(player => (
                <div key={player.id} className="flex items-center justify-between px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground w-6">#{player.jersey_number || "—"}</span>
                    <div>
                      <p className="font-medium text-sm">{player.display_name}</p>
                      <p className="text-xs text-muted-foreground">{player.position}</p>
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground text-right">
                    <p>{player.goals || 0}G {player.assists || 0}A</p>
                    <p>{player.matches_played || 0} apps</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Add Player</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-sm font-medium mb-1 block">Player Name</label>
              <Input value={form.display_name} onChange={e => update("display_name", e.target.value)} placeholder="Full name" className="bg-secondary" />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Team</label>
              <Select value={form.club_id} onValueChange={v => update("club_id", v)}>
                <SelectTrigger className="bg-secondary"><SelectValue placeholder="Select team" /></SelectTrigger>
                <SelectContent>
                  {teams.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium mb-1 block">Position</label>
                <Select value={form.position} onValueChange={v => update("position", v)}>
                  <SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {POSITIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Jersey #</label>
                <Input type="number" value={form.jersey_number} onChange={e => update("jersey_number", e.target.value)} placeholder="e.g. 10" className="bg-secondary" />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={saving || !form.display_name || !form.club_id} className="bg-primary text-primary-foreground">
              {saving ? "Saving..." : "Add Player"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}