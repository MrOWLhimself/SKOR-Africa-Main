import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { skor } from "@/api/skorClient";

const ROUND_PRESETS = [
  { name: "Heat 1", round_number: 1, is_final: false },
  { name: "Heat 2", round_number: 1, is_final: false },
  { name: "Heat 3", round_number: 1, is_final: false },
  { name: "Semi-final", round_number: 2, is_final: false },
  { name: "Final", round_number: 3, is_final: true },
];

export default function AddRoundModal({ open, onClose, eventId, tournamentId, existingRounds, event }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ round_name: "", is_final: false, advance_count: 0, scheduled_time: "" });
  const upd = (k, v) => setForm(p => ({ ...p, [k]: v }));

  // Suggest next round name
  const suggestName = () => {
    const existing = existingRounds.map(r => r.round_name);
    for (const p of ROUND_PRESETS) {
      if (!existing.includes(p.name)) return p.name;
    }
    return `Round ${existingRounds.length + 1}`;
  };

  const handlePreset = (preset) => {
    setForm(p => ({ ...p, round_name: preset.name, is_final: preset.is_final }));
  };

  const handleSave = async () => {
    if (!form.round_name) return;
    setSaving(true);
    const roundNum = existingRounds.length + 1;
    await skor.entities.AthleticsRound.create({
      event_id: eventId,
      tournament_id: tournamentId,
      round_number: roundNum,
      round_name: form.round_name,
      is_final: form.is_final,
      advance_count: parseInt(form.advance_count) || 0,
      scheduled_time: form.scheduled_time || null,
      status: "upcoming",
    });
    // Mark event in progress
    await skor.entities.AthleticsEvent.update(eventId, { status: "in_progress" });
    setSaving(false);
    setForm({ round_name: "", is_final: false, advance_count: 0, scheduled_time: "" });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-sm bg-card border-border">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">Add Round</DialogTitle>
        </DialogHeader>

        {/* Quick presets */}
        <div className="flex flex-wrap gap-2 py-2">
          {ROUND_PRESETS.map(p => (
            <button key={p.name} onClick={() => handlePreset(p)}
              className="px-3 py-1 text-xs rounded-full bg-secondary hover:bg-primary/20 hover:text-primary transition-colors">
              {p.name}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          <div>
            <Label>Round Name *</Label>
            <Input value={form.round_name} onChange={e => upd("round_name", e.target.value)} placeholder={suggestName()} className="bg-secondary" />
          </div>
          <div>
            <Label>Scheduled Time</Label>
            <Input type="time" value={form.scheduled_time} onChange={e => upd("scheduled_time", e.target.value)} className="bg-secondary" />
          </div>
          <div>
            <Label>Athletes advancing to next round (0 = final)</Label>
            <Input type="number" value={form.advance_count} onChange={e => upd("advance_count", e.target.value)} className="bg-secondary" />
          </div>
          <div className="flex items-center justify-between">
            <Label>This is the Final round</Label>
            <Switch checked={form.is_final} onCheckedChange={v => upd("is_final", v)} />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} className="border-border">Cancel</Button>
          <Button onClick={handleSave} disabled={!form.round_name || saving} className="bg-primary text-primary-foreground">
            {saving ? "Saving..." : "Add Round"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}