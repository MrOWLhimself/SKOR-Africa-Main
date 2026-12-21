import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, ExternalLink, FileText, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { documentLabel, documentLink, reviewVerification, verificationQueue } from "@/lib/playerVerification";

const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

/** Admin queue for the player Verified badge: open the ID, compare name and date of birth, approve or reject. */
export default function AdminPlayerVerification() {
  const [tab, setTab] = useState("pending");
  const { data: rows = [], isLoading, error } = useQuery({ queryKey: ["player-verification-queue", tab], queryFn: () => verificationQueue(tab) });
  return (
    <main className="mx-auto max-w-4xl px-4 py-6 pb-28">
      <p className="text-xs font-black uppercase tracking-[.2em] text-primary">Admin</p>
      <h1 className="font-heading text-3xl">Player verification</h1>
      <p className="mt-1 text-sm text-muted-foreground">Check the name and date of birth against the document. Approving gives the player the Verified badge and records their age. The document is deleted once you decide.</p>
      <div className="mt-4 flex gap-2">{[["pending", "Waiting"], ["approved", "Approved"], ["rejected", "Rejected"]].map(([k, l]) => (
        <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-10 rounded-xl px-4 text-sm font-bold ${tab === k ? "bg-primary text-primary-foreground" : "border border-border"}`}>{l}</button>))}</div>
      {isLoading ? <Loader2 className="mt-6 h-6 w-6 animate-spin text-primary" />
        : error ? <p className="mt-6 text-sm text-red-400">{error.message}</p>
        : rows.length === 0 ? <p className="mt-6 rounded-2xl border border-border p-6 text-sm text-muted-foreground">Nothing here.</p>
        : <div className="mt-4 space-y-3">{rows.map((r) => <Request key={r.id} r={r} />)}</div>}
    </main>
  );
}

function Request({ r }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const nameDiffers = r.profile_name && r.legal_name && r.profile_name.trim().toLowerCase() !== r.legal_name.trim().toLowerCase();
  const dobDiffers = r.dob_on_record && r.dob_on_record !== r.date_of_birth;
  const open = async () => { try { window.open(await documentLink(r.document_path), "_blank", "noopener"); } catch (e) { toast.error(e.message); } };
  const decide = async (approve) => {
    if (!approve && !reason.trim()) { toast.error("Tell the player why"); return; }
    setBusy(true);
    try { await reviewVerification(r.id, approve, reason); toast.success(approve ? "Verified" : "Rejected"); qc.invalidateQueries({ queryKey: ["player-verification-queue"] }); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-secondary">{r.photo && <img src={r.photo} alt="" className="h-full w-full object-cover" />}</div>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{r.priority && <span className="mr-2 rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-violet-300">Priority · Athlete Pro</span>}{r.profile_name} <Link to={`/player/cv/${encodeURIComponent(r.slug)}`} className="ml-1 inline-flex items-center gap-1 text-xs font-bold text-primary">CV <ExternalLink className="h-3 w-3" /></Link></p>
          <p className="text-xs text-muted-foreground">{r.matches} matches · {r.teams || "no team"}</p>
          <p className="text-xs text-muted-foreground">Requested {fmt(r.requested_at)}{r.reviewed_at ? ` · decided ${fmt(r.reviewed_at)}` : ""}</p>
        </div>
      </div>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-muted-foreground">Name on document</dt><dd className="font-bold">{r.legal_name}{nameDiffers && <span className="ml-1 text-xs text-amber-400">(profile: {r.profile_name})</span>}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Date of birth</dt><dd className="font-bold">{fmt(r.date_of_birth)} · age {r.age}{dobDiffers && <span className="ml-1 text-xs text-amber-400">(on record: {fmt(r.dob_on_record)})</span>}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Document</dt><dd className="font-bold">{documentLabel(r.document_type)}</dd></div>
      </dl>
      {r.status === "rejected" && r.reason && <p className="mt-2 text-sm text-red-400">Reason: {r.reason}</p>}
      {r.status === "pending" && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            {r.document_path && <button type="button" onClick={open} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-4 text-sm font-bold"><FileText className="h-4 w-4" />Open document</button>}
            <button type="button" disabled={busy} onClick={() => decide(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:opacity-60"><BadgeCheck className="h-4 w-4" />Approve</button>
            <button type="button" disabled={busy} onClick={() => setRejecting((v) => !v)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-500/40 px-4 text-sm font-bold text-red-400"><X className="h-4 w-4" />Reject</button>
          </div>
          {rejecting && <div className="flex flex-wrap gap-2"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason the player will see, e.g. photo unreadable" className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm" />
            <button type="button" disabled={busy} onClick={() => decide(false)} className="min-h-11 rounded-xl bg-red-600 px-4 text-sm font-bold text-white disabled:opacity-60">Confirm reject</button></div>}
        </div>
      )}
    </section>
  );
}
