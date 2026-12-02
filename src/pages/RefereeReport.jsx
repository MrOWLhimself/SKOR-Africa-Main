import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, Loader2, Printer, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { fmtDate, loadReport, reviewReport, roleLabel, saveReport } from "@/lib/refereeService";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm disabled:opacity-70";
const STATUS = { draft: "Draft", submitted: "Submitted, waiting for the organiser", returned: "Returned for changes", verified: "Accepted by the organiser" };

/** /referee/report/:matchId: the referee writes and submits the match report; the organiser accepts or returns it. */
export default function RefereeReport() {
  const { matchId } = useParams();
  const qc = useQueryClient();
  usePageMeta({ title: "Referee report | SKOR Africa", description: "Referee match report.", robots: "noindex, nofollow" });
  const { data, isLoading, error } = useQuery({ queryKey: ["ref-report", matchId], queryFn: () => loadReport(matchId) });
  const [f, setF] = useState(null), [busy, setBusy] = useState(""), [note, setNote] = useState("");
  useEffect(() => {
    if (!data || f) return;
    const r = data.report || {}, s = data.summary || {}, m = data.match || {};
    setF({ final_home_score: r.final_home_score ?? m.home_score ?? "", final_away_score: r.final_away_score ?? m.away_score ?? "", yellow_cards: r.yellow_cards ?? s.yellow ?? 0, red_cards: r.red_cards ?? s.red ?? 0,
      penalties_awarded: r.penalties_awarded ?? s.penalties ?? 0, pitch_condition: r.pitch_condition || "Good", weather: r.weather || "Clear", attendance: r.attendance ?? "", kickoff_delay_minutes: r.kickoff_delay_minutes ?? 0,
      match_interruptions: r.match_interruptions || "", incidents: r.incidents || "", disciplinary_notes: r.disciplinary_notes || "", protest_incident_notes: r.protest_incident_notes || "",
      referee_comments: r.referee_comments || "", additional_notes: r.additional_notes || "" });
  }, [data, f]);
  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error || !data) return <div className="mx-auto max-w-xl p-10 text-center"><p className="font-bold">{error?.message || "Report not available"}</p><Link to="/referee-dashboard" className="mt-3 inline-block font-bold text-primary">Referee dashboard</Link></div>;
  if (!f) return null;
  const m = data.match, r = data.report, edit = data.can_edit, status = r?.status;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const refresh = () => { qc.invalidateQueries({ queryKey: ["ref-report", matchId] }); qc.invalidateQueries({ queryKey: ["ref-dashboard"] }); };
  const save = async (submit) => {
    if (submit && !window.confirm("Submit the report? You cannot edit it after submitting unless the organiser returns it.")) return;
    setBusy(submit ? "submit" : "save");
    try { await saveReport(matchId, f, submit); toast.success(submit ? "Report submitted to the organiser" : "Draft saved"); setF(null); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const review = async (accept) => {
    setBusy(accept ? "accept" : "return");
    try { await reviewReport(r.id, accept, note); toast.success(accept ? "Report accepted" : "Report returned to the referee"); setNote(""); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const T = ({ label, k, rows = 3, ph }) => <label className="block text-xs font-bold sm:col-span-2">{label}<textarea rows={rows} disabled={!edit} value={f[k]} onChange={(e) => set(k, e.target.value)} placeholder={ph} className={field} /></label>;
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to={data.can_manage && !edit ? `/referee/match/${encodeURIComponent(matchId)}` : "/referee-dashboard"} className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground"><ChevronLeft className="h-4 w-4" />Back</Link>
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-bold"><Printer className="h-4 w-4" />Print / save as PDF</button>
      </div>
      <header className="rounded-3xl border border-border bg-card p-5">
        <p className="text-[11px] font-black uppercase tracking-[.2em] text-primary">Referee's match report · SKOR Africa</p>
        <h1 className="mt-1 font-heading text-3xl sm:text-4xl">{m.home} {m.home_score ?? 0}–{m.away_score ?? 0} {m.away}</h1>
        <p className="text-sm text-muted-foreground">{m.tournament} · {fmtDate(m.date, m.time)} · {m.venue || "Venue TBC"}{m.round ? ` · ${m.round}` : ""}</p>
        <p className="mt-2 text-xs"><b>Status:</b> {STATUS[status] || "Not started"}{r?.submitted_at ? ` · submitted ${new Date(r.submitted_at).toLocaleString("en-GB")}` : ""}</p>
        {(data.crew || []).length > 0 && <p className="mt-1 text-xs text-muted-foreground">Officials: {data.crew.map((c) => `${c.name} (${roleLabel(c.role)})`).join(" · ")}</p>}
        {status === "returned" && r?.return_note && <p className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-amber-200">The organiser asked for changes: {r.return_note}</p>}
      </header>

      <section className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-5">
        <h2 className="font-heading text-2xl sm:col-span-5">Result and discipline</h2>
        <label className="text-xs font-bold">{m.home}<input type="number" disabled={!edit} value={f.final_home_score} onChange={(e) => set("final_home_score", e.target.value)} className={field} /></label>
        <label className="text-xs font-bold">{m.away}<input type="number" disabled={!edit} value={f.final_away_score} onChange={(e) => set("final_away_score", e.target.value)} className={field} /></label>
        <label className="text-xs font-bold">Yellow cards<input type="number" disabled={!edit} value={f.yellow_cards} onChange={(e) => set("yellow_cards", e.target.value)} className={field} /></label>
        <label className="text-xs font-bold">Red cards<input type="number" disabled={!edit} value={f.red_cards} onChange={(e) => set("red_cards", e.target.value)} className={field} /></label>
        <label className="text-xs font-bold">Penalties<input type="number" disabled={!edit} value={f.penalties_awarded} onChange={(e) => set("penalties_awarded", e.target.value)} className={field} /></label>
        {(data.summary?.cards || []).length > 0 && <div className="text-xs text-muted-foreground sm:col-span-5"><b className="text-foreground">Cards in the match record:</b> {data.summary.cards.map((c) => `${c.minute ?? ""}' ${c.player || ""} (${c.team}) ${c.type === "yellow_card" ? "yellow" : "red"}`).join(" · ")}</div>}
      </section>
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-4">
        <h2 className="font-heading text-2xl sm:col-span-4">Match conditions</h2>
        <label className="text-xs font-bold">Pitch<select disabled={!edit} value={f.pitch_condition} onChange={(e) => set("pitch_condition", e.target.value)} className={field}>{["Excellent", "Good", "Fair", "Poor", "Unplayable"].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="text-xs font-bold">Weather<select disabled={!edit} value={f.weather} onChange={(e) => set("weather", e.target.value)} className={field}>{["Clear", "Cloudy", "Rain", "Heavy rain", "Hot", "Windy", "Night (floodlit)"].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="text-xs font-bold">Attendance<input type="number" disabled={!edit} value={f.attendance} onChange={(e) => set("attendance", e.target.value)} className={field} /></label>
        <label className="text-xs font-bold">Kick-off delay (min)<input type="number" disabled={!edit} value={f.kickoff_delay_minutes} onChange={(e) => set("kickoff_delay_minutes", e.target.value)} className={field} /></label>
      </section>
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2">
        <h2 className="font-heading text-2xl sm:col-span-2">Report</h2>
        {T({ label: "Interruptions and stoppages", k: "match_interruptions", rows: 2 })}
        {T({ label: "Disciplinary notes (send-offs, reasons, misconduct by officials or fans)", k: "disciplinary_notes" })}
        {T({ label: "Incidents", k: "incidents", ph: (data.summary?.incidents || []).map((i) => `${i.minute ?? ""}' ${i.type}: ${i.description}`).join("\n") })}
        {T({ label: "Protests", k: "protest_incident_notes", rows: 2 })}
        {T({ label: "Referee's remarks", k: "referee_comments" })}
        {T({ label: "Anything else", k: "additional_notes", rows: 2 })}
      </section>

      {edit && <div className="flex flex-wrap gap-3 print:hidden">
        <button type="button" disabled={!!busy} onClick={() => save(false)} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-border px-5 font-bold">{busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}Save draft</button>
        <button type="button" disabled={!!busy} onClick={() => save(true)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 font-black text-black">{busy === "submit" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Submit report</button>
      </div>}
      {data.can_manage && status === "submitted" && (
        <section className="space-y-3 rounded-2xl border border-primary/30 bg-primary/[.04] p-5 print:hidden">
          <h2 className="font-heading text-2xl">Organiser review</h2>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the referee (required to return the report)" className="w-full rounded-xl border border-border bg-background p-3 text-sm" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!busy} onClick={() => review(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-black text-black"><Check className="h-4 w-4" />Accept report</button>
            <button type="button" disabled={!!busy || note.trim().length < 3} onClick={() => review(false)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-5 font-bold"><Undo2 className="h-4 w-4" />Return for changes</button>
          </div>
        </section>
      )}
      {data.can_manage && !r && <p className="text-sm text-muted-foreground print:hidden">The referee has not started this report yet.</p>}
    </div>
  );
}
