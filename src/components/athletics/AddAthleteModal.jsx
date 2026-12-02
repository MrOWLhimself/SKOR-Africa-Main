import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { skor } from "@/api/skorClient";
import { useQuery } from "@tanstack/react-query";

export default function AddAthleteModal({ open, onClose, tournamentId, existingCount }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ athlete_name: "", gender: "male", team_name: "", whatsapp: "", dob: "" });
  const upd = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const { data: teams = [] } = useQuery({
    queryKey: ["teams", tournamentId],
    queryFn: () => skor.entities.Team.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const handleSave = async () => {
    if (!form.athlete_name) return;
    setSaving(true);
    const selectedTeam = teams.find(team => team.name === form.team_name);
    await skor.entities.AthleticsRegistration.create({
      tournament_id: tournamentId,
      athlete_name: form.athlete_name,
      gender: form.gender,
      team_name: form.team_name || null,
      team_id: selectedTeam?.id || null,
      whatsapp: form.whatsapp || null,
      dob: form.dob || null,
      bib_number: existingCount + 1,
      registration_status: "Confirmed",
    });
    setSaving(false);
    setForm({ athlete_name: "", gender: "male", team_name: "", whatsapp: "", dob: "" });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md bg-card border-border">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">Add Athlete</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label>Full Name *</Label>
            <Input value={form.athlete_name} onChange={e => upd("athlete_name", e.target.value)} placeholder="e.g. Chukwu Emeka" className="bg-secondary" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Gender *</Label>
              <Select value={form.gender} onValueChange={v => upd("gender", v)}>
                <SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Date of Birth</Label>
              <Input type="date" value={form.dob} onChange={e => upd("dob", e.target.value)} className="bg-secondary" />
            </div>
          </div>
          <div>
            <Label>Team / Faculty</Label>
            {teams.length > 0 ? (
              <Select value={form.team_name} onValueChange={v => upd("team_name", v)}>
                <SelectTrigger className="bg-secondary"><SelectValue placeholder="Select team" /></SelectTrigger>
                <SelectContent>
                  {teams.map(t => <SelectItem key={t.id} value={t.name}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <Input value={form.team_name} onChange={e => upd("team_name", e.target.value)} placeholder="e.g. Law FC" className="bg-secondary" />
            )}
          </div>
          <div>
            <Label>WhatsApp</Label>
            <Input value={form.whatsapp} onChange={e => upd("whatsapp", e.target.value)} placeholder="+country code + number" className="bg-secondary" />
          </div>
          <p className="text-xs text-muted-foreground">Bib #{existingCount + 1} will be auto-assigned</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} className="border-border">Cancel</Button>
          <Button onClick={handleSave} disabled={!form.athlete_name || saving} className="bg-primary text-primary-foreground">
            {saving ? "Saving..." : "Add Athlete"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
