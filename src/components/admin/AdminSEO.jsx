import React, { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Check, Globe, Map, Send, CheckCircle2, AlertCircle } from "lucide-react";
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";

const SETTINGS_CONFIG = [
  { key: "site_title", label: "Site Title", type: "input", placeholder: "Skôr Africa — The Tournament OS" },
  { key: "meta_description", label: "Meta Description", type: "textarea", placeholder: "Run your sports tournaments on Africa's #1 platform" },
  { key: "og_image", label: "OG image", type: "image", placeholder: "https://..." },
  { key: "contact_email", label: "Contact Email", type: "input", placeholder: "hello@skor.africa" },
  { key: "contact_whatsapp", label: "Contact WhatsApp", type: "input", placeholder: "+country code + number" },
  { key: "contact_address", label: "Contact Address", type: "textarea", placeholder: "Lagos, Nigeria" },
  { key: "hero_heading", label: "Hero Heading", type: "input", placeholder: "THE TOURNAMENT OS FOR AFRICA" },
  { key: "hero_subtext", label: "Hero Subtext", type: "textarea", placeholder: "Create, manage and grow your sports tournaments..." },
  { key: "privacy_policy", label: "Privacy Policy Content", type: "textarea", placeholder: "Enter full privacy policy text..." },
  { key: "terms", label: "Terms & Conditions Content", type: "textarea", placeholder: "Enter full terms and conditions text..." },
];

export default function AdminSEO() {
  const [form, setForm] = useState({});
  const initialized = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [sitemapForm, setSitemapForm] = useState({ site_url: "", sitemap_url: "" });
  const [sitemapStatus, setSitemapStatus] = useState(null); // null | 'loading' | 'success' | 'error'
  const [sitemapMsg, setSitemapMsg] = useState("");
  const queryClient = useQueryClient();

  const { data: settings = [] } = useQuery({
    queryKey: ["site-settings"],
    queryFn: () => skor.entities.SiteSetting.list(),
  });

  useEffect(() => {
    if (!settings || !Array.isArray(settings) || settings.length === 0) return;
    if (initialized.current) return;
    initialized.current = true;
    const map = {};
    settings.forEach(s => { map[s.key] = s.value || ""; });
    setForm(map);
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    setSaveError("");
    try {
      for (const cfg of SETTINGS_CONFIG) {
        const existing = settings.find(s => s.key === cfg.key);
        if (existing) {
          await skor.entities.SiteSetting.update(existing.id, { value: form[cfg.key] || "", label: cfg.label });
        } else {
          await skor.entities.SiteSetting.create({ key: cfg.key, value: form[cfg.key] || "", label: cfg.label });
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (error) {
      setSaveError(error?.message || "The SEO settings could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const handleSitemapSubmit = async () => {
    if (!sitemapForm.site_url || !sitemapForm.sitemap_url) return;
    setSitemapStatus('loading');
    setSitemapMsg("");
    try {
      const res = await skor.functions.invoke("submitSitemap", sitemapForm);
      if (!res.data?.success) throw new Error(res.data?.error || "Failed to verify sitemap.");
      setSitemapStatus('success');
      setSitemapMsg(`Sitemap verified. ${res.data.url_count || 0} public URLs found.`);
    } catch (error) {
      setSitemapStatus('error');
      setSitemapMsg(error?.message || "Failed to verify sitemap.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-primary" />
          <h3 className="font-heading text-xl text-foreground">Site Settings & SEO</h3>
        </div>
        <Button onClick={handleSave} disabled={saving} className="bg-primary text-primary-foreground gap-2">
          {saved ? <><Check className="w-4 h-4" /> Saved!</> : saving ? "Saving..." : "Save All"}
        </Button>
      </div>
      {saveError && <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{saveError}</div>}

      {/* Sitemap Submission */}
      <div className="p-5 rounded-xl bg-secondary border border-border space-y-4">
        <div className="flex items-center gap-2">
          <Map className="w-4 h-4 text-primary" />
          <h4 className="font-heading text-lg">Verify Sitemap</h4>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="text-xs text-muted-foreground mb-1 block">Site URL (e.g. https://yourdomain.com/)</Label>
            <Input
              value={sitemapForm.site_url}
              onChange={e => setSitemapForm(p => ({ ...p, site_url: e.target.value }))}
              placeholder="https://skor.africa/"
              className="bg-card border-border"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1 block">Sitemap URL (e.g. https://yourdomain.com/sitemap.xml)</Label>
            <Input
              value={sitemapForm.sitemap_url}
              onChange={e => setSitemapForm(p => ({ ...p, sitemap_url: e.target.value }))}
              placeholder="https://skor.africa/sitemap.xml"
              className="bg-card border-border"
            />
          </div>
        </div>
        <div className="flex items-center gap-4">
          <Button
            onClick={handleSitemapSubmit}
            disabled={sitemapStatus === 'loading' || !sitemapForm.site_url || !sitemapForm.sitemap_url}
            className="bg-primary text-primary-foreground gap-2"
          >
            <Send className="w-4 h-4" />
            {sitemapStatus === 'loading' ? "Checking..." : "Verify Sitemap"}
          </Button>
          {sitemapStatus === 'success' && (
            <span className="flex items-center gap-1 text-sm text-green-400"><CheckCircle2 className="w-4 h-4" />{sitemapMsg}</span>
          )}
          {sitemapStatus === 'error' && (
            <span className="flex items-center gap-1 text-sm text-destructive"><AlertCircle className="w-4 h-4" />{sitemapMsg}</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {SETTINGS_CONFIG.map(cfg => (
          <div key={cfg.key} className={cfg.type === "textarea" && (cfg.key === "privacy_policy" || cfg.key === "terms") ? "lg:col-span-2" : ""}>
            <Label className="text-xs text-muted-foreground mb-1 block">{cfg.label}</Label>
            {cfg.type === "image" ? (
              <ImageUploadOrUrl value={form[cfg.key] || ""} onChange={v => setForm(p => ({ ...p, [cfg.key]: v }))} label={cfg.label} preview={false} />
            ) : cfg.type === "textarea" ? (
              <Textarea
                value={form[cfg.key] || ""}
                onChange={e => setForm(p => ({ ...p, [cfg.key]: e.target.value }))}
                placeholder={cfg.placeholder}
                className={`bg-secondary border-border resize-none ${cfg.key === "privacy_policy" || cfg.key === "terms" ? "h-60" : "h-20"}`}
              />
            ) : (
              <Input
                value={form[cfg.key] || ""}
                onChange={e => setForm(p => ({ ...p, [cfg.key]: e.target.value }))}
                placeholder={cfg.placeholder}
                className="bg-secondary border-border"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
