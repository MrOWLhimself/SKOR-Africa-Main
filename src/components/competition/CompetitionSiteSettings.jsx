import { organizerContact } from "@/lib/organizerContact";
import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { toast } from "sonner";
import { generateSlug } from "@/lib/subdomainUtils";
import { validateProductionSubdomain } from "@/lib/subdomainEngine";
import { Copy, ExternalLink } from "lucide-react";
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";
import { SPORTS } from "@/lib/constants";

export default function CompetitionSiteSettings({ competition, onSaved }) {
  const contact = organizerContact(competition);
  const [form, setForm] = useState({
    name: competition.name || "",
    description: competition.description || "",
    sport: competition.sport || "Football",
    logo_url: competition.logo_url || "",
    banner_url: competition.banner_url || "",
    accent_color: competition.accent_color || "#BFFE00",
    subdomain: competition.subdomain || generateSlug(competition.name || ""),
    founded_year: competition.founded_year || "",
    organizer_name: competition.organizer_name || "",
    organizer_whatsapp: competition.organizer_whatsapp || "",
    venue_name: competition.venue_name || "",
    location_city: competition.location_city || "",
    location_state: competition.location_state || "",
    is_public: competition.is_public !== false,
    rules: competition.rules || "",
    contact_phone: contact.phone,
    contact_email: contact.email,
    contacts_info: contact.notes,
    custom_domain: competition.custom_domain || "",
    seo_title: competition.seo_title || "",
    seo_description: competition.seo_description || "",
    share_image_url: competition.share_image_url || "",
  });
  const [slugError, setSlugError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSubdomainChange = (v) => {
    const slug = generateSlug(v);
    set("subdomain", slug);
    setSlugError(validateProductionSubdomain(slug));
  };

  const uploadImage = async (field, file) => {
    try {
      const { file_url } = await skor.integrations.Core.UploadFile({ file });
      set(field, file_url);
      toast.success("Image uploaded!");
    } catch { toast.error("Upload failed"); }
  };

  const save = async () => {
    const err = validateProductionSubdomain(form.subdomain);
    if (err) { setSlugError(err); return; }
    setSaving(true);
    try {
      const { contact_phone, contact_email, ...settings } = form;
      const payload = { ...settings, contacts_info: JSON.stringify({ ...contact.stored, phone: contact_phone.trim(), email: contact_email.trim(), notes: form.contacts_info }), founded_year: form.founded_year === "" || form.founded_year == null ? null : Number(form.founded_year) };
      await skor.entities.Competition.update(competition.id, payload);
      toast.success("Competition settings saved!");
      onSaved?.();
    } catch (e) { toast.error(e?.message || "Save failed"); }
    setSaving(false);
  };

  const siteUrl = `https://skor.africa/competition/${competition.slug || form.subdomain || "your-competition"}`;

  const inp = { width: "100%", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, padding: "10px 12px", fontSize: 14, color: "#fff", outline: "none", boxSizing: "border-box" };
  const lbl = { fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.4)", display: "block", marginBottom: 5 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Live URL */}
      <div style={{ background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.2)", borderRadius: 14, padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p style={{ fontSize: 10, fontWeight: 800, color: "#BFFE00", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>Competition Microsite</p>
          <p style={{ fontSize: 14, fontFamily: "monospace", color: "#fff" }}>{siteUrl}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => { navigator.clipboard.writeText(siteUrl); toast.success("Copied!"); }} style={{ background: "rgba(191,254,0,0.1)", border: "1px solid rgba(191,254,0,0.25)", borderRadius: 8, padding: "7px 12px", color: "#BFFE00", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
            <Copy size={13} /> Copy
          </button>
          <a href={siteUrl} target="_blank" rel="noreferrer" style={{ background: "#BFFE00", color: "#0D1117", borderRadius: 8, padding: "7px 14px", fontSize: 12, fontWeight: 700, textDecoration: "none", display: "flex", alignItems: "center", gap: 5 }}>
            <ExternalLink size={13} /> Visit
          </a>
        </div>
      </div>

      {/* Basic info */}
      <Section title="Basic Information">
        <Grid>
          <Field label="Competition Name">
            <input value={form.name} onChange={e => set("name", e.target.value)} style={inp} />
          </Field>
          <Field label="Sport">
            <select value={form.sport} onChange={e => set("sport", e.target.value)} style={inp}>
              {SPORTS.map(s => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Founded Year">
            <input type="number" value={form.founded_year} onChange={e => set("founded_year", e.target.value)} placeholder="2024" style={inp} />
          </Field>
          <Field label="Accent Color">
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="color" value={form.accent_color} onChange={e => set("accent_color", e.target.value)} style={{ width: 44, height: 40, borderRadius: 8, border: "none", cursor: "pointer", background: "none", padding: 2 }} />
              <input value={form.accent_color} onChange={e => set("accent_color", e.target.value)} style={{ ...inp, flex: 1 }} />
            </div>
          </Field>
          <Field label="City">
            <input value={form.location_city} onChange={e => set("location_city", e.target.value)} style={inp} />
          </Field>
          <Field label="State">
            <input value={form.location_state} onChange={e => set("location_state", e.target.value)} style={inp} />
          </Field>
        </Grid>
        <Field label="Description / About">
          <textarea value={form.description} onChange={e => set("description", e.target.value)} rows={4} style={{ ...inp, resize: "vertical" }} />
        </Field>
        <Field label="Rules & Regulations">
          <textarea value={form.rules} onChange={e => set("rules", e.target.value)} rows={4} placeholder="Enter competition rules..." style={{ ...inp, resize: "vertical" }} />
        </Field>
      </Section>

      {/* Subdomain */}
      <Section title="Microsite URL">
        <Field label="Subdomain" error={slugError}>
          <div style={{ display: "flex" }}>
            <input value={form.subdomain} onChange={e => handleSubdomainChange(e.target.value)} placeholder="competition-name" style={{ ...inp, borderRadius: "10px 0 0 10px", borderRight: "none", flex: 1 }} />
            <span style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "0 10px 10px 0", padding: "10px 12px", fontSize: 13, color: "rgba(255,255,255,0.4)", whiteSpace: "nowrap" }}>.skor.africa</span>
          </div>
        </Field>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <input type="checkbox" checked={form.is_public} onChange={e => {
            const checked = e.target.checked;
            setForm(f => ({
              ...f,
              is_public: checked,
              ...( checked && (!f.status || f.status === "Draft") ? { status: "Open" } : {} ),
            }));
          }} />
          <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>Make this competition publicly visible {form.is_public && (!competition.status || competition.status === "Draft") ? "(will set status to Open)" : ""}</span>
        </div>
      </Section>

      {/* Custom Domain + SEO */}
      <Section title="Custom Domain & SEO">
        <Field label="Custom Domain">
          <input value={form.custom_domain} onChange={e => set("custom_domain", e.target.value.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))} placeholder="competition.com" style={inp} />
          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginTop: 4 }}>Point your domain CNAME to the SKÔR hosting target, then save it here.</p>
        </Field>
        <Field label="SEO Title">
          <input value={form.seo_title} onChange={e => set("seo_title", e.target.value)} placeholder={`${form.name} — Official Competition Website`} style={inp} />
        </Field>
        <Field label="SEO Description">
          <textarea value={form.seo_description} onChange={e => set("seo_description", e.target.value)} rows={3} placeholder="Short description for Google and social sharing" style={{ ...inp, resize: "vertical" }} />
        </Field>
        <ImageUploadOrUrl label="Social share image" value={form.share_image_url} onChange={v=>set("share_image_url",v)} preview={false} />
      </Section>

      {/* Branding */}
      <Section title="Branding">
        <Grid>
          <ImageField label="Competition Logo" value={form.logo_url} onChange={v => set("logo_url", v)} onUpload={f => uploadImage("logo_url", f)} />
          <ImageField label="Hero Banner" value={form.banner_url} onChange={v => set("banner_url", v)} onUpload={f => uploadImage("banner_url", f)} />
        </Grid>
      </Section>

      {/* Organizer */}
      <Section title="Organizer Contact">
        <p className="text-sm text-muted-foreground mb-4">These details appear publicly on the competition Contact tab. Use international format for WhatsApp, for example +234 followed by the number without its first zero.</p>
        <Grid>
          <Field label="Organizer Name">
            <input value={form.organizer_name} onChange={e => set("organizer_name", e.target.value)} style={inp} />
          </Field>
          <Field label="WhatsApp Number">
            <input value={form.organizer_whatsapp} onChange={e => set("organizer_whatsapp", e.target.value)} placeholder="+country code + number" style={inp} />
          </Field>
          <Field label="Public phone number">
            <input type="tel" value={form.contact_phone} onChange={e => set("contact_phone", e.target.value)} placeholder="+234..." style={inp} />
          </Field>
          <Field label="Public contact email">
            <input type="email" value={form.contact_email} onChange={e => set("contact_email", e.target.value)} style={inp} />
          </Field>
          <Field label="Main Venue">
            <input value={form.venue_name} onChange={e => set("venue_name", e.target.value)} style={inp} />
          </Field>
        </Grid>
        <Field label="Additional Contact Info">
          <textarea value={form.contacts_info} onChange={e => set("contacts_info", e.target.value)} rows={2} style={{ ...inp, resize: "none" }} />
        </Field>
      </Section>

      <button onClick={save} disabled={saving} style={{ background: "#BFFE00", color: "#0D1117", border: "none", borderRadius: 12, padding: "14px", fontFamily: "Bebas Neue, sans-serif", fontSize: 18, letterSpacing: 2, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1, fontWeight: 700 }}>
        {saving ? "SAVING..." : "SAVE SETTINGS"}
      </button>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 16, padding: 20 }}>
      <p style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 16 }}>{title}</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>
    </div>
  );
}

