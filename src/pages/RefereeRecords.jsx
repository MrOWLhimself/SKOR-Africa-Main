import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, FileUp, Loader2, Mail, Paperclip, Pencil, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import {
  DOC_KINDS, EXTERNAL_ROLES, LEVELS, TRUST, addExternalDocument, deleteExternal, fmtDate, listExternal, openEvidence, requestConfirmation, roleLabel, saveExternal, uploadEvidence,
} from "@/lib/refereeService";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const blank = { role: "referee", match_date: "", home_team: "", away_team: "", home_score: "", away_score: "", venue: "", competition_name: "", competition_level: "", round: "",
  location_city: "", location_state: "", organiser_name: "", organiser_email: "", organiser_phone: "", contact_consent: false, notes: "" };

export function TrustBadge({ status }) {
  const t = TRUST[status] || TRUST.self_reported;
  return <span title={t.help} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${t.tone}`}>{status === "confirmed" && <ShieldCheck className="h-3 w-3" />}{t.label}</span>;
}

function RecordForm({ initial, onDone, onCancel }) {
  const [f, setF] = useState({ ...blank, ...(initial || {}) });
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null), [kind, setKind] = useState("appointment");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (e) => {
    e.preventDefault();
    if (f.organiser_email && !f.contact_consent) { toast.error("Tick the box to confirm the organiser agreed to be contacted, or remove the email"); return; }
    setBusy(true);
    try {
      const id = await saveExternal({ ...f, id: initial?.id || null });
      if (file) { const path = await uploadEvidence(file, "matches"); await addExternalDocument(id, path, file.name, kind); }
      toast.success(initial?.id ? "Record updated" : "Match added to your record");
      onDone();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const In = ({ k, label, type = "text", req, ph, cls = "" }) => <label className={`text-xs font-bold ${cls}`}>{label}{req && <span className="text-primary"> *</span>}<input type={type} required={req} value={f[k] ?? ""} placeholder={ph} max={type === "date" ? new Date().toISOString().slice(0, 10) : undefined} onChange={(e) => set(k, e.target.value)} className={field} /></label>;
  return (
    <form onSubmit={save} className="space-y-5 rounded-3xl border border-primary/30 bg-card p-5">
      <div className="flex items-center justify-between"><h2 className="font-heading text-2xl">{initial?.id ? "Edit match" : "Add a match you officiated"}</h2><button type="button" onClick={onCancel} aria-label="Close" className="rounded-lg p-2 hover:bg-white/5"><X className="h-5 w-5" /></button></div>
      <fieldset className="grid gap-3 sm:grid-cols-4">
        <legend className="mb-2 text-xs font-black uppercase tracking-[.16em] text-primary">The match</legend>
        <label className="text-xs font-bold">Your role<select value={f.role} onChange={(e) => set("role", e.target.value)} className={field}>{EXTERNAL_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {In({ k: "match_date", label: "Date", type: "date", req: true })}
        {In({ k: "round", label: "Round / stage", ph: "Group A, Final…" })}
        {In({ k: "venue", label: "Venue" })}
        {In({ k: "home_team", label: "Home team", req: true, cls: "sm:col-span-2" })}
        {In({ k: "away_team", label: "Away team", req: true, cls: "sm:col-span-2" })}
        {In({ k: "home_score", label: "Home score", type: "number" })}
        {In({ k: "away_score", label: "Away score", type: "number" })}
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-4">
        <legend className="mb-2 text-xs font-black uppercase tracking-[.16em] text-primary">The competition</legend>
        {In({ k: "competition_name", label: "Competition name", req: true, cls: "sm:col-span-2", ph: "e.g. Oyo State Amateur League 2026" })}
        <label className="text-xs font-bold">Level<select value={f.competition_level || ""} onChange={(e) => set("competition_level", e.target.value)} className={field}><option value="">Choose</option>{LEVELS.map((x) => <option key={x}>{x}</option>)}</select></label>
        {In({ k: "location_city", label: "City" })}
        {In({ k: "location_state", label: "State" })}
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-2 text-xs font-black uppercase tracking-[.16em] text-primary">Organiser (to confirm your match)</legend>
        {In({ k: "organiser_name", label: "Name" })}
        {In({ k: "organiser_email", label: "Email", type: "email" })}
        {In({ k: "organiser_phone", label: "Phone", type: "tel" })}
        <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-xs sm:col-span-3">
          <input type="checkbox" checked={!!f.contact_consent} onChange={(e) => set("contact_consent", e.target.checked)} className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]" />
          <span>The organiser agreed that SKOR Africa may contact them to confirm this match. They get one email with a confirm button and a short introduction to SKOR, and can opt out. Their details are never shown publicly (NDPA).</span>
        </label>
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-2 text-xs font-black uppercase tracking-[.16em] text-primary">Proof (private)</legend>
        <label className="text-xs font-bold sm:col-span-2">File (PDF or photo, up to 10 MB)<input type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className={`${field} file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1 file:font-bold file:text-black`} /></label>
        <label className="text-xs font-bold">Type<select value={kind} onChange={(e) => setKind(e.target.value)} className={field}>{DOC_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <p className="text-[11px] text-muted-foreground sm:col-span-3">Appointment letter, your match report or the team sheet. Only you, your association's officers and SKOR admins can open it.</p>
        <label className="text-xs font-bold sm:col-span-3">Notes<textarea rows={2} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} className={field} /></label>
      </fieldset>
      <div className="flex gap-2"><button disabled={busy} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 font-black text-black">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save match</button><button type="button" onClick={onCancel} className="min-h-12 rounded-xl border border-border px-5 font-bold">Cancel</button></div>
    </form>
  );
}

function RecordCard({ x, onEdit, refresh }) {
  const [busy, setBusy] = useState(""), [file, setFile] = useState(null), [kind, setKind] = useState("report");
  const run = async (key, fn, ok) => { setBusy(key); try { await fn(); if (ok) toast.success(ok); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); } };
  const canSend = x.status !== "confirmed" && x.organiser_email && x.contact_consent && (x.confirm_send_count || 0) < 3;
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase">
        <span className="rounded-full bg-primary px-2 py-1 text-black">{roleLabel(x.role)}</span><TrustBadge status={x.status} />
        <span className="truncate text-muted-foreground">{x.competition_name}</span>
      </div>
      <p className="mt-2 text-lg font-black">{x.home_team} {x.home_score != null ? <span className="text-primary">{x.home_score}–{x.away_score ?? 0}</span> : <span className="text-muted-foreground">vs</span>} {x.away_team}</p>
      <p className="text-xs text-muted-foreground">{fmtDate(x.match_date)}{x.round ? ` · ${x.round}` : ""}{x.venue ? ` · ${x.venue}` : ""}{x.location_state ? ` · ${x.location_state}` : ""}</p>
      {x.organiser_name || x.organiser_email ? <p className="mt-1 text-xs text-muted-foreground">Organiser: {[x.organiser_name, x.organiser_email].filter(Boolean).join(" · ")}</p> : null}
      {x.confirm_sent_at && x.status !== "confirmed" && <p className="mt-1 text-xs text-sky-300">Confirmation email sent {new Date(x.confirm_sent_at).toLocaleDateString("en-GB")} ({x.confirm_send_count}/3)</p>}
      {x.status === "confirmed" && <p className="mt-1 text-xs text-primary">Confirmed by the {x.confirmed_by_type === "organiser" ? "organiser" : x.confirmed_by_type === "association" ? "association" : "SKOR team"}{x.confirmed_at ? ` on ${new Date(x.confirmed_at).toLocaleDateString("en-GB")}` : ""}</p>}
      {x.status === "rejected" && x.review_note && <p className="mt-2 rounded-xl border border-red-400/30 bg-red-400/5 p-2 text-xs text-red-200">{x.review_note}</p>}
      {(x.documents || []).length > 0 && <div className="mt-2 flex flex-wrap gap-2">{x.documents.map((d) => <button type="button" key={d.id} onClick={() => openEvidence(d.path).catch((e) => toast.error(e.message))} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px]"><Paperclip className="h-3 w-3" />{DOC_KINDS.find(([k]) => k === d.kind)?.[1] || "File"}</button>)}</div>}
      {x.status !== "confirmed" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {canSend && <button type="button" disabled={!!busy} onClick={() => run("send", () => requestConfirmation(x.id), `Email sent to ${x.organiser_email}`)} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-primary px-3 font-black text-black">{busy === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}{x.confirm_sent_at ? "Send reminder" : "Ask organiser to confirm"}</button>}
          <button type="button" onClick={() => onEdit(x)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 font-bold"><Pencil className="h-4 w-4" />Edit</button>
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border border-border px-3 font-bold"><FileUp className="h-4 w-4" />{file ? file.name.slice(0, 18) : "Add proof"}<input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
          {file && <><select value={kind} onChange={(e) => setKind(e.target.value)} className="min-h-10 rounded-xl border border-border bg-background px-2 text-xs">{DOC_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <button type="button" disabled={!!busy} onClick={() => run("up", async () => { const p = await uploadEvidence(file, "matches"); await addExternalDocument(x.id, p, file.name, kind); setFile(null); }, "Proof attached")} className="min-h-10 rounded-xl bg-white/10 px-3 font-bold">{busy === "up" ? "Uploading…" : "Upload"}</button></>}
          <button type="button" disabled={!!busy} onClick={() => window.confirm("Delete this record?") && run("del", () => deleteExternal(x.id), "Record deleted")} className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-xl px-3 text-xs font-bold text-red-300"><Trash2 className="h-4 w-4" />Delete</button>
        </div>
      )}
      {x.status !== "confirmed" && !canSend && !x.organiser_email && <p className="mt-2 text-[11px] text-muted-foreground">Add the organiser's email to send a one-tap confirmation, or attach proof for your association to review.</p>}
    </article>
  );
}

/** /referee/records: matches officiated outside SKOR, with proof and organiser confirmation by email. */
export default function RefereeRecords() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(null);
  usePageMeta({ title: "Matches outside SKOR | SKOR Africa", description: "Add matches you officiated outside SKOR.", robots: "noindex, nofollow" });
  const { data = [], isLoading } = useQuery({ queryKey: ["ref-external"], queryFn: listExternal, enabled: !!user?.id });
  if (!user) return <div className="mx-auto max-w-xl p-10 text-center"><Link to="/login?redirect=%2Freferee%2Frecords" className="font-bold text-primary">Sign in</Link></div>;
  const refresh = () => { qc.invalidateQueries({ queryKey: ["ref-external"] }); qc.invalidateQueries({ queryKey: ["ref-dashboard"] }); };
  const counts = Object.fromEntries(Object.keys(TRUST).map((k) => [k, data.filter((x) => x.status === k).length]));
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <Link to="/referee-dashboard" className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground"><ChevronLeft className="h-4 w-4" />Referee dashboard</Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">My record</p><h1 className="font-heading text-4xl sm:text-5xl">Matches outside SKOR</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Add matches from competitions that don't run on SKOR yet. Confirmed matches count in your match total, finals and SKOR rating, and show on your public profile.</p></div>
        {!editing && <button type="button" onClick={() => setEditing({})} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-5 font-black text-black"><Plus className="h-5 w-5" />Add a match</button>}
      </header>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Object.entries(TRUST).map(([k, t]) => <div key={k} className="rounded-2xl border border-border p-3"><p className="font-heading text-3xl">{counts[k] || 0}</p><p className="text-xs text-muted-foreground">{t.label}</p></div>)}</div>
      <details className="rounded-2xl border border-border bg-card/50 p-4 text-sm"><summary className="cursor-pointer font-bold">How confirmation works</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground"><li><b className="text-foreground">Self-reported</b>: you add the match.</li><li><b className="text-foreground">Evidence</b>: you attach an appointment letter, report or team sheet (private).</li>
          <li><b className="text-foreground">Confirmed</b>: the organiser taps confirm in our email (no account needed), or your association or SKOR reviews your proof.</li></ol>
        <p className="mt-2 text-muted-foreground">Only confirmed matches count in your stats. Organisers get at most 3 emails per match, 3 days apart.</p></details>
      {editing && <RecordForm key={editing.id || "new"} initial={editing.id ? editing : null} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); refresh(); }} />}
      {isLoading ? <Loader2 className="mx-auto h-7 w-7 animate-spin text-primary" /> : data.length ? <div className="grid gap-3 md:grid-cols-2">{data.map((x) => <RecordCard key={x.id} x={x} onEdit={(r) => { setEditing(r); window.scrollTo({ top: 0, behavior: "smooth" }); }} refresh={refresh} />)}</div>
        : !editing && <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No outside matches yet. Add your first one to build a complete, verified record.</p>}
    </div>
  );
}
