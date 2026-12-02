import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, ChevronLeft, Loader2, Lock, Printer, Send } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { ASSESS_CRITERIA, fmtDate, loadAssessForm, roleLabel, saveAssessment } from "@/lib/refereeService";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm disabled:opacity-70";
const overallOf = (sc) => ((+sc.control + +sc.positioning + +sc.decisions * 2 + +sc.fitness + +sc.teamwork) / 6).toFixed(2);

function OfficialAssessment({ matchId, o, editable, done }) {
  const a = o.assessment;
  const [f, setF] = useState(() => ({ scores: { control: 7, positioning: 7, decisions: 7, fitness: 7, teamwork: 7, ...(a?.scores || {}) }, key_incidents: a?.key_incidents || "", development_points: a?.development_points || "" }));
  const [busy, setBusy] = useState("");
  const locked = !editable || a?.status === "submitted";
  const save = async (submit) => {
    if (submit && !window.confirm(`Submit the assessment for ${o.name}? It cannot be changed afterwards.`)) return;
    setBusy(submit ? "s" : "d");
    try { await saveAssessment(matchId, o.referee_profile_id, f, submit); toast.success(submit ? "Assessment submitted" : "Draft saved"); done(); } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-5 print:break-inside-avoid">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading text-2xl">{o.name}</h2><span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-black uppercase text-black">{roleLabel(o.role)}</span>
        <span className="ml-auto font-heading text-3xl text-primary">{overallOf(f.scores)}</span>
        {a?.status === "submitted" ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3 w-3" />Submitted</span> : a ? <span className="text-xs text-muted-foreground">Draft</span> : null}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {ASSESS_CRITERIA.map(([k, l]) => (
          <label key={k} className="text-xs font-bold">{l}
            <div className="mt-1 flex items-center gap-3"><input type="range" min="1" max="10" step="0.5" disabled={locked} value={f.scores[k]} onChange={(e) => setF((x) => ({ ...x, scores: { ...x.scores, [k]: Number(e.target.value) } }))} className="flex-1 accent-[hsl(var(--primary))]" /><b className="w-10 text-right text-base">{f.scores[k]}</b></div>
          </label>))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-bold">Key match incidents and decisions<textarea rows={4} disabled={locked} value={f.key_incidents} onChange={(e) => setF({ ...f, key_incidents: e.target.value })} className={field} /></label>
        <label className="text-xs font-bold">Development points<textarea rows={4} disabled={locked} value={f.development_points} onChange={(e) => setF({ ...f, development_points: e.target.value })} className={field} /></label>
      </div>
      {!locked && <div className="mt-4 flex gap-2 print:hidden">
        <button type="button" disabled={!!busy} onClick={() => save(false)} className="min-h-11 rounded-xl border border-border px-4 font-bold">{busy === "d" ? "Saving…" : "Save draft"}</button>
        <button type="button" disabled={!!busy} onClick={() => save(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-black text-black">{busy === "s" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Submit</button>
      </div>}
    </section>
  );
}

/** /referee/assess/:matchId: the appointed referee assessor marks each official. Private to the official, association and organiser. */
export default function MatchAssessment() {
  const { matchId } = useParams();
  const qc = useQueryClient();
  usePageMeta({ title: "Match assessment | SKOR Africa", description: "Referee assessment.", robots: "noindex, nofollow" });
  const { data, isLoading, error } = useQuery({ queryKey: ["assess", matchId], queryFn: () => loadAssessForm(matchId) });
  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error || !data) return <div className="mx-auto max-w-xl p-10 text-center"><p className="font-bold">{error?.message || "Assessment not available"}</p><Link to="/referee-dashboard" className="mt-3 inline-block font-bold text-primary">Referee dashboard</Link></div>;
  const m = data.match, completed = String(m.status || "").toLowerCase() === "completed";
  const done = () => { qc.invalidateQueries({ queryKey: ["assess", matchId] }); qc.invalidateQueries({ queryKey: ["ref-dashboard"] }); };
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <div className="flex items-center justify-between print:hidden"><Link to="/referee-dashboard" className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground"><ChevronLeft className="h-4 w-4" />Back</Link>
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-bold"><Printer className="h-4 w-4" />Print</button></div>
      <header className="rounded-3xl border border-border bg-card p-5">
        <p className="flex items-center gap-1 text-[11px] font-black uppercase tracking-[.2em] text-primary"><Award className="h-4 w-4" />Referee assessment · private</p>
        <h1 className="mt-1 font-heading text-3xl sm:text-4xl">{m.home} {m.home_score ?? 0}–{m.away_score ?? 0} {m.away}</h1>
        <p className="text-sm text-muted-foreground">{m.tournament} · {fmtDate(m.date)} · {m.venue || "Venue TBC"}</p>
        <p className="mt-2 text-xs text-muted-foreground">Score each criterion from 1 to 10. Decision accuracy counts double. Officials see their marks and comments once you submit, and the marks feed their SKOR rating.</p>
        {!completed && data.is_assessor && <p className="mt-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-2 text-xs text-amber-200">You can submit after the match is completed. Drafts save now.</p>}
      </header>
      {(data.referee_report || data.commissioner_report) && <details className="rounded-2xl border border-border p-4 text-sm"><summary className="cursor-pointer font-bold">Match reports for reference</summary>
        {data.referee_report && <div className="mt-2 space-y-1 text-xs text-muted-foreground"><p><b className="text-foreground">Referee's report ({data.referee_report.status}):</b> {data.referee_report.referee_comments || "–"}</p>{data.referee_report.disciplinary_notes && <p>Discipline: {data.referee_report.disciplinary_notes}</p>}{data.referee_report.incidents && <p>Incidents: {data.referee_report.incidents}</p>}</div>}
        {data.commissioner_report && <p className="mt-2 text-xs text-muted-foreground"><b className="text-foreground">Commissioner:</b> {data.commissioner_report.payload?.summary || "Submitted"}</p>}
      </details>}
      {(data.officials || []).length ? data.officials.map((o) => <OfficialAssessment key={o.referee_profile_id} matchId={matchId} o={o} editable={data.is_assessor} done={done} />)
        : <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No officials with SKOR profiles are confirmed for this match yet.</p>}
    </div>
  );
}
