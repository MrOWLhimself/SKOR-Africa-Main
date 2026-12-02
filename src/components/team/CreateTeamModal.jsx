import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Shield } from "lucide-react";

export default function CreateTeamModal({ open, onClose }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", captain_name: "", captain_whatsapp: "", logo_url: "" });
  const [saving, setSaving] = useState(false);

  const update = (f, v) => setForm(p => ({ ...p, [f]: v }));

  const handleCreate = async () => {
    if (!form.name.trim()) { toast.error("Team name is required"); return; }
    setSaving(true);
    await skor.entities.Team.create({
      name: form.name.trim(),
      captain_name: form.captain_name || user?.full_name || "",
      captain_whatsapp: form.captain_whatsapp || "",
      logo_url: form.logo_url || "",
      manager_user_id: user?.id || "",
      manager_email: user?.email || "",
      is_permanent: true,
      registration_status: "Confirmed",
    });
    qc.invalidateQueries({ queryKey: ["my-permanent-teams"] });
    toast.success(`${form.name} created!`);
    setForm({ name: "", captain_name: "", captain_whatsapp: "", logo_url: "" });
    setSaving(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-card border-border max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl flex items-center gap-2">
            <Shield className="w-5 h-5 text-primary" /> Create Club / Team
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs text-muted-foreground">Team / Club Name *</Label>
            <Input value={form.name} onChange={e => update("name", e.target.value)} placeholder="e.g. Lagos FC" className="bg-secondary mt-1" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Manager / Captain Name</Label>
            <Input value={form.captain_name} onChange={e => update("captain_name", e.target.value)} className="bg-secondary mt-1" placeholder={user?.full_name || ""} />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">WhatsApp Number</Label>
            <Input value={form.captain_whatsapp} onChange={e => update("captain_whatsapp", e.target.value)} className="bg-secondary mt-1" placeholder="+country code + number" />
          </div>
          <ImageUploadOrUrl label="Team / club logo" value={form.logo_url} onChange={v=>update("logo_url",v)} preview={false} />
          <div className="flex gap-3 pt-2">
            <Button variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button onClick={handleCreate} disabled={saving || !form.name.trim()} className="flex-1 bg-primary text-primary-foreground">
              {saving ? "Creating..." : "Create Team"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}