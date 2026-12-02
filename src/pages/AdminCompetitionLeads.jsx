import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Download, Loader2, Mail, Phone, Target } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { loadLeads, updateLead } from "@/lib/refereeService";

const STATUSES = [["new", "New"], ["contacted", "Contacted"], ["demo", "Wants a demo"], ["joined", "Joined SKOR"], ["not_interested", "Not interested"], ["opted_out", "Opted out"]];
const TONE = { new: "bg-sky-400/15 text-sky-300", contacted: "bg-white/10", demo: "bg-primary text-black", joined: "bg-primary/20 text-primary", not_interested: "bg-white/5 text-muted-foreground", opted_out: "bg-red-500/15 text-red-300" };

/** /admin/competition-leads: competitions outside SKOR, reported by referees whose organisers agreed to be contacted. */
export default function AdminCompetitionLeads() {
  const qc = useQueryClient();
  const [status, setStatus] = useState(""), [notes, setNotes] = useState({});
  usePageMeta({ title: "Competition leads | SKOR admin", description: "Competition leads.", robots: "noindex, nofollow" });
  const { data = [], isLoading } = useQuery({ queryKey: ["leads", status], queryFn: () => loadLeads(status || null) });
  const save = async (l, st, n) => { try { await updateLead(l.id, st, n ?? null); toast.success("Lead updated"); qc.invalidateQueries({ queryKey: ["leads"] }); } catch (e) { toast.error(e.message); } };
  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Competition", "Level", "City", "State", "Organiser", "Email", "Phone", "Referees", "Matches", "Status", "Confirmed by organiser", "Notes"], ...data.filter((l) => !l.opted_out).map((l) => [l.competition_name, l.competition_level, l.location_city, l.location_state, l.organiser_name, l.organiser_email, l.organiser_phone, l.referee_count, l.match_count, l.status, l.confirmed_by_organiser ? "yes" : "no", l.notes])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" })); a.download = "skor-competition-leads.csv"; a.click();
  };
  const count = (k) => data.filter((l) => l.status === k).length;
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">SKOR admin · growth</p><h1 className="flex items-center gap-2 font-heading text-4xl"><Target className="h-8 w-8 text-primary" />Competition leads</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">Competitions not on SKOR, reported by referees adding outside matches. Contact details appear only when the referee confirmed the organiser agreed to be contacted. Never contact an opted-out organiser.</p></div>
        <div className="flex gap-2"><Link to="/admin/associations" className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-sm font-bold"><Building2 className="h-4 w-4" />Associations</Link><button type="button" onClick={exportCsv} className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-sm font-bold"><Download className="h-4 w-4" />CSV</button></div>
      </header>
      <div className="flex flex-wrap gap-2">{[["", "All"], ...STATUSES].map(([k, l]) => <button type="button" key={k} onClick={() => setStatus(k)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${status === k ? "bg-primary text-black" : "border border-border"}`}>{l}{!status && k ? ` (${count(k)})` : ""}</button>)}</div>
      {isLoading ? <Loader2 className="mx-auto h-7 w-7 animate-spin text-primary" /> : data.length ? (
        <div className="grid gap-3 md:grid-cols-2">{data.map((l) => (
          <article key={l.id} className="rounded-2xl border border-border bg-card p-4 text-sm">
            <div className="flex flex-wrap items-start gap-2"><div className="min-w-0 flex-1"><p className="font-black">{l.competition_name}</p><p className="text-xs text-muted-foreground">{[l.competition_level, l.location_city, l.location_state].filter(Boolean).join(" · ")}</p></div>
              <span className={`rounded-full px-2 py-1 text-[10px] font-black uppercase ${TONE[l.status]}`}>{STATUSES.find(([k]) => k === l.status)?.[1]}</span></div>
            <p className="mt-2 text-xs">{l.referee_count} referee{l.referee_count === 1 ? "" : "s"} · {l.match_count} match{l.match_count === 1 ? "" : "es"}{l.confirmed_by_organiser ? " · organiser confirmed a match" : ""}{l.intro_sent_at ? ` · intro emailed ${new Date(l.intro_sent_at).toLocaleDateString("en-GB")}` : ""}</p>
            {(l.referees || []).length > 0 && <p className="text-xs text-muted-foreground">Reported by {l.referees.slice(0, 4).join(", ")}{l.referees.length > 4 ? "…" : ""}</p>}
            {!l.opted_out && <div className="mt-2 flex flex-wrap gap-2 text-xs">{l.organiser_name && <span className="font-bold">{l.organiser_name}</span>}{l.organiser_email && <a href={`mailto:${l.organiser_email}`} className="inline-flex items-center gap-1 text-primary"><Mail className="h-3 w-3" />{l.organiser_email}</a>}{l.organiser_phone && <a href={`tel:${l.organiser_phone}`} className="inline-flex items-center gap-1 text-primary"><Phone className="h-3 w-3" />{l.organiser_phone}</a>}</div>}
            {l.joined_tournament_id && <Link to={`/tournament/${l.joined_tournament_id}`} className="mt-1 inline-block text-xs font-bold text-primary">Their SKOR competition</Link>}
            {l.notes && <p className="mt-2 whitespace-pre-line rounded-xl bg-white/[.03] p-2 text-xs text-muted-foreground">{l.notes}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <select value={l.status} onChange={(e) => save(l, e.target.value)} disabled={l.opted_out} className="min-h-9 rounded-xl border border-border bg-background px-2 text-xs">{STATUSES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              <input value={notes[l.id] ?? ""} onChange={(e) => setNotes({ ...notes, [l.id]: e.target.value })} placeholder="Add a note" className="min-h-9 min-w-[140px] flex-1 rounded-xl border border-border bg-background px-2 text-xs" />
              <button type="button" disabled={!(notes[l.id] || "").trim()} onClick={() => { save(l, l.status, [l.notes, `${new Date().toLocaleDateString("en-GB")}: ${notes[l.id].trim()}`].filter(Boolean).join("\n")); setNotes({ ...notes, [l.id]: "" }); }} className="min-h-9 rounded-xl border border-border px-3 text-xs font-bold">Save note</button>
            </div>
          </article>))}</div>) : <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No leads yet. They appear when referees add outside matches with organiser contact details.</p>}
    </div>
  );
}
