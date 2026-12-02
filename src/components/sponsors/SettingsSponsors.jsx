import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, CheckCircle, Shield, FileText } from "lucide-react";
import SponsorshipDeckGenerator from "@/components/sponsors/SponsorshipDeckGenerator";
import CommercialCampaignManager from "@/components/sponsors/CommercialCampaignManager";
import { removeSponsorAndVerify } from "@/lib/sponsorRemoval";

const TIERS = [
  { value: "associate", label: "Associate", color: "#6B7280", desc: "Footer logo + graphics watermark" },
  { value: "official_partner", label: "Official Partner", color: "#3B82F6", desc: "Banner card + PDF logos + banner header" },
  { value: "official_sponsor", label: "Official Sponsor", color: "#8B5CF6", desc: "Branded section headers + all above" },
  { value: "title", label: "Title Sponsor", color: "#BFFE00", desc: "Splash screen + live score + rename + all above" },
];

const CATEGORIES = [
  "beverages","telecoms","sportswear","banking","food","media","betting","automotive","healthcare","other"
];

const TIER_ORDER = { title: 0, official_sponsor: 1, official_partner: 2, associate: 3 };

export default function SettingsSponsors({ tournamentId, tournament, teams, players }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [showDeck, setShowDeck] = useState(false);

  const { data: sponsors = [], isPending: sponsorsLoading, isError: sponsorsFailed, refetch: refreshSponsors, isFetching } = useQuery({
    queryKey: ["sponsors", tournamentId],
    queryFn: () => skor.entities.TournamentSponsor.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const sorted = [...sponsors].sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9));

  const deleteMutation = useMutation({
    mutationFn: (id) => removeSponsorAndVerify(id, skor.entities.TournamentSponsor),
    retry: false,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sponsors", tournamentId] }); toast.success("Sponsor removed"); },
    onError: (error) => { toast.error(error.message); },
  });

  const { data: followers = [] } = useQuery({
    queryKey: ["tournament-followers", tournamentId],
    queryFn: () => skor.entities.TournamentFollower.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });
  const followerCount = followers.length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-heading text-xl">SPONSORS</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Manage brand partners and sponsorship tiers</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowDeck(true)} className="gap-1 border-border text-xs">
            <FileText className="w-3.5 h-3.5" /> Pitch Deck
          </Button>
          <Button size="sm" onClick={() => { setEditing(null); setShowForm(true); }} className="gap-1 bg-primary text-primary-foreground text-xs">
            <Plus className="w-3.5 h-3.5" /> Add Sponsor
          </Button>
        </div>
      </div>

      {/* Active sponsors list */}
      {(sponsorsFailed || deleteMutation.isError) && (
        <div role="alert" className="rounded-xl border border-destructive/40 p-3 text-sm space-y-2">
          <p>{sponsorsFailed ? "Could not load the sponsor list. Check your connection and refresh." : deleteMutation.error.message}</p>
          <Button variant="outline" size="sm" disabled={isFetching} onClick={async () => {
            const result = await refreshSponsors();
            if (!result.isError) deleteMutation.reset();
          }}>{isFetching ? "Refreshing..." : "Refresh sponsors"}</Button>
        </div>
      )}
      {sponsorsLoading ? <p role="status" className="text-sm text-muted-foreground">Loading sponsors...</p> : !sponsorsFailed && sorted.length === 0 ? (
        <div className="text-center py-10 rounded-2xl border border-dashed border-border">
          <Shield className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
          <p className="font-semibold text-sm">No sponsors yet</p>
          <p className="text-xs text-muted-foreground mt-1">Add your first sponsor to unlock branding across the tournament.</p>
          <Button size="sm" onClick={() => { setEditing(null); setShowForm(true); }} className="mt-3 gap-1 bg-primary text-primary-foreground">
            <Plus className="w-3.5 h-3.5" /> Add Sponsor
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {sorted.map(s => {
            const tier = TIERS.find(t => t.value === s.tier);
            const isVerified = s.payment_status === "paid_platform";
            return (
              <div key={s.id} className="flex items-center gap-3 p-3 rounded-2xl border border-border bg-card">
                {s.logo_url ? (
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-white flex items-center justify-center shrink-0">
                    <img src={s.logo_url} alt={s.company_name} className="w-full h-full object-contain p-1" />
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center shrink-0 font-heading text-xl">
                    {s.company_name?.[0]}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm truncate">{s.company_name}</span>
                    {isVerified && <CheckCircle className="w-3.5 h-3.5 text-primary shrink-0" />}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded"
                      style={{ background: `${tier?.color}20`, color: tier?.color }}>
                      {tier?.label}
                    </span>
                    {s.category && (
                      <span className="text-[10px] text-muted-foreground capitalize">{s.category}</span>
                    )}
                    <span className="text-[10px]" style={{ color: s.is_active ? "#4CAF50" : "#E53935" }}>
                      {s.is_active ? "● Active" : "● Inactive"}
                    </span>
                  </div>
                  {/* Basic analytics */}
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {teams.length} teams · {players.length} players · {followerCount} followers · {s.amount_paid > 0 ? `₦${s.amount_paid.toLocaleString()} paid` : "Payment pending"}
                  </p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button size="icon" variant="ghost" className="w-7 h-7" onClick={() => { setEditing(s); setShowForm(true); }}>
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" className="w-7 h-7 text-destructive hover:text-destructive"
                    aria-label={`Remove ${s.company_name}`} disabled={deleteMutation.isPending || isFetching || sponsorsFailed || deleteMutation.isError}
                    onClick={() => { if (confirm(`Remove ${s.company_name}?`)) deleteMutation.mutate(s.id); }}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CommercialCampaignManager tournament={tournament} />

      {/* Tier breakdown reference */}
      <div className="rounded-2xl border border-border p-4 space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">TIER PLACEMENT RIGHTS</p>
        {TIERS.map(t => (
          <div key={t.value} className="flex items-start gap-2">
            <div className="w-2 h-2 rounded-full mt-1.5 shrink-0" style={{ background: t.color }} />
            <div>
              <span className="text-xs font-bold" style={{ color: t.color }}>{t.label}</span>
              <span className="text-xs text-muted-foreground ml-1.5">{t.desc}</span>
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <SponsorForm
          tournamentId={tournamentId}
          sponsors={sponsors}
          editing={editing}
          onClose={() => { setShowForm(false); setEditing(null); }}
          onSaved={() => qc.invalidateQueries({ queryKey: ["sponsors", tournamentId] })}
        />
      )}

      {showDeck && (
        <SponsorshipDeckGenerator
          tournament={tournament}
          sponsors={sponsors}
          teams={teams}
          players={players}
          onClose={() => setShowDeck(false)}
        />
      )}
    </div>
  );
}

function SponsorForm({ tournamentId, sponsors, editing, onClose, onSaved }) {
  const [form, setForm] = useState({
    company_name: editing?.company_name || "",
    logo_url: editing?.logo_url || "",
    tier: editing?.tier || "associate",
    category: editing?.category || "",
    tagline: editing?.tagline || "",
    website_url: editing?.website_url || "",
    whatsapp: editing?.whatsapp || "",
    section_label: editing?.section_label || "",
    package_price: editing?.package_price || "",
    payment_status: editing?.payment_status || "unpaid",
    amount_paid: editing?.amount_paid || "",
    is_active: editing?.is_active !== false,
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Exclusivity check
  const conflictingSponsor = sponsors.find(s =>
    s.id !== editing?.id &&
    s.category === form.category &&
    form.category &&
    s.is_active
  );

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await skor.integrations.Core.UploadFile({ file });
      setForm(f => ({ ...f, logo_url: file_url }));
    } catch {
      toast.error("Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!form.company_name.trim()) { toast.error("Company name required"); return; }
    if (conflictingSponsor) {
      toast.error(`${conflictingSponsor.company_name} already holds the ${form.category} category slot.`);
      return;
    }
    setSaving(true);
    try {
      const data = {
        company_name: form.company_name.trim(),
        logo_url: form.logo_url || null,
        tier: form.tier,
        category: form.category || null,
        tagline: form.tagline || null,
        website_url: form.website_url || null,
        whatsapp: form.whatsapp || null,
        section_label: form.section_label || null,
        payment_status: form.payment_status,
        is_active: form.is_active,
        tournament_id: tournamentId,
        package_price: form.package_price ? Number(form.package_price) : 0,
        amount_paid: form.amount_paid ? Number(form.amount_paid) : 0,
      };
      if (editing) await skor.entities.TournamentSponsor.update(editing.id, data);
      else await skor.entities.TournamentSponsor.create(data);
      await onSaved();
      onClose();
      toast.success(editing ? "Sponsor updated!" : "Sponsor added!");
    } catch (error) {
      toast.error(`Sponsor was not saved: ${error.message || "database error"}`);
    } finally {
      setSaving(false);
    }
  };

  const selectedTier = TIERS.find(t => t.value === form.tier);

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="bg-card border-border max-w-md w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {editing ? "Edit Sponsor" : "Add Sponsor"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          {/* Tier */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Tier</label>
            <Select value={form.tier} onValueChange={v => setForm(f => ({ ...f, tier: v }))}>
              <SelectTrigger className="bg-secondary">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIERS.map(t => (
                  <SelectItem key={t.value} value={t.value}>
                    <span style={{ color: t.color }} className="font-bold">{t.label}</span>
                    <span className="text-muted-foreground text-xs ml-2">{t.desc}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedTier && (
              <p className="text-xs text-muted-foreground mt-1">{selectedTier.desc}</p>
            )}
          </div>

          {/* Company name */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Company Name *</label>
            <Input value={form.company_name} onChange={e => setForm(f => ({ ...f, company_name: e.target.value }))}
              placeholder="e.g. Pepsi Nigeria" className="bg-secondary" />
          </div>

          {/* Logo */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Logo</label>
            {form.logo_url && (
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-white mb-2 flex items-center justify-center">
                <img src={form.logo_url} alt="" className="w-full h-full object-contain p-1.5" />
              </div>
            )}
            <label className="cursor-pointer">
              <div className="text-xs text-muted-foreground border border-dashed border-border rounded-xl px-3 py-2 text-center hover:border-primary/40 transition-colors">
                {uploading ? "Uploading..." : "Click to upload logo (PNG/SVG preferred)"}
              </div>
              <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} disabled={uploading} />
            </label>
          </div>

          {/* Category */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Brand Category</label>
            <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
              <SelectTrigger className="bg-secondary"><SelectValue placeholder="Select category..." /></SelectTrigger>
              <SelectContent>
                {CATEGORIES.map(c => (
                  <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {conflictingSponsor && (
              <p className="text-xs text-destructive mt-1">⚠️ {conflictingSponsor.company_name} already holds this category slot.</p>
            )}
          </div>

          {/* Tagline */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Tagline</label>
            <Input value={form.tagline} onChange={e => setForm(f => ({ ...f, tagline: e.target.value }))}
              placeholder="e.g. Nigeria's No.1 Drink" className="bg-secondary" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Website URL</label>
              <Input value={form.website_url} onChange={e => setForm(f => ({ ...f, website_url: e.target.value }))}
                placeholder="https://..." className="bg-secondary" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">WhatsApp</label>
              <Input value={form.whatsapp} onChange={e => setForm(f => ({ ...f, whatsapp: e.target.value }))}
                placeholder="+country-code 800..." className="bg-secondary" />
            </div>
          </div>

          {/* Section label (Official Sponsor+) */}
          {(form.tier === "official_sponsor" || form.tier === "title") && (
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                Section Label Override
              </label>
              <Input value={form.section_label} onChange={e => setForm(f => ({ ...f, section_label: e.target.value }))}
                placeholder="e.g. MTN — will show as 'MTN Top Scorers'" className="bg-secondary" />
              <p className="text-xs text-muted-foreground mt-1">Leave blank to use company name</p>
            </div>
          )}

          {/* Payment */}
          <div className="p-3 rounded-xl bg-secondary/50 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Payment</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Package Price (₦)</label>
                <Input type="number" value={form.package_price}
                  onChange={e => setForm(f => ({ ...f, package_price: e.target.value }))}
                  placeholder="0" className="bg-secondary" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Amount Paid (₦)</label>
                <Input type="number" value={form.amount_paid}
                  onChange={e => setForm(f => ({ ...f, amount_paid: e.target.value }))}
                  placeholder="0" className="bg-secondary" />
              </div>
            </div>
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Payment Status</label>
              <Select value={form.payment_status} onValueChange={v => setForm(f => ({ ...f, payment_status: v }))}>
                <SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unpaid">Unpaid</SelectItem>
                  <SelectItem value="paid_direct">Paid Direct (cash/transfer) — no verified badge</SelectItem>
                  <SelectItem value="paid_platform">Paid via Platform ✓ Verified</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Active toggle */}
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Active / Visible</span>
            <button
              onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}
              className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors"
              style={{ background: form.is_active ? "#BFFE00" : "rgba(255,255,255,0.15)" }}>
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${form.is_active ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </div>

          <div className="flex gap-3 pt-2">
            <Button variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button onClick={handleSave} disabled={saving || !!conflictingSponsor} className="flex-1 bg-primary text-primary-foreground font-bold">
              {saving ? "Saving..." : editing ? "Update" : "Add Sponsor"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
