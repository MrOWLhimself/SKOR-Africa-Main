import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { skor } from "@/api/skorClient";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { normalizeMobile, MOBILE_HINT } from "@/lib/phone";

const POSITIONS = ["Goalkeeper","Defender","Midfielder","Forward","Guard","Center","Other"];

export default function AddSquadPlayerModal({ open, onClose, team }) {
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    display_name: "",
    player_email: "",
    player_phone: "",
    position: "",
    jersey_number: "",
    photo_url: "",
  });

  const update = (f, v) => setForm(p => ({ ...p, [f]: v }));

  const handleSave = async () => {
    if (!form.display_name.trim()) { toast.error("Player name is required"); return; }
    const phone = normalizeMobile(form.player_phone);
    if (!phone) { toast.error(`WhatsApp number is required. ${MOBILE_HINT}`); return; }
    setSaving(true);
    // 1. Create or find Player
    let player;
    if (form.player_email) {
      const existing = await skor.entities.Player.filter({ player_email: form.player_email.trim() });
      if (existing.length > 0) {
        player = existing[0];
      }
    }
    if (!player) {
      player = await skor.entities.Player.create({
        display_name: form.display_name.trim(),
        player_email: form.player_email.trim() || undefined,
        player_phone: phone,
        position: form.position || undefined,
        photo_url: form.photo_url || undefined,
      });
    }

    // 2. Create TeamPlayer record
    await skor.entities.TeamPlayer.create({
      team_id: team.id,
      player_id: player.id,
      display_name: form.display_name.trim(),
      photo_url: form.photo_url || undefined,
      position: form.position || undefined,
      jersey_number: form.jersey_number ? parseInt(form.jersey_number) : undefined,
      player_email: form.player_email.trim() || undefined,
      player_phone: phone,
      status: "active",
      joined_date: new Date().toISOString().split("T")[0],
    });

    qc.invalidateQueries({ queryKey: ["team-squad", team.id] });
    toast.success(`${form.display_name} added to squad!`);
    setForm({ display_name: "", player_email: "", player_phone: "", position: "", jersey_number: "", photo_url: "" });
    setSaving(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-card border-border max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-primary" /> Add Player to {team?.name}
          </DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground -mt-1">This creates a permanent squad record for the player.</p>
        <div className="space-y-4">
          <div>
            <Label className="text-xs text-muted-foreground">Full Name *</Label>
            <Input value={form.display_name} onChange={e => update("display_name", e.target.value)} className="bg-secondary mt-1" placeholder="Player name" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground">Position</Label>
              <Select value={form.position} onValueChange={v => update("position", v)}>
                <SelectTrigger className="bg-secondary mt-1"><SelectValue placeholder="Select..." /></SelectTrigger>
                <SelectContent>{POSITIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Jersey #</Label>
              <Input type="number" value={form.jersey_number} onChange={e => update("jersey_number", e.target.value)} className="bg-secondary mt-1" placeholder="10" min={1} max={99} />
            </div>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Email (optional)</Label>
            <Input type="email" value={form.player_email} onChange={e => update("player_email", e.target.value)} className="bg-secondary mt-1" placeholder="player@email.com" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">WhatsApp number (required)</Label>
            <Input value={form.player_phone} onChange={e => update("player_phone", e.target.value)} className="bg-secondary mt-1" placeholder="+country code + number" />
          </div>
          <ImageUploadOrUrl label="Player photo" value={form.photo_url} onChange={v=>update("photo_url",v)} preview={false} />
          <div className="flex gap-3 pt-2">
            <Button variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button onClick={handleSave} disabled={saving || !form.display_name.trim()} className="flex-1 bg-primary text-primary-foreground">
              {saving ? "Saving..." : "Add to Squad"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}