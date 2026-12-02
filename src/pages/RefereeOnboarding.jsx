import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { BADGES, refDashboard, saveRefProfile } from "@/lib/refereeService";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm";

/** /referee/onboarding: create or edit the referee profile. Saving links assignments made with this account or email. */
export default function RefereeOnboarding() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  usePageMeta({ title: "Referee profile | SKOR Africa", description: "Your officiating profile.", robots: "noindex, nofollow" });
  const { data, isLoading } = useQuery({ queryKey: ["ref-dashboard"], queryFn: refDashboard, enabled: !!user?.id });
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (isLoading || f) return;
    const p = data?.profile || {};
    setF({ full_name: p.full_name || user?.full_name || "", phone: p.phone || "", whatsapp: p.whatsapp || "", photo_url: p.photo_url || "", nationality: p.nationality || "Nigeria",
      badge_level: p.badge_level || "Grassroots", years_experience: p.years_experience ?? "", sports: p.sports || "Football", location_city: p.location_city || "", location_state: p.location_state || "",
      association: p.association || "", license_no: p.license_no || "", availability: p.availability || "Weekends", bio: p.bio || "", is_public: p.is_public ?? true });
  }, [data, isLoading, f, user]);
  if (!user) return <div className="mx-auto max-w-xl p-10 text-center"><p>Sign in to create your referee profile.</p><Link to="/login?redirect=%2Freferee%2Fonboarding" className="mt-3 inline-block font-bold text-primary">Sign in</Link></div>;
  if (!f) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const upload = async (file) => {
    if (!file) return; if (file.size > 3 * 1024 * 1024) return toast.error("Use a photo under 3 MB.");
    setBusy("photo");
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${user.id}/referee/photo-${Date.now()}.${ext}`;
      const up = await supabase.storage.from("skor-media").upload(path, file, { contentType: file.type || "image/jpeg" });
      if (up.error) throw up.error;
      set("photo_url", supabase.storage.from("skor-media").getPublicUrl(path).data.publicUrl);
    } catch (e) { toast.error(e.message || "Upload failed"); } finally { setBusy(""); }
  };
  const save = async (e) => {
    e.preventDefault(); setBusy("save");
    try {
      const r = await saveRefProfile(f);
      toast.success(r.claimed_assignments ? `Profile saved. ${r.claimed_assignments} match assignment${r.claimed_assignments === 1 ? "" : "s"} linked to you.` : "Referee profile saved");
      qc.invalidateQueries({ queryKey: ["ref-dashboard"] }); qc.invalidateQueries({ queryKey: ["ref-status"] });
      navigate("/referee-dashboard");
    } catch (err) { toast.error(err.message); } finally { setBusy(""); }
  };
  const editing = !!data?.profile;
  return (
    <form onSubmit={save} className="mx-auto max-w-3xl space-y-5 px-4 py-8">
      <div>
        <p className="text-xs font-black uppercase tracking-[.25em] text-primary">Referee</p>
        <h1 className="font-heading text-4xl">{editing ? "Edit your referee profile" : "Create your referee profile"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Organisers find you by name, email or phone, add you to their competitions and assign you to matches. Your matches, reports, ratings and SKOR rating build up here.</p>
      </div>
      <section className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-[140px_1fr]">
        <label className="relative grid h-36 w-36 cursor-pointer place-items-center overflow-hidden rounded-2xl border border-dashed border-border bg-background">
          {f.photo_url ? <img src={f.photo_url} alt="" className="h-full w-full object-cover" /> : <span className="text-center text-xs text-muted-foreground"><Camera className="mx-auto mb-1 h-6 w-6" />Add photo</span>}
          {busy === "photo" && <span className="absolute inset-0 grid place-items-center bg-black/50"><Loader2 className="h-6 w-6 animate-spin" /></span>}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold sm:col-span-2">Full name<input required className={field} value={f.full_name} onChange={(e) => set("full_name", e.target.value)} /></label>
          <label className="text-xs font-bold">Phone<input className={field} value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="080…" /></label>
          <label className="text-xs font-bold">WhatsApp<input className={field} value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="080…" /></label>
        </div>
      </section>
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2">
        <h2 className="font-heading text-2xl sm:col-span-2">Qualification</h2>
        <label className="text-xs font-bold">Badge / grade<select className={field} value={f.badge_level} onChange={(e) => set("badge_level", e.target.value)}>{BADGES.map((b) => <option key={b}>{b}</option>)}</select></label>
        <label className="text-xs font-bold">Years of experience<input type="number" min={0} max={60} className={field} value={f.years_experience} onChange={(e) => set("years_experience", e.target.value)} /></label>
        <label className="text-xs font-bold">Referees' association<input className={field} value={f.association} onChange={(e) => set("association", e.target.value)} placeholder="e.g. NRA Lagos" /></label>
        <label className="text-xs font-bold">Licence number<input className={field} value={f.license_no} onChange={(e) => set("license_no", e.target.value)} /></label>
        <label className="text-xs font-bold">Sports<input className={field} value={f.sports} onChange={(e) => set("sports", e.target.value)} placeholder="Football, Futsal" /></label>
        <label className="text-xs font-bold">Availability<input className={field} value={f.availability} onChange={(e) => set("availability", e.target.value)} placeholder="Weekends, evenings" /></label>
      </section>
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3">
        <h2 className="font-heading text-2xl sm:col-span-3">Location and about</h2>
        <label className="text-xs font-bold">City<input className={field} value={f.location_city} onChange={(e) => set("location_city", e.target.value)} /></label>
        <label className="text-xs font-bold">State<input className={field} value={f.location_state} onChange={(e) => set("location_state", e.target.value)} /></label>
        <label className="text-xs font-bold">Nationality<input className={field} value={f.nationality} onChange={(e) => set("nationality", e.target.value)} /></label>
        <label className="text-xs font-bold sm:col-span-3">About you<textarea rows={3} className={field} value={f.bio} onChange={(e) => set("bio", e.target.value)} placeholder="Competitions you have handled, finals, courses…" /></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={!!f.is_public} onChange={(e) => set("is_public", e.target.checked)} />Show my profile and officiating record in the public referee rankings</label>
      </section>
      <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />Your phone, WhatsApp and email are only shown to organisers of competitions you officiate. SKOR verifies referees on request.</p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy === "save"} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 font-black text-black disabled:opacity-50">{busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}{editing ? "Save profile" : "Create my profile"}</button>
        {editing && <Link to="/referee-dashboard" className="inline-flex min-h-12 items-center rounded-xl border border-border px-5 font-bold">Back to dashboard</Link>}
      </div>
    </form>
  );
}
