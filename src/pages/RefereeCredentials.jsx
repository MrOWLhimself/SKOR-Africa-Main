import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, BadgeCheck, Building2, ChevronLeft, FileUp, Loader2, Paperclip, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { ASSESS_CRITERIA, BADGES, DECISIONS, fmtDate, joinAssociation, licenceState, listAssociations, myCredentials, openEvidence, roleLabel, submitLicence, uploadEvidence } from "@/lib/refereeService";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const LIC = {
  verified: ["Verified", "border-primary/50 bg-primary/10 text-primary", ShieldCheck], pending: ["Waiting for the association", "border-sky-400/40 bg-sky-400/10 text-sky-300", Loader2],
  rejected: ["Not verified", "border-red-400/40 bg-red-400/10 text-red-300", ShieldAlert], expired: ["Expired", "border-amber-400/40 bg-amber-400/10 text-amber-300", ShieldAlert],
};
export function LicencePill({ state }) {
  const [label, tone, Icon] = LIC[state] || LIC.pending;
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${tone}`}><Icon className="h-3 w-3" />{label}</span>;
}

/** /referee/credentials: association memberships, licence verification, yearly assessments and assessor feedback. */
export default function RefereeCredentials() {
  const { user } = useAuth();
  const qc = useQueryClient();
  usePageMeta({ title: "Licence and association | SKOR Africa", description: "Your referee licence and association membership.", robots: "noindex, nofollow" });
  const { data, isLoading } = useQuery({ queryKey: ["ref-credentials"], queryFn: myCredentials, enabled: !!user?.id });
  const { data: assocs = [] } = useQuery({ queryKey: ["assoc-list"], queryFn: listAssociations, staleTime: 300000 });
  const [join, setJoin] = useState({ id: "", member_no: "", grade: "" });
  const [lic, setLic] = useState({ association_id: "", licence_no: "", grade: "", issued_on: "", expires_on: "" });
  const [file, setFile] = useState(null), [busy, setBusy] = useState("");
  if (!user) return <div className="mx-auto max-w-xl p-10 text-center"><Link to="/login?redirect=%2Freferee%2Fcredentials" className="font-bold text-primary">Sign in</Link></div>;
  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  const refresh = () => { qc.invalidateQueries({ queryKey: ["ref-credentials"] }); qc.invalidateQueries({ queryKey: ["ref-status"] }); };
  const members = data?.memberships || [], licences = data?.licences || [];
  const joinedIds = new Set(members.map((m) => m.association_id));
  const myAssoc = members.filter((m) => ["active", "pending"].includes(m.status));
  const grades = (myAssoc.find((m) => m.association_id === lic.association_id)?.grades) || BADGES;
  const doJoin = async (e) => {
    e.preventDefault(); setBusy("join");
    try { await joinAssociation(join.id, join.member_no, join.grade); toast.success("Request sent to the association"); setJoin({ id: "", member_no: "", grade: "" }); refresh(); } catch (err) { toast.error(err.message); } finally { setBusy(""); }
  };
  const doLicence = async (e) => {
    e.preventDefault();
    if (!file) { toast.error("Attach a photo or PDF of your licence"); return; }
    setBusy("lic");
    try { const path = await uploadEvidence(file, "licences"); await submitLicence({ ...lic, document_path: path }); toast.success("Licence sent for verification"); setFile(null); setLic({ association_id: "", licence_no: "", grade: "", issued_on: "", expires_on: "" }); refresh(); }
    catch (err) { toast.error(err.message); } finally { setBusy(""); }
  };
  if (!data?.profile_id) return (
    <div className="mx-auto max-w-xl space-y-3 p-10 text-center"><p className="font-bold">Create your referee profile first.</p><Link to="/referee/onboarding" className="inline-block rounded-xl bg-primary px-5 py-3 font-black text-black">Create profile</Link>
      {members.length > 0 && <p className="text-sm text-muted-foreground">{members.map((m) => m.association).join(", ")} added you. Your membership links once your profile exists.</p>}</div>
  );
  return (
    <div className="mx-auto max-w-5xl space-y-7 px-4 py-8">
      <Link to="/referee-dashboard" className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground"><ChevronLeft className="h-4 w-4" />Referee dashboard</Link>
      <header><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Credentials</p><h1 className="font-heading text-4xl sm:text-5xl">Licence & association</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Your association verifies your licence. Once verified, your public profile and digital ID show the verified badge, your grade and the expiry date.</p></header>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-heading text-2xl"><Building2 className="h-5 w-5 text-primary" />Associations</h2>
        {members.length ? <div className="grid gap-3 md:grid-cols-2">{members.map((m) => (
          <div key={m.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
            {m.logo_url ? <img src={m.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" /> : <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary/15 font-black text-primary">{(m.short_name || m.association).slice(0, 3)}</span>}
            <div className="min-w-0 flex-1"><p className="truncate font-black">{m.association}</p><p className="text-xs text-muted-foreground">{[m.grade, m.member_no && `No. ${m.member_no}`, m.role !== "member" && m.role].filter(Boolean).join(" · ") || "Member"}</p></div>
            <span className={`rounded-full px-2 py-1 text-[10px] font-black uppercase ${m.status === "active" ? "bg-primary/15 text-primary" : "bg-amber-400/15 text-amber-300"}`}>{m.status === "active" ? "Member" : m.status === "pending" ? "Awaiting approval" : m.status}</span>
            {m.role !== "member" && m.status === "active" && <Link to={`/association/${m.association_id}`} className="rounded-xl bg-primary px-3 py-2 text-xs font-black text-black">Workspace</Link>}
          </div>))}</div> : <p className="text-sm text-muted-foreground">You are not linked to an association yet.</p>}
        {assocs.filter((a) => !joinedIds.has(a.id)).length > 0 && (
          <form onSubmit={doJoin} className="grid gap-3 rounded-2xl border border-border p-4 sm:grid-cols-4">
            <label className="text-xs font-bold sm:col-span-2">Join an association<select required value={join.id} onChange={(e) => setJoin({ ...join, id: e.target.value })} className={field}><option value="">Choose</option>{assocs.filter((a) => !joinedIds.has(a.id)).map((a) => <option key={a.id} value={a.id}>{a.name}{a.state ? ` (${a.state})` : ""}</option>)}</select></label>
            <label className="text-xs font-bold">Membership no.<input value={join.member_no} onChange={(e) => setJoin({ ...join, member_no: e.target.value })} className={field} /></label>
            <label className="text-xs font-bold">Grade<select value={join.grade} onChange={(e) => setJoin({ ...join, grade: e.target.value })} className={field}><option value="">Choose</option>{(assocs.find((a) => a.id === join.id)?.grades || BADGES).map((g) => <option key={g}>{g}</option>)}</select></label>
            <button disabled={busy === "join"} className="min-h-11 rounded-xl bg-primary px-5 font-black text-black sm:col-span-4 sm:justify-self-start">{busy === "join" ? "Sending…" : "Request membership"}</button>
          </form>)}
        {!assocs.length && <p className="text-xs text-muted-foreground">Is your association not on SKOR yet? <Link to="/contact?subject=Referees%20association" className="font-bold text-primary">Tell us</Link> and we'll set up its workspace.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-heading text-2xl"><BadgeCheck className="h-5 w-5 text-primary" />Licence</h2>
        {licences.map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
            <LicencePill state={licenceState(l)} />
            <span className="font-black">{l.grade || "Licence"}{l.licence_no ? ` · ${l.licence_no}` : ""}</span>
            <span className="text-muted-foreground">{l.association || "No association"}{l.expires_on ? ` · expires ${fmtDate(l.expires_on)}` : ""}</span>
            {l.document_path && <button type="button" onClick={() => openEvidence(l.document_path).catch((e) => toast.error(e.message))} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs"><Paperclip className="h-3 w-3" />Document</button>}
            {l.status === "rejected" && l.review_note && <p className="w-full text-xs text-red-200">{l.review_note}</p>}
          </div>))}
        <form onSubmit={doLicence} className="grid gap-3 rounded-2xl border border-border p-4 sm:grid-cols-3">
          <p className="text-sm font-bold sm:col-span-3">{licences.length ? "Submit a new or renewed licence" : "Submit your licence for verification"}</p>
          <label className="text-xs font-bold">Association<select required value={lic.association_id} onChange={(e) => setLic({ ...lic, association_id: e.target.value })} className={field}><option value="">Choose</option>{myAssoc.map((m) => <option key={m.association_id} value={m.association_id}>{m.association}</option>)}</select></label>
          <label className="text-xs font-bold">Licence no.<input required value={lic.licence_no} onChange={(e) => setLic({ ...lic, licence_no: e.target.value })} className={field} /></label>
          <label className="text-xs font-bold">Grade<select required value={lic.grade} onChange={(e) => setLic({ ...lic, grade: e.target.value })} className={field}><option value="">Choose</option>{grades.map((g) => <option key={g}>{g}</option>)}</select></label>
          <label className="text-xs font-bold">Issued<input type="date" value={lic.issued_on} onChange={(e) => setLic({ ...lic, issued_on: e.target.value })} className={field} /></label>
          <label className="text-xs font-bold">Expires<input type="date" value={lic.expires_on} onChange={(e) => setLic({ ...lic, expires_on: e.target.value })} className={field} /></label>
          <label className="text-xs font-bold">Licence photo or PDF (private)<span className={`${field} flex cursor-pointer items-center gap-2`}><FileUp className="h-4 w-4" />{file ? file.name.slice(0, 26) : "Choose file"}<input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} /></span></label>
          {!myAssoc.length && <p className="text-xs text-amber-200 sm:col-span-3">Join your association above first. It verifies your licence.</p>}
          <button disabled={busy === "lic" || !myAssoc.length} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-black text-black disabled:opacity-50 sm:col-span-3 sm:justify-self-start">{busy === "lic" && <Loader2 className="h-4 w-4 animate-spin" />}Send for verification</button>
        </form>
      </section>

      {(data.seasons || []).length > 0 && <section className="space-y-3">
        <h2 className="font-heading text-2xl">Yearly assessment</h2>
        {data.seasons.map((s) => (
          <div key={s.season + s.association} className="rounded-2xl border border-border bg-card p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2"><b className="font-heading text-2xl">{s.season}</b><span className="text-muted-foreground">{s.association}</span>
              <span className={`ml-auto rounded-full px-3 py-1 text-xs font-black ${s.decision === "promote" ? "bg-primary text-black" : s.decision === "demote" ? "bg-red-500/20 text-red-200" : "bg-white/10"}`}>{DECISIONS[s.decision]}{s.grade_after && s.grade_after !== s.grade_before ? `: ${s.grade_after}` : ""}</span></div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5 text-xs">{[["Fitness", s.fitness_passed == null ? s.fitness_result || "–" : s.fitness_passed ? `Passed${s.fitness_result ? ` (${s.fitness_result})` : ""}` : "Not passed"], ["Exam", s.exam_score ?? "–"], ["Practical", s.practical_avg ?? "–"], ["CPD sessions", s.cpd_sessions ?? 0], ["Matches", s.matches_count ?? 0]].map(([l, v]) => <div key={l} className="rounded-xl border border-border/60 p-2"><p className="font-black">{String(v)}</p><p className="text-muted-foreground">{l}</p></div>)}</div>
            {s.notes && <p className="mt-2 text-xs text-muted-foreground">{s.notes}</p>}
          </div>))}
      </section>}

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-heading text-2xl"><Award className="h-5 w-5 text-primary" />Assessor feedback</h2>
        <p className="text-xs text-muted-foreground">Private to you, your association and the competition organiser. Assessor marks count more than organiser ratings in your SKOR rating.</p>
        {(data.assessments || []).length ? data.assessments.map((a) => (
          <details key={a.id} className="rounded-2xl border border-border bg-card p-4 text-sm">
            <summary className="flex cursor-pointer flex-wrap items-center gap-2"><b className="font-heading text-2xl text-primary">{Number(a.overall).toFixed(1)}</b><span className="font-bold">{a.home} vs {a.away}</span><span className="text-xs text-muted-foreground">{fmtDate(a.date)} · {roleLabel(a.role)}{a.assessor ? ` · by ${a.assessor}` : ""}</span></summary>
            <div className="mt-3 grid gap-2 sm:grid-cols-5">{ASSESS_CRITERIA.map(([k, l]) => <div key={k} className="rounded-xl border border-border/60 p-2 text-xs"><p className="font-black">{a.scores?.[k] ?? "–"}</p><p className="text-muted-foreground">{l.replace(" (counts double)", "")}</p></div>)}</div>
            {a.key_incidents && <p className="mt-2 text-xs"><b>Key incidents:</b> {a.key_incidents}</p>}
            {a.development_points && <p className="mt-1 text-xs"><b>To work on:</b> {a.development_points}</p>}
          </details>)) : <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">No assessments yet. They appear when an assessor is appointed to one of your matches.</p>}
      </section>
    </div>
  );
}
