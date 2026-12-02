import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { skor } from "@/api/skorClient";
import {
  TRACK_EVENTS, FIELD_JUMP_EVENTS, FIELD_THROW_EVENTS, ROAD_EVENTS, RELAY_DISCIPLINES,
  GENDER_OPTIONS, AGE_GROUP_OPTIONS, buildEventName, getDisciplineCategory, getResultType, WIND_REQUIRED_DISCIPLINES
} from "@/lib/athletics";

const ALL_DISCIPLINES = [
  { group: "Track", items: TRACK_EVENTS.filter(e => !RELAY_DISCIPLINES.includes(e)) },
  { group: "Relay", items: RELAY_DISCIPLINES },
  { group: "Jumps", items: FIELD_JUMP_EVENTS },
  { group: "Throws", items: FIELD_THROW_EVENTS },
  { group: "Road", items: ROAD_EVENTS },
];

export default function AddEventModal({ open, onClose, tournamentId }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    discipline: "", gender: "men", age_group: "open",
    scheduled_date: "", scheduled_time: "", venue: "",
    championship_points_multiplier: 1,
  });

  const upd = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const eventName = form.discipline ? buildEventName(form.gender, form.discipline, form.age_group) : "";

  const handleSave = async () => {
    if (!form.discipline || !form.gender) return;
    setSaving(true);
    const cat = getDisciplineCategory(form.discipline);
    const resultType = getResultType(form.discipline);
    await skor.entities.AthleticsEvent.create({
      tournament_id: tournamentId,
      event_name: eventName,
      event_category: cat,
      discipline: form.discipline,
      gender: form.gender,
      age_group: form.age_group,
      result_type: resultType,
      wind_required: WIND_REQUIRED_DISCIPLINES.includes(form.discipline),
      scheduled_date: form.scheduled_date || null,
      scheduled_time: form.scheduled_time || null,
      venue: form.venue || null,
      championship_points_multiplier: parseFloat(form.championship_points_multiplier) || 1,
      status: "upcoming",
    });
    setSaving(false);
    setForm({ discipline: "", gender: "men", age_group: "open", scheduled_date: "", scheduled_time: "", venue: "", championship_points_multiplier: 1 });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md bg-card border-border">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">Add Event</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label>Discipline</Label>
            <Select value={form.discipline} onValueChange={v => upd("discipline", v)}>
              <SelectTrigger className="bg-secondary"><SelectValue placeholder="Select discipline" /></SelectTrigger>
              <SelectContent className="max-h-64">
                {ALL_DISCIPLINES.map(group => (
                  <React.Fragment key={group.group}>
                    <div className="px-2 py-1 text-xs text-muted-foreground font-bold uppercase">{group.group}</div>
                    {group.items.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                  </React.Fragment>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Gender</Label>
              <Select value={form.gender} onValueChange={v => upd("gender", v)}>
                <SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger>
                <SelectContent>{GENDER_OPTIONS.map(g => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Age Group</Label>
              <Select value={form.age_group} onValueChange={v => upd("age_group", v)}>
                <SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger>
                <SelectContent>{AGE_GROUP_OPTIONS.map(g => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>

          {eventName && (
            <div className="p-3 bg-primary/10 rounded-xl">
              <p className="text-xs text-muted-foreground">Event name</p>
              <p className="font-heading text-lg">{eventName}</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.scheduled_date} onChange={e => upd("scheduled_date", e.target.value)} className="bg-secondary" />
            </div>
            <div>
              <Label>Time</Label>
              <Input type="time" value={form.scheduled_time} onChange={e => upd("scheduled_time", e.target.value)} className="bg-secondary" />
            </div>
          </div>

          <div>
            <Label>Venue</Label>
            <Input value={form.venue} onChange={e => upd("venue", e.target.value)} placeholder="e.g. Main Track" className="bg-secondary" />
          </div>

          <div>
            <Label>Points Multiplier (1 = standard, 2 = double for relay)</Label>
            <Input type="number" step="0.5" value={form.championship_points_multiplier} onChange={e => upd("championship_points_multiplier", e.target.value)} className="bg-secondary" />
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} className="border-border">Cancel</Button>
          <Button onClick={handleSave} disabled={!form.discipline || saving} className="bg-primary text-primary-foreground">
            {saving ? "Saving..." : "Save Event"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}