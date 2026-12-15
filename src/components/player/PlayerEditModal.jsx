import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { skor } from "@/api/skorClient";
import { getMyPlayerContact } from "@/lib/playerContacts";
import { Upload } from "lucide-react";
import { POSITIONS } from "@/lib/constants";

const FEET = ["Right", "Left", "Both"];

export default function PlayerEditModal({ profile, onClose, onSave }) {
  const [form, setForm] = useState({ ...profile });
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingCutout, setUploadingCutout] = useState(false);

  const update = (f, v) => setForm(p => ({ ...p, [f]: v }));
  // WhatsApp is private (never on the public profile); load the owner's own number to edit it.
  useEffect(() => {
    let live = true;
    getMyPlayerContact().then((c) => { if (live && c?.profile_id === profile.id && c.whatsapp) setForm((p) => ({ ...p, whatsapp: p.whatsapp || c.whatsapp })); });
    return () => { live = false; };
  }, [profile.id]);

  const handlePhoto = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setUploadingPhoto(true);
    const { file_url } = await skor.integrations.Core.UploadFile({ file });
    update("photo_url", file_url);
    setUploadingPhoto(false);
  };

  const handleCover = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setUploadingCover(true);
    const { file_url } = await skor.integrations.Core.UploadFile({ file });
    update("cover_url", file_url);
    setUploadingCover(false);
  };

  const handleCutout = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setUploadingCutout(true);
    try { const { file_url } = await skor.integrations.Core.UploadFile({ file }); update("cutout_url", file_url); } finally { setUploadingCutout(false); }
  };

  const handleSave = async () => {
    if (!form.whatsapp) return;
    setSaving(true);
    await skor.entities.PlayerProfile.update(profile.id, form);
    onSave();
    setSaving(false);
    onClose();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto bg-[#111] border-white/10 text-white">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl text-white">EDIT PROFILE</DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Photo uploads */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label className="text-xs text-white/50 mb-2 block">Profile Photo</Label>
              <div className="relative h-24 rounded-xl overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center">
                {form.photo_url && <img src={form.photo_url} alt="" className="w-full h-full object-cover" />}
                <label className="absolute inset-0 flex items-center justify-center cursor-pointer bg-black/50 hover:bg-black/70 transition-colors">
                  <div className="text-center">
                    <Upload className="w-5 h-5 text-[#BFFE00] mx-auto mb-1" />
                    <span className="text-xs text-white/70">{uploadingPhoto ? "Uploading..." : "Upload"}</span>
                  </div>
                  <input type="file" className="hidden" accept="image/*" onChange={handlePhoto} />
                </label>
              </div>
            </div>
            <div>
              <Label className="text-xs text-white/50 mb-2 block">Cover Image</Label>
              <div className="relative h-24 rounded-xl overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center">
                {form.cover_url && <img src={form.cover_url} alt="" className="w-full h-full object-cover" />}
                <label className="absolute inset-0 flex items-center justify-center cursor-pointer bg-black/50 hover:bg-black/70 transition-colors">
                  <div className="text-center">
                    <Upload className="w-5 h-5 text-[#BFFE00] mx-auto mb-1" />
                    <span className="text-xs text-white/70">{uploadingCover ? "Uploading..." : "Upload"}</span>
                  </div>
                  <input type="file" className="hidden" accept="image/*" onChange={handleCover} />
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div><Label className="text-xs text-white/50">Full Name</Label><Input value={form.full_name || ""} onChange={e => update("full_name", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" /></div>
            <div><Label className="text-xs text-white/50">Nickname</Label><Input value={form.nickname || ""} onChange={e => update("nickname", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" /></div>
            <div><Label className="text-xs text-white/50">Current Team</Label><Input value={form.current_team || ""} onChange={e => update("current_team", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" /></div>
            <div>
              <Label className="text-xs text-white/50">Primary Position</Label>
              <Select value={form.primary_position || ""} onValueChange={v => update("primary_position", v)}>
                <SelectTrigger className="bg-white/10 border-white/20 text-white mt-1"><SelectValue placeholder="Position" /></SelectTrigger>
                <SelectContent>{POSITIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-white/50">Secondary Position</Label>
              <Select value={form.secondary_position || ""} onValueChange={v => update("secondary_position", v)}>
                <SelectTrigger className="bg-white/10 border-white/20 text-white mt-1"><SelectValue placeholder="Position" /></SelectTrigger>
                <SelectContent>{POSITIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-white/50">Preferred Foot</Label>
              <Select value={form.preferred_foot || ""} onValueChange={v => update("preferred_foot", v)}>
                <SelectTrigger className="bg-white/10 border-white/20 text-white mt-1"><SelectValue placeholder="Foot" /></SelectTrigger>
                <SelectContent>{FEET.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label className="text-xs text-white/50">Nationality</Label><Input value={form.nationality || ""} onChange={e => update("nationality", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="e.g. Nigerian" /></div>
            <div><Label className="text-xs text-white/50">Flag Emoji</Label><Input value={form.nationality_flag || ""} onChange={e => update("nationality_flag", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="🇳🇬" /></div>
            <div><Label className="text-xs text-white/50">Age</Label><Input type="number" value={form.age || ""} onChange={e => update("age", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" /></div>
            <div><Label className="text-xs text-white/50">Height</Label><Input value={form.height || ""} onChange={e => update("height", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="5'11" /></div>
            <div><Label className="text-xs text-white/50">Weight</Label><Input value={form.weight || ""} onChange={e => update("weight", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="75kg" /></div>
            <div><Label className="text-xs text-white/50">Jersey Number</Label><Input type="number" value={form.jersey_number || ""} onChange={e => update("jersey_number", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" /></div>
          </div>

          {/* Availability and Contact */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label className="text-xs text-white/50">Availability Status</Label>
              <Select value={form.availability || "Available"} onValueChange={v => update("availability", v)}>
                <SelectTrigger className="bg-white/10 border-white/20 text-white mt-1"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Available">Available</SelectItem>
                  <SelectItem value="Looking">Looking</SelectItem>
                  <SelectItem value="Signed">Signed</SelectItem>
                  <SelectItem value="Trialing">Trialing</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-white/50">WhatsApp *</Label>
              <Input value={form.whatsapp || ""} onChange={e => update("whatsapp", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="+country code + number" />
              <p className="mt-1 text-[11px] text-white/40">Private. Never shown on your public profile.</p>
            </div>
          </div>

          {/* Skills and Attributes */}
          <div className="pt-4 border-t border-white/10">
            <Label className="text-xs text-white/50 font-bold block mb-3">PLAYING ATTRIBUTES</Label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-white/40">Pace</Label>
                <Input type="number" min="0" max="99" value={form.pace || 70} onChange={e => update("pace", parseInt(e.target.value) || 70)} className="bg-white/10 border-white/20 text-white mt-1" />
              </div>
              <div>
                <Label className="text-xs text-white/40">Passing</Label>
                <Input type="number" min="0" max="99" value={form.passing || 70} onChange={e => update("passing", parseInt(e.target.value) || 70)} className="bg-white/10 border-white/20 text-white mt-1" />
              </div>
              <div>
                <Label className="text-xs text-white/40">Shooting</Label>
                <Input type="number" min="0" max="99" value={form.shooting || 70} onChange={e => update("shooting", parseInt(e.target.value) || 70)} className="bg-white/10 border-white/20 text-white mt-1" />
              </div>
              <div>
                <Label className="text-xs text-white/40">Dribbling</Label>
                <Input type="number" min="0" max="99" value={form.dribbling || 70} onChange={e => update("dribbling", parseInt(e.target.value) || 70)} className="bg-white/10 border-white/20 text-white mt-1" />
              </div>
              <div>
                <Label className="text-xs text-white/40">Strength</Label>
                <Input type="number" min="0" max="99" value={form.strength || 70} onChange={e => update("strength", parseInt(e.target.value) || 70)} className="bg-white/10 border-white/20 text-white mt-1" />
              </div>
              <div>
                <Label className="text-xs text-white/40">Defending</Label>
                <Input type="number" min="0" max="99" value={form.defending || 70} onChange={e => update("defending", parseInt(e.target.value) || 70)} className="bg-white/10 border-white/20 text-white mt-1" />
              </div>
              <div>
                <Label className="text-xs text-white/40">Vision</Label>
                <Input type="number" min="0" max="99" value={form.vision || 70} onChange={e => update("vision", parseInt(e.target.value) || 70)} className="bg-white/10 border-white/20 text-white mt-1" />
              </div>
              <div>
                <Label className="text-xs text-white/40">Stamina</Label>
                <Input type="number" min="0" max="99" value={form.stamina || 70} onChange={e => update("stamina", parseInt(e.target.value) || 70)} className="bg-white/10 border-white/20 text-white mt-1" />
              </div>
            </div>
          </div>

          {/* Social Media */}
          <div className="pt-4 border-t border-white/10">
            <Label className="text-xs text-white/50 font-bold block mb-3">SOCIAL MEDIA & LINKS</Label>
            <div className="grid grid-cols-2 gap-4">
              <div><Label className="text-xs text-white/40">Instagram</Label><Input value={form.instagram || ""} onChange={e => update("instagram", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="@username" /></div>
              <div><Label className="text-xs text-white/40">TikTok</Label><Input value={form.tiktok || ""} onChange={e => update("tiktok", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="@username" /></div>
              <div><Label className="text-xs text-white/40">Twitter</Label><Input value={form.twitter || ""} onChange={e => update("twitter", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="@username" /></div>
              <div><Label className="text-xs text-white/40">Facebook</Label><Input value={form.facebook || ""} onChange={e => update("facebook", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="Profile URL" /></div>
              <div><Label className="text-xs text-white/40">YouTube URL</Label><Input value={form.youtube_url || ""} onChange={e => update("youtube_url", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="Channel URL" /></div>
              <div><Label className="text-xs text-white/40">TikTok URL</Label><Input value={form.tiktok_url || ""} onChange={e => update("tiktok_url", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="Profile URL" /></div>
              <div><Label className="text-xs text-white/40">Instagram URL</Label><Input value={form.instagram_url || ""} onChange={e => update("instagram_url", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1" placeholder="Profile URL" /></div>
            </div>
          </div>

          {/* Player page: cut-out photo and privacy (edits are logged in player_profile_edits) */}
          <div className="pt-4 border-t border-white/10">
            <Label className="text-xs text-white/50 font-bold block mb-3">PLAYER PAGE &amp; PRIVACY</Label>
            <div className="grid gap-4 sm:grid-cols-[120px_1fr] items-start">
              <div>
                <Label className="text-xs text-white/40 mb-2 block">Cut-out photo</Label>
                <div className="relative h-32 rounded-xl overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center">
                  {form.cutout_url && <img src={form.cutout_url} alt="" className="w-full h-full object-contain" />}
                  <label className="absolute inset-0 flex items-center justify-center cursor-pointer bg-black/50 hover:bg-black/70 transition-colors">
                    <span className="text-xs text-white/70 text-center px-2">{uploadingCutout ? "Uploading..." : form.cutout_url ? "Replace" : "Upload PNG"}</span>
                    <input type="file" className="hidden" accept="image/png,image/webp" onChange={handleCutout} />
                  </label>
                </div>
                {form.cutout_url && <button type="button" className="mt-1 text-[11px] text-white/50 underline" onClick={() => update("cutout_url", null)}>Remove</button>}
              </div>
              <div className="space-y-3 text-sm">
                <p className="text-[11px] text-white/40">A transparent PNG of you without the background. The page uses it in place of your photo.</p>
                {[["show_age", "Show my age on my player page", false], ["cv_enabled", "Let people open my Player CV", true], ["search_hidden", "Hide my page from Google and other search engines", false]].map(([k, l, def]) => (
                  <label key={k} className="flex min-h-11 items-center gap-3 cursor-pointer">
                    <input type="checkbox" className="h-5 w-5 accent-[#BFFE00]" checked={form[k] == null ? def : !!form[k]} onChange={(e) => update(k, e.target.checked)} />
                    <span className="text-white/80">{l}</span>
                  </label>
                ))}
                <p className="text-[11px] text-white/40">Your phone, email, date of birth and address are never shown on your player page.</p>
              </div>
            </div>
          </div>

          <div>
            <Label className="text-xs text-white/50">Bio</Label>
            <Textarea value={form.bio || ""} onChange={e => update("bio", e.target.value)} className="bg-white/10 border-white/20 text-white mt-1 resize-none h-20" placeholder="Tell your story..." />
          </div>

          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="flex-1 border-white/20 text-white hover:bg-white/10" onClick={onClose}>Cancel</Button>
            <Button className="flex-1 bg-[#BFFE00] text-black font-bold hover:bg-[#BFFE00]/90" onClick={handleSave} disabled={saving || !form.whatsapp}>
              {saving ? "Saving..." : "Save Profile"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}