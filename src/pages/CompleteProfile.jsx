import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, Circle, Gift, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { POSITIONS } from "@/lib/constants";
import { myChecklist, myPrivateDetails, saveMyDetails, updateMyIdentity } from "@/lib/certificates";

const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
const STATES = ["Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno","Cross River","Delta","Ebonyi","Edo","Ekiti","Enugu","FCT","Gombe","Imo","Jigawa","Kaduna","Kano","Katsina","Kebbi","Kogi","Kwara","Lagos","Nasarawa","Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers","Sokoto","Taraba","Yobe","Zamfara"];
const LEVELS = ["100L","200L","300L","400L","500L","600L","Postgraduate","Staff","Not a student"];

/** One page to finish a player profile. Completing it releases any certificates waiting for this player. */
export default function CompleteProfile() {
  const qc = useQueryClient();
  const { data: profiles = [], isLoading, refetch } = useQuery({ queryKey: ["my-cert-checklist"], queryFn: myChecklist });
  const p = profiles[0];
  const { data: priv } = useQuery({ queryKey: ["my-private-details", p?.profile_id], enabled: !!p?.profile_id, queryFn: () => myPrivateDetails(p.profile_id) });
  const { data: full } = useQuery({ queryKey: ["my-player-profile-row", p?.profile_id], enabled: !!p?.profile_id, queryFn: () => skor.entities.PlayerProfile.get(p.profile_id) });
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const heldBefore = (p?.certificates || []).filter((c) => c.status === "awaiting_profile").length;

  useEffect(() => {
    if (!p || !full || f) return;
    setF({
      full_name: full.full_name || "", primary_position: full.primary_position || "", nationality: full.nationality || "Nigeria", preferred_foot: full.preferred_foot || "",
      height: full.height || "", weight: full.weight || "", jersey_number: full.jersey_number ?? "",
      date_of_birth: p.date_of_birth || "", gender: p.gender || "",
      institution: p.institution || "", department: p.department || "", study_level: p.study_level || "", state_of_origin: p.state_of_origin || "",
      phone: priv?.phone_e164 || "", matric_number: priv?.matric_number || "", emergency_contact_name: priv?.emergency_contact_name || "", emergency_contact_phone: priv?.emergency_contact_phone || "", emergency_contact_relation: priv?.emergency_contact_relation || "",
    });
  }, [p, full, priv, f]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const uploadPhoto = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    setUploading(true);
    try {
      const res = await skor.integrations.Core.UploadFile({ file });
      const url = res?.file_url || res?.data?.file_url; if (!url) throw new Error("Upload failed");
      await skor.entities.PlayerProfile.update(p.profile_id, { photo_url: url });
      toast.success("Photo saved"); await refetch(); qc.invalidateQueries({ queryKey: ["my-player-profile-row"] });
    } catch (err) { toast.error(err.message); } finally { setUploading(false); }
  };

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await skor.entities.PlayerProfile.update(p.profile_id, {
        full_name: f.full_name.trim(), primary_position: f.primary_position || null, nationality: f.nationality || null, preferred_foot: f.preferred_foot || null,
        height: f.height ? Number(f.height) : null, weight: f.weight ? Number(f.weight) : null, jersey_number: f.jersey_number === "" ? null : Number(f.jersey_number),
      });
      if (f.date_of_birth || f.gender) await updateMyIdentity(p.profile_id, f.date_of_birth || null, f.gender || null);
      await saveMyDetails(p.profile_id, { phone: f.phone, institution: f.institution, department: f.department, study_level: f.study_level, state_of_origin: f.state_of_origin,
        matric_number: f.matric_number, emergency_contact_name: f.emergency_contact_name, emergency_contact_phone: f.emergency_contact_phone, emergency_contact_relation: f.emergency_contact_relation });
      const { data } = await refetch();
      const heldNow = (data?.[0]?.certificates || []).filter((c) => c.status === "awaiting_profile").length;
      qc.invalidateQueries({ queryKey: ["my-staff-certs"] });
      toast.success(heldBefore > heldNow ? "Done! Your certificate is unlocked 🎁" : "Profile saved");
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  if (isLoading) return <main className="grid min-h-[60vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></main>;
  if (!p) return (
    <main className="mx-auto max-w-md px-4 py-12 text-center">
      <h1 className="font-heading text-3xl">Claim your player profile first</h1>
      <p className="mt-2 text-sm text-muted-foreground">Your matches are already on SKOR. Find your name and claim it, then come back here.</p>
      <Link to="/claim" className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-primary px-5 font-bold text-primary-foreground">Find and claim my profile</Link>
    </main>
  );
  const r = p.readiness || {}; const miss = new Set(r.missing_keys || []);
  const released = (p.certificates || []).filter((c) => c.status === "issued" && !c.opened);
  const Req = ({ k, children }) => <span className="inline-flex items-center gap-1">{children}{miss.has(k) && <span className="text-[10px] font-black uppercase text-amber-400">needed</span>}</span>;
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6 pb-28">
      <header><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Player profile</p><h1 className="font-heading text-3xl">Complete your profile</h1>
        <p className="text-sm text-muted-foreground">Scouts, organisers and your certificates use these details. Private details are never shown publicly.</p></header>
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between text-sm"><b>{r.ready ? "All required details done" : `${(r.missing || []).length} required detail${(r.missing || []).length === 1 ? "" : "s"} left`}</b><span className="text-muted-foreground">{r.percent || 0}% complete</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary transition-all" style={{ width: `${r.percent || 0}%` }} /></div>
        <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">{(r.missing || []).map((m) => <li key={m.key} className="flex items-center gap-2 text-amber-300"><Circle className="h-3.5 w-3.5" />{m.label}</li>)}</ul>
      </div>
      {released.length > 0 && <Link to={`/certificates/${released[0].id}`} className="flex items-center gap-3 rounded-2xl border border-primary bg-primary/10 p-4 font-bold"><Gift className="h-6 w-6 text-primary" />Your certificate is unlocked. Open your gift →</Link>}

      <section className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="h-28 w-[88px] shrink-0 overflow-hidden rounded-lg border-2 border-primary/50 bg-secondary">{p.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" /> : <Camera className="m-auto mt-10 h-6 w-6 text-muted-foreground" />}</div>
        <div className="min-w-0 text-sm"><p className="font-bold"><Req k="photo">Passport photograph</Req></p>
          <p className="text-xs text-muted-foreground">Face the camera, plain background, no cap or sunglasses. This photo goes on your certificates.</p>
          <label className="mt-2 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 text-xs font-bold">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}{p.photo ? "Change photo" : "Upload photo"}<input type="file" accept="image/*" capture="user" onChange={uploadPhoto} className="hidden" /></label></div>
      </section>

      {f && <form onSubmit={save} className="space-y-4">
        <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
          <h2 className="font-bold sm:col-span-2">About you</h2>
          <label className="text-sm font-bold sm:col-span-2"><Req k="full_name">Full name (first name and surname)</Req><input value={f.full_name} onChange={(e) => set("full_name", e.target.value)} className={input} /></label>
          <label className="text-sm font-bold"><Req k="date_of_birth">Date of birth</Req><input type="date" value={f.date_of_birth || ""} disabled={p.dob_locked} onChange={(e) => set("date_of_birth", e.target.value)} className={input} />{p.dob_locked && <span className="text-xs font-normal text-muted-foreground">Confirmed by ID check</span>}</label>
          <label className="text-sm font-bold"><Req k="gender">Gender</Req><select value={f.gender} onChange={(e) => set("gender", e.target.value)} className={input}><option value="">Choose</option><option value="male">Male</option><option value="female">Female</option></select></label>
          <label className="text-sm font-bold"><Req k="position">Playing position</Req><select value={f.primary_position} onChange={(e) => set("primary_position", e.target.value)} className={input}><option value="">Choose</option>{POSITIONS.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="text-sm font-bold"><Req k="nationality">Nationality</Req><input value={f.nationality} onChange={(e) => set("nationality", e.target.value)} className={input} /></label>
          <label className="text-sm font-bold"><Req k="state_of_origin">State of origin</Req><select value={f.state_of_origin} onChange={(e) => set("state_of_origin", e.target.value)} className={input}><option value="">Choose</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="text-sm font-bold"><Req k="phone">Phone / WhatsApp</Req> <span className="font-normal text-muted-foreground">(private)</span><input inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="080…" className={input} /></label>
        </section>
        <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
          <h2 className="font-bold sm:col-span-2">School</h2>
          <label className="text-sm font-bold sm:col-span-2"><Req k="institution">School / institution</Req><input value={f.institution} onChange={(e) => set("institution", e.target.value)} placeholder="e.g. Tai Solarin Federal University of Education" className={input} /></label>
          <label className="text-sm font-bold"><Req k="department">Department</Req><input value={f.department} onChange={(e) => set("department", e.target.value)} className={input} /></label>
          <label className="text-sm font-bold"><Req k="study_level">Level</Req><select value={f.study_level} onChange={(e) => set("study_level", e.target.value)} className={input}><option value="">Choose</option>{LEVELS.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="text-sm font-bold"><Req k="matric_number">Matric number</Req> <span className="font-normal text-muted-foreground">(private)</span><input value={f.matric_number} onChange={(e) => set("matric_number", e.target.value)} className={input} /></label>
        </section>
        <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
          <h2 className="font-bold sm:col-span-2">Football details <span className="text-xs font-normal text-muted-foreground">(recommended)</span></h2>
          <label className="text-sm font-bold">Preferred foot<select value={f.preferred_foot} onChange={(e) => set("preferred_foot", e.target.value)} className={input}><option value="">Choose</option><option>Right</option><option>Left</option><option>Both</option></select></label>
          <label className="text-sm font-bold">Usual shirt number<input type="number" min="0" max="99" value={f.jersey_number} onChange={(e) => set("jersey_number", e.target.value)} className={input} /></label>
          <label className="text-sm font-bold">Height (cm)<input type="number" min="100" max="230" value={f.height} onChange={(e) => set("height", e.target.value)} className={input} /></label>
          <label className="text-sm font-bold">Weight (kg)<input type="number" min="30" max="150" value={f.weight} onChange={(e) => set("weight", e.target.value)} className={input} /></label>
        </section>
        <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-3">
          <h2 className="font-bold sm:col-span-3"><Req k="emergency_contact">Emergency contact</Req> <span className="text-xs font-normal text-muted-foreground">(private, used only on match days)</span></h2>
          <label className="text-sm font-bold">Name<input value={f.emergency_contact_name} onChange={(e) => set("emergency_contact_name", e.target.value)} className={input} /></label>
          <label className="text-sm font-bold">Phone<input inputMode="tel" value={f.emergency_contact_phone} onChange={(e) => set("emergency_contact_phone", e.target.value)} className={input} /></label>
          <label className="text-sm font-bold">Relationship<input value={f.emergency_contact_relation} onChange={(e) => set("emergency_contact_relation", e.target.value)} placeholder="e.g. Mother" className={input} /></label>
        </section>
        <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-black text-primary-foreground disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Save my profile</button>
      </form>}
    </main>
  );
}
