import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ClipboardCheck, Loader2, Printer, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { fmtDate, loadCommReport, reviewCommReport, saveCommReport } from "@/lib/refereeService";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm disabled:opacity-70";
const RATINGS = ["Excellent", "Good", "Fair", "Poor", "Not applicable"];
const CHECKS = [
  ["venue", "Venue and pitch"], ["security", "Security and crowd control"], ["medical", "Medical cover"], ["facilities", "Dressing rooms and facilities"],
  ["team_conduct_home", "Home team conduct"], ["team_conduct_away", "Away team conduct"], ["officials_conduct", "Match officials' conduct"], ["organisation", "Match organisation and timing"],
];
const STATUS = { draft: "Draft", submitted: "Submitted to the organiser", returned: "Returned for changes", verified: "Accepted by the organiser" };
const RECS = [["no_action", "No action needed"], ["warning", "Warning to a club or official"], ["disciplinary", "Refer to the disciplinary committee"]];

/** /referee/commissioner/:matchId: the match commissioner's report on organisation, security and conduct. */
export default function CommissionerReport() {
  const { matchId } = useParams();
  const qc = useQueryClient();
  usePageMeta({ title: "Commissioner report | SKOR Africa", description: "Match commissioner report.", robots: "noindex, nofollow" });
  const { data, isLoading, error } = useQuery({ queryKey: ["comm-report", matchId], queryFn: () => loadCommReport(matchId) });
  const [f, setF] = useState(null), [busy, setBusy] = useState(""), [note, setNote] = useState("");
  useEffect(() => {
    if (!data || f) return;
    const p = data.report?.payload || {};
    setF({ arrival_time: p.arrival_time || "", kickoff_actual: p.kickoff_actual || "", attendance: p.attendance || "", ratings: Object.fromEntries(CHECKS.map(([k]) => [k, p.ratings?.[k] || "Good"])),
      incidents: p.incidents || "", security_notes: p.security_notes || "", officials_notes: p.officials_notes || "", summary: p.summary || "", recommendation: data.report?.recommendation || "no_action" });
  }, [data, f]);
  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error || !data) return <div className="mx-auto max-w-xl p-10 text-center"><p className="font-bold">{error?.message || "Report not available"}</p><Link to="/referee-dashboard" className="mt-3 inline-block font-bold text-primary">Referee dashboard</Link></div>;
  if (!f) return null;
  const m = data.match, r = data.report, edit = data.can_edit;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const refresh = () => { qc.invalidateQueries({ queryKey: ["comm-report", matchId] }); qc.invalidateQueries({ queryKey: ["ref-dashboard"] }); };
  const save = async (submit) => {
    if (submit && !window.confirm("Submit the report to the organiser? You can't edit it unless they return it.")) return;
    setBusy(submit ? "s" : "d");
    const { recommendation, ...payload } = f;
    try { await saveCommReport(matchId, { payload, recommendation }, submit); toast.success(submit ? "Report submitted" : "Draft saved"); setF(null); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const review = async (accept) => {
    setBusy(accept ? "a" : "r");
    try { await reviewCommReport(r.id, accept, note); toast.success(accept ? "Report accepted" : "Report returned"); setNote(""); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const area = (k, label, rows = 3) => <label key={k} className="block text-xs font-bold">{label}<textarea rows={rows} disabled={!edit} value={f[k]} onChange={(e) => set(k, e.target.value)} className={field} /></label>;
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <div className="flex items-center justify-between print:hidden"><Link to={data.can_manage && !edit ? "/dashboard" : "/referee-dashboard"} className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground"><ChevronLeft className="h-4 w-4" />Back</Link>
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-bold"><Printer className="h-4 w-4" />Print / save as PDF</button></div>
      <header className="rounded-3xl border border-border bg-card p-5">
        <p className="flex items-center gap-1 text-[11px] font-black uppercase tracking-[.2em] text-primary"><ClipboardCheck className="h-4 w-4" />Match commissioner's report · SKOR Africa</p>
        <h1 className="mt-1 font-heading text-3xl sm:text-4xl">{m.home} {m.home_score ?? 0}–{m.away_score ?? 0} {m.away}</h1>
        <p className="text-sm text-muted-foreground">{m.tournament} · {fmtDate(m.date, m.time)} · {m.venue || "Venue TBC"}</p>
        <p className="mt-2 text-xs"><b>Status:</b> {STATUS[r?.status] || "Not started"}{data.commissioner ? ` · ${data.commissioner}` : ""}</p>
        {r?.status === "returned" && r.return_note && <p className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-amber-200">The organiser asked for changes: {r.return_note}</p>}
      </header>
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3">
        <h2 className="font-heading text-2xl sm:col-span-3">Timing and attendance</h2>
        <label className="text-xs font-bold">Commissioner arrived<input type="time" disabled={!edit} value={f.arrival_time} onChange={(e) => set("arrival_time", e.target.value)} className={field} /></label>
        <label className="text-xs font-bold">Actual kick-off<input type="time" disabled={!edit} value={f.kickoff_actual} onChange={(e) => set("kickoff_actual", e.target.value)} className={field} /></label>
        <label className="text-xs font-bold">Attendance (estimate)<input type="number" disabled={!edit} value={f.attendance} onChange={(e) => set("attendance", e.target.value)} className={field} /></label>
      </section>
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2">
        <h2 className="font-heading text-2xl sm:col-span-2">Checklist</h2>
        {CHECKS.map(([k, l]) => <label key={k} className="text-xs font-bold">{l}<select disabled={!edit} value={f.ratings[k]} onChange={(e) => setF((x) => ({ ...x, ratings: { ...x.ratings, [k]: e.target.value } }))} className={field}>{RATINGS.map((o) => <option key={o}>{o}</option>)}</select></label>)}
      </section>
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-heading text-2xl">Report</h2>
        {area("incidents", "Incidents (time, who, what happened)")}
        {area("security_notes", "Security and crowd")}
        {area("officials_notes", "Match officials (conduct, punctuality, kit)")}
        {area("summary", "Summary", 4)}
        <label className="block text-xs font-bold">Recommendation<select disabled={!edit} value={f.recommendation} onChange={(e) => set("recommendation", e.target.value)} className={field}>{RECS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </section>
      {edit && <div className="flex flex-wrap gap-3 print:hidden">
        <button type="button" disabled={!!busy} onClick={() => save(false)} className="min-h-12 rounded-xl border border-border px-5 font-bold">{busy === "d" ? "Saving…" : "Save draft"}</button>
        <button type="button" disabled={!!busy} onClick={() => save(true)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 font-black text-black">{busy === "s" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Submit report</button>
      </div>}
      {data.can_manage && r?.status === "submitted" && (
        <section className="space-y-3 rounded-2xl border border-primary/30 bg-primary/[.04] p-5 print:hidden">
          <h2 className="font-heading text-2xl">Organiser review</h2>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the commissioner (required to return the report)" className="w-full rounded-xl border border-border bg-background p-3 text-sm" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!busy} onClick={() => review(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-black text-black"><Check className="h-4 w-4" />Accept</button>
            <button type="button" disabled={!!busy || note.trim().length < 3} onClick={() => review(false)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-5 font-bold"><Undo2 className="h-4 w-4" />Return for changes</button>
          </div>
        </section>)}
      {data.can_manage && !r && <p className="text-sm text-muted-foreground">The commissioner has not started this report yet.</p>}
    </div>
  );
}
