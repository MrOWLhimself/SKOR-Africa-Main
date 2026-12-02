import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, UserRound, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";

const input = "mt-1 h-12 w-full rounded-xl border border-border bg-background px-3 text-base";
const blank = { full_name: "", gender: "", date_of_birth: "", phone: "", email: "", photo_url: "" };
const EVENTS = [["singles", "Singles", UserRound], ["doubles", "Doubles", Users], ["mixed_doubles", "Mixed doubles", Users]];

function AthleteFields({ title, value, onChange, required = true }) {
  const [uploading, setUploading] = useState(false);
  const set = (k, v) => onChange({ ...value, [k]: v });
  const upload = async (file) => {
    if (!file) return; setUploading(true);
    try { const r = await skor.integrations.Core.UploadFile(file); set("photo_url", r.file_url || r.url); } catch (e) { toast.error(e.message || "Photo upload failed"); } finally { setUploading(false); }
  };
  return (
    <fieldset className="rounded-2xl border border-border p-4">
      <legend className="px-1 text-sm font-black">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-bold text-muted-foreground sm:col-span-2">Full name{required && " *"}<input className={input} value={value.full_name} onChange={(e) => set("full_name", e.target.value)} autoComplete="name" /></label>
        <label className="text-xs font-bold text-muted-foreground">Gender<select className={input} value={value.gender} onChange={(e) => set("gender", e.target.value)}><option value="">Choose</option><option value="male">Male</option><option value="female">Female</option></select></label>
        <label className="text-xs font-bold text-muted-foreground">Date of birth<input type="date" className={input} value={value.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} /></label>
        <label className="text-xs font-bold text-muted-foreground">Phone (WhatsApp){required && " *"}<input type="tel" inputMode="tel" className={input} value={value.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" /></label>
        <label className="text-xs font-bold text-muted-foreground">Email<input type="email" className={input} value={value.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></label>
        <label className="text-xs font-bold text-muted-foreground sm:col-span-2">Photo (for the athlete profile)
          <span className="mt-1 flex items-center gap-3">{value.photo_url ? <img src={value.photo_url} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <span className="grid h-14 w-14 place-items-center rounded-xl bg-secondary"><UserRound className="h-6 w-6 text-muted-foreground" /></span>}
            <input type="file" accept="image/*" onChange={(e) => upload(e.target.files?.[0])} className="text-sm" />{uploading && <Loader2 className="h-4 w-4 animate-spin" />}</span>
        </label>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">Phone, email, gender and date of birth are only visible to the organiser.</p>
    </fieldset>
  );
}

/** Individual athlete entry: /register/athlete?tournament=ID */
export default function AthleteEntry() {
  const id = new URLSearchParams(window.location.search).get("tournament");
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: ctx, isLoading, error } = useQuery({ queryKey: ["athlete-entry", id, user?.id], enabled: !!id, queryFn: async () => { const { data, error: e } = await supabase.rpc("skor_athlete_entry_context", { p_tournament_id: id }); if (e) throw e; return data; } });
  const [ev, setEv] = useState("singles");
  const [a, setA] = useState(blank);
  const [b, setB] = useState(blank);
  const [club, setClub] = useState("");
  const [category, setCategory] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  if (!id) return <main className="p-8">No competition selected.</main>;
  if (isLoading) return <main className="grid min-h-[60vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin" /></main>;
  if (error || !ctx) return <main className="p-8">Competition not found.</main>;
  const submit = async () => {
    if (!agree) { toast.error("Confirm the details are correct"); return; }
    setBusy(true);
    try {
      const { data, error: e } = await supabase.rpc("skor_register_athlete", { p_tournament_id: id, p: { event_type: ev, category, club_or_school: club, athlete: a, partner: ev === "singles" ? null : b } });
      if (e) throw e;
      setDone(data); qc.invalidateQueries({ queryKey: ["athlete-entry", id] });
    } catch (e) { toast.error(e.message || "Entry failed"); } finally { setBusy(false); }
  };
  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <div>
        <p className="text-[10px] font-black uppercase tracking-[.2em] text-primary">{ctx.sport} · athlete entry</p>
        <h1 className="mt-1 font-heading text-3xl">{ctx.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{ctx.start_date ? `Starts ${ctx.start_date} · ` : ""}{ctx.entries} entr{ctx.entries === 1 ? "y" : "ies"}{ctx.max_entries ? ` of ${ctx.max_entries}` : ""}</p>
      </div>
      {(ctx.my_entries || []).length > 0 && <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm"><p className="font-bold">Your entries</p>{ctx.my_entries.map((x) => <p key={x.team_id} className="mt-1">{x.name} · {x.event_type.replace("_", " ")} · <b className="capitalize">{x.status}</b></p>)}</div>}
      {done ? (
        <div className="rounded-3xl border border-primary/40 bg-primary/10 p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
          <h2 className="mt-3 text-xl font-black">Entry received</h2>
          <p className="mt-1 text-sm text-muted-foreground">{done.name} is waiting for the organiser's approval. You will see the draw and your matches on the competition page.</p>
          <Link to={ctx.competition_id ? `/competition/${ctx.competition_id}` : "/"} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground">Go to the competition</Link>
        </div>
      ) : !ctx.athlete_mode ? (
        <p className="rounded-2xl border border-border p-4 text-sm">This competition takes team entries. <Link className="underline" to={`/join?tournament=${encodeURIComponent(id)}`}>Register a team</Link>.</p>
      ) : !ctx.registration_open ? (
        <p className="rounded-2xl border border-border p-4 text-sm">Entries are closed for this competition.</p>
      ) : !user ? (
        <div className="rounded-2xl border border-border p-5 text-sm"><p>Sign in or create a free account to enter.</p><Link to={`/login?next=${encodeURIComponent(`/register/athlete?tournament=${id}`)}`} className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-bold text-primary-foreground">Sign in to enter</Link></div>
      ) : (
        <>
          {ctx.doubles && <div className="grid grid-cols-3 gap-2">{EVENTS.map(([k, l, Icon]) => <button key={k} type="button" onClick={() => setEv(k)} className={`flex min-h-14 flex-col items-center justify-center rounded-2xl border text-sm font-bold ${ev === k ? "border-primary bg-primary/10 text-primary" : "border-border"}`}><Icon className="h-4 w-4" />{l}</button>)}</div>}
          <AthleteFields title={ev === "singles" ? "Athlete" : "Athlete 1 (you)"} value={a} onChange={setA} />
          {ev !== "singles" && <AthleteFields title="Athlete 2 (partner)" value={b} onChange={setB} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold text-muted-foreground">Club, school or state you represent<input className={input} value={club} onChange={(e) => setClub(e.target.value)} /></label>
            <label className="text-xs font-bold text-muted-foreground">Category (e.g. Under 18, Open)<input className={input} value={category} onChange={(e) => setCategory(e.target.value)} /></label>
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" />The details are correct{ev !== "singles" ? " and my partner agreed to this entry" : ""}.</label>
          <button type="button" disabled={busy} onClick={submit} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-black text-primary-foreground disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Submit entry</button>
        </>
      )}
    </main>
  );
}
