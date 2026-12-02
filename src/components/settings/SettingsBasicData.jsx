import React, { useState, useRef } from "react";
import { skor } from "@/api/skorClient";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SectionHeader, SettingsCard, SettingsRow, EditButton, BottomSheet } from "./SettingsSection";
import { Calendar, X, Phone, Palette, FileText, Trophy, Paperclip, MapPin, Globe
} from "lucide-react";
import { toast } from "sonner";

const NIGERIAN_STATES = [
  "Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno",
  "Cross River","Delta","Ebonyi","Edo","Ekiti","Enugu","FCT - Abuja","Gombe",
  "Imo","Jigawa","Kaduna","Kano","Katsina","Kebbi","Kogi","Kwara","Lagos",
  "Nasarawa","Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers","Sokoto",
  "Taraba","Yobe","Zamfara"
];

export default function SettingsBasicData({ form, setForm, tournamentId }) {
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [activeSheet, setActiveSheet] = useState(null);
  const [contacts, setContacts] = useState({
    name: "", phone: "", whatsapp: "", email: ""
  });
  const [rulesText, setRulesText] = useState(form.rules || "");
  const [awardsText, setAwardsText] = useState(form.awards || "");

  const AWARD_PRESETS = [
    { label: "🏆 Winner Trophy", value: "Winner Trophy" },
    { label: "🥈 Runner-Up Medal", value: "Runner-Up Medal" },
    { label: "🥉 Third Place Medal", value: "Third Place Medal" },
    { label: "⚽ Top Scorer / Golden Boot", value: "Top Scorer (Golden Boot)" },
    { label: "🧤 Best Goalkeeper / Golden Glove", value: "Best Goalkeeper (Golden Glove)" },
    { label: "⭐ Best Player / MVP", value: "Best Player (MVP)" },
    { label: "🎖️ Best Young Player", value: "Best Young Player" },
    { label: "🤝 Fair Play Award", value: "Fair Play Award" },
    { label: "🏅 Best Coach", value: "Best Coach" },
    { label: "🎯 Best Midfielder", value: "Best Midfielder" },
    { label: "🛡️ Best Defender", value: "Best Defender" },
    { label: "🌟 Tournament All-Star Team", value: "Tournament All-Star Team" },
    { label: "💰 Cash Prize (1st)", value: "Cash Prize – 1st Place" },
    { label: "💵 Cash Prize (2nd)", value: "Cash Prize – 2nd Place" },
  ];

  const toggleAwardPreset = (val) => {
    const current = awardsText ? awardsText.split("\n").map(s => s.trim()).filter(Boolean) : [];
    const exists = current.includes(val);
    const updated = exists ? current.filter(a => a !== val) : [...current, val];
    setAwardsText(updated.join("\n"));
  };
  const [locationMode, setLocationMode] = useState(
    form.location_city ? "inperson" : "internet"
  );
  const fileRef = useRef();
  const attachRef = useRef();

  const update = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const handleBannerUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    try {
      const { file_url } = await skor.integrations.Core.UploadFile({ file });
      update("banner_url", file_url);
      toast.success("Banner uploaded");
    } catch (err) {
      console.error("Banner upload failed:", err);
      toast.error("Failed to upload banner");
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleAttachmentUpload = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    setUploadingAttachment(true);
    try {
      const { file_url } = await skor.integrations.Core.UploadFile({ file });
      const current = Array.isArray(form.attachments) ? form.attachments : [];
      update("attachments", [...current, { name: file.name, url: file_url, uploaded_at: new Date().toISOString() }]);
      toast.success("Attachment uploaded. Save tournament settings to publish it.");
    } catch (error) {
      toast.error(error.message || "Attachment upload failed");
    } finally { setUploadingAttachment(false); }
  };

  const saveContacts = () => {
    update("contacts_info", JSON.stringify(contacts));
    setActiveSheet(null);
    toast.success("Contacts saved");
  };

  const saveRules = () => {
    update("rules", rulesText);
    setActiveSheet(null);
  };

  const saveAwards = () => {
    update("awards", awardsText);
    setActiveSheet(null);
  };

  const initials = form.name?.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase() || "T";

  return (
    <div>
      <SectionHeader label="Basic Data" />

      {/* Banner / Logo */}
      <div className="flex gap-4 mb-6 items-start">
        <button
          onClick={() => fileRef.current?.click()}
          className="w-20 h-20 rounded-2xl bg-secondary border-2 border-dashed border-border flex items-center justify-center overflow-hidden shrink-0 relative"
        >
          {form.banner_url ? (
            <img src={form.banner_url} alt="banner" className="w-full h-full object-cover" />
          ) : (
            <span className="font-heading text-2xl text-primary">{initials}</span>
          )}
          {uploadingBanner && (
            <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          )}
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleBannerUpload} />
        <div className="flex-1">
          <p className="text-sm font-medium">Tournament Logo / Banner</p>
          <p className="text-xs text-muted-foreground mt-1">Tap the square to upload. Shown on your public tournament page.</p>
          {form.banner_url && (
            <button onClick={() => update("banner_url", "")} className="text-xs text-destructive mt-1">Remove image</button>
          )}
        </div>
      </div>

      <SettingsCard>
        <div className="py-3 border-b border-border/40">
          <label className="text-xs text-muted-foreground">Tournament Title *</label>
          <Input
            value={form.name}
            onChange={e => update("name", e.target.value)}
            className="mt-1 bg-transparent border-0 border-b border-border/40 rounded-none px-0 focus-visible:ring-0 text-base font-medium"
            placeholder="e.g. Lagos Street Football Cup 2026"
          />
        </div>

        <div className="py-3 border-b border-border/40">
          <label className="text-xs text-muted-foreground">Subtitle / Short Code</label>
          <Input
            value={form.slug}
            onChange={e => update("slug", e.target.value)}
            className="mt-1 bg-transparent border-0 border-b border-border/40 rounded-none px-0 focus-visible:ring-0 text-sm"
            placeholder="e.g. LSFC2026"
          />
        </div>

        <div className="py-3 border-b border-border/40">
          <label className="text-xs text-muted-foreground">Description</label>
          <textarea
            value={form.description || ""}
            onChange={e => update("description", e.target.value)}
            rows={3}
            className="w-full mt-1 bg-transparent border-0 resize-none text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            placeholder="Full description visible to fans and players..."
          />
        </div>

        {/* Start Date */}
        <div className="flex items-center gap-3 py-3 border-b border-border/40">
          <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">Start Date</label>
            <input
              type="date"
              value={form.start_date}
              onChange={e => update("start_date", e.target.value)}
              className="block w-full bg-transparent text-sm text-foreground focus:outline-none mt-0.5"
            />
          </div>
          {form.start_date && (
            <button onClick={() => update("start_date", "")} className="text-destructive">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* End Date */}
        <div className="flex items-center gap-3 py-3 border-b border-border/40">
          <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">End Date</label>
            <input
              type="date"
              value={form.end_date}
              onChange={e => update("end_date", e.target.value)}
              className="block w-full bg-transparent text-sm text-foreground focus:outline-none mt-0.5"
            />
          </div>
          {form.end_date && (
            <button onClick={() => update("end_date", "")} className="text-destructive">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <SettingsRow icon={Phone} label="Contacts" subtitle={form.contacts_info ? "Organizer contact info saved" : "Add organizer contacts"} action={<EditButton onClick={() => setActiveSheet("contacts")} />} />
        <SettingsRow icon={Palette} label="Accent Color" subtitle={<span className="flex items-center gap-2">Theme color <span className="inline-block w-4 h-4 rounded-full border border-border" style={{ background: form.accent_color }} /></span>} action={
          <input type="color" value={form.accent_color} onChange={e => update("accent_color", e.target.value)}
            className="w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer" />
        } />
        <SettingsRow icon={FileText} label="Tournament Rules" subtitle={form.rules ? `${form.rules.length} chars` : "No rules set"} action={<EditButton onClick={() => setActiveSheet("rules")} />} />
        <SettingsRow icon={Trophy} label="Awards" subtitle={form.awards ? "Awards listed" : "No awards set"} action={<EditButton onClick={() => setActiveSheet("awards")} />} />
        <SettingsRow icon={Paperclip} label={`Attachments (${form.attachments?.length || 0})`} subtitle={uploadingAttachment ? "Uploading..." : "Upload rulebook PDFs or schedules"} action={<EditButton onClick={() => attachRef.current?.click()} label="Upload" />} />
        <input ref={attachRef} type="file" accept=".pdf,.doc,.docx" className="hidden" onChange={handleAttachmentUpload} disabled={uploadingAttachment} />
        {(form.attachments || []).map((attachment, index) => <div key={`${attachment.url}-${index}`} className="flex items-center gap-2 border-b border-border/40 py-2 text-xs"><a href={attachment.url} target="_blank" rel="noreferrer" className="flex-1 truncate text-primary">{attachment.name}</a><button type="button" className="text-destructive" onClick={() => update("attachments", form.attachments.filter((_, i) => i !== index))}>Remove</button></div>)}

        {/* Location */}
        <div className="py-3">
          <div className="flex items-center gap-2 mb-3">
            <MapPin className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-medium">Location</span>
          </div>
          <div className="space-y-2 ml-6">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="loc" checked={locationMode === "internet"} onChange={() => { setLocationMode("internet"); update("location_city", ""); update("location_state", ""); }} className="accent-primary" />
              <Globe className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm">Tournament played on the internet</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="loc" checked={locationMode === "inperson"} onChange={() => setLocationMode("inperson")} className="accent-primary" />
              <MapPin className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm">Tournament played in person</span>
            </label>
          </div>
          {locationMode === "inperson" && (
            <div className="ml-6 mt-3 space-y-2">
              <Input value={form.location_city} onChange={e => update("location_city", e.target.value)}
                placeholder="City / Venue name" className="bg-secondary border-border text-sm" />
              <select value={form.location_state} onChange={e => update("location_state", e.target.value)}
                className="w-full bg-secondary border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none">
                <option value="">Select State</option>
                {NIGERIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}
        </div>
      </SettingsCard>

      {/* Contacts Sheet */}
      <BottomSheet open={activeSheet === "contacts"} onClose={() => setActiveSheet(null)} title="Contacts">
        <div className="space-y-3">
          {["name","phone","whatsapp","email"].map(k => (
            <div key={k}>
              <label className="text-xs text-muted-foreground capitalize">{k === "whatsapp" ? "WhatsApp Number" : k.charAt(0).toUpperCase() + k.slice(1)}</label>
              <Input value={contacts[k]} onChange={e => setContacts(c => ({ ...c, [k]: e.target.value }))}
                className="mt-1 bg-secondary border-border" placeholder={k === "email" ? "email@example.com" : k === "phone" || k === "whatsapp" ? "+country code + number" : "Organizer name"} />
            </div>
          ))}
          <Button className="w-full bg-primary text-primary-foreground mt-2" onClick={saveContacts}>Save Contacts</Button>
        </div>
      </BottomSheet>

      {/* Rules Sheet */}
      <BottomSheet open={activeSheet === "rules"} onClose={() => setActiveSheet(null)} title="Tournament Rules">
        <textarea value={rulesText} onChange={e => setRulesText(e.target.value)} rows={12}
          className="w-full bg-secondary rounded-xl p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none resize-none border border-border"
          placeholder="Write the official tournament rules here..." />
        <Button className="w-full bg-primary text-primary-foreground mt-3" onClick={saveRules}>Save Rules</Button>
      </BottomSheet>

      {/* Awards Sheet */}
      <BottomSheet open={activeSheet === "awards"} onClose={() => setActiveSheet(null)} title="Awards">
        <p className="text-xs text-muted-foreground mb-3">Tap to add standard awards, or type your own below.</p>
        <div className="flex flex-wrap gap-2 mb-4">
          {AWARD_PRESETS.map(a => {
            const selected = awardsText.split("\n").map(s => s.trim()).includes(a.value);
            return (
              <button key={a.value} onClick={() => toggleAwardPreset(a.value)}
                className="text-xs px-3 py-1.5 rounded-full font-medium transition-all"
                style={{
                  background: selected ? "rgba(191,254,0,0.15)" : "rgba(255,255,255,0.06)",
                  border: selected ? "1px solid rgba(191,254,0,0.4)" : "1px solid rgba(255,255,255,0.1)",
                  color: selected ? "#BFFE00" : "rgba(255,255,255,0.65)",
                }}>
                {a.label}
              </button>
            );
          })}
        </div>
        <textarea value={awardsText} onChange={e => setAwardsText(e.target.value)} rows={5}
          className="w-full bg-secondary rounded-xl p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none resize-none border border-border"
          placeholder="Or type custom awards here, one per line..." />
        <Button className="w-full bg-primary text-primary-foreground mt-3" onClick={saveAwards}>Save Awards</Button>
      </BottomSheet>
    </div>
  );
}