function Grid({ children }) {
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 14 }}>{children}</div>;
}

function Field({ label, error, children }) {
  return (
    <div>
      <label style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.4)", display: "block", marginBottom: 5 }}>{label}</label>
      {children}
      {error && <p style={{ fontSize: 11, color: "#f87171", marginTop: 4 }}>{error}</p>}
    </div>
  );
}

function ImageField({ label, value, onChange, onUpload }) {
  const inp = { width: "100%", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, padding: "10px 12px", fontSize: 13, color: "#fff", outline: "none", boxSizing: "border-box" };
  return (
    <div>
      <label style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.4)", display: "block", marginBottom: 5 }}>{label}</label>
      {value && <img src={value} alt={label} style={{ width: "100%", height: 80, objectFit: "cover", borderRadius: 8, marginBottom: 6 }} />}
      <div style={{ display: "flex", gap: 6 }}>
        <input value={value} onChange={e => onChange(e.target.value)} placeholder="Paste URL..." style={{ ...inp, flex: 1, fontSize: 12 }} />
        <label style={{ background: "#BFFE00", color: "#0D1117", borderRadius: 8, padding: "10px 12px", cursor: "pointer", fontWeight: 700, fontSize: 12, display: "flex", alignItems: "center", whiteSpace: "nowrap" }}>
          📤
          <input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ""; }} />
        </label>
      </div>
    </div>
  );
}
