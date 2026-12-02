import React, { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, Check, ClipboardList, Download, FileCheck2, Loader2, Paperclip, Settings, ShieldCheck, Users, X } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import {
  DECISIONS, addAssociationStaff, associationDashboard, fmtDate, licenceState, loadSeason, openEvidence, reviewExternal, reviewLicence, roleLabel, saveSeason, updateAssociation, updateMember,
} from "@/lib/refereeService";
import { LicencePill } from "@/pages/RefereeCredentials";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const TABS = [["overview", "Overview", Building2], ["members", "Members", Users], ["licences", "Licences", ShieldCheck], ["records", "Outside matches", FileCheck2], ["season", "Yearly assessment", ClipboardList], ["settings", "Settings", Settings]];
const ROLE_LABEL = { admin: "Admin", secretary: "Secretary", assessor: "Assessor", member: "Member" };

function csv(rows, name) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function Members({ d, refresh, isAdmin, canEdit }) {
  const [q, setQ] = useState(""), [filter, setFilter] = useState("all"), [busy, setBusy] = useState(""), [add, setAdd] = useState({ email: "", role: "member" });
  const grades = d.association.grades || [];
  const list = d.members.filter((m) => (filter === "all" || m.status === filter || (filter === "staff" && m.role !== "member")) && (!q || `${m.name} ${m.member_no} ${m.email}`.toLowerCase().includes(q.toLowerCase())));
  const upd = async (m, p, ok) => { setBusy(m.id); try { await updateMember(m.id, p); toast.success(ok); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); } };
  const invite = async (e) => { e.preventDefault(); setBusy("add"); try { await addAssociationStaff(d.association.id, add.email, add.role); toast.success(`Invitation emailed to ${add.email}`); setAdd({ email: "", role: "member" }); refresh(); } catch (err) { toast.error(err.message); } finally { setBusy(""); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or number" className="min-h-10 flex-1 rounded-xl border border-border bg-background px-3 text-sm" />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="min-h-10 rounded-xl border border-border bg-background px-3 text-sm">{[["all", "All"], ["pending", "Awaiting approval"], ["active", "Active"], ["suspended", "Suspended"], ["invited", "Invited"], ["staff", "Officers"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button type="button" onClick={() => csv([["Name", "Member no", "Grade", "Role", "Status", "Licence", "Licence expires", "SKOR rating", "Matches this season", "Phone", "City"], ...d.members.map((m) => [m.name, m.member_no, m.grade, m.role, m.status, licenceState(m.licence) || "none", m.licence?.expires_on, m.skor_rating, m.matches_season, m.phone, m.city])], `${d.association.slug}-members.csv`)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 text-sm font-bold"><Download className="h-4 w-4" />CSV</button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-white/[.03] text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-3">Member</th><th>Grade</th><th>Licence</th><th>Season</th><th>Rating</th><th>Status</th><th className="p-3 text-right">Actions</th></tr></thead>
          <tbody>{list.map((m) => (
            <tr key={m.id} className="border-t border-border/60">
              <td className="p-3"><div className="flex items-center gap-2">{m.photo_url ? <img src={m.photo_url} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <span className="h-8 w-8 rounded-lg bg-white/10" />}
                <div>{m.referee_profile_id ? <Link to={`/referee/${m.referee_profile_id}`} className="font-bold hover:text-primary">{m.name}</Link> : <span className="font-bold">{m.name}</span>}
                  <p className="text-[11px] text-muted-foreground">{[m.member_no && `No. ${m.member_no}`, m.role !== "member" && ROLE_LABEL[m.role], m.city].filter(Boolean).join(" · ")}</p></div></div></td>
              <td><select disabled={!canEdit || busy === m.id || !m.referee_profile_id} value={m.grade || ""} onChange={(e) => upd(m, { grade: e.target.value }, "Grade updated")} className="rounded-lg border border-border bg-background px-2 py-1 text-xs"><option value="">–</option>{grades.map((g) => <option key={g}>{g}</option>)}</select></td>
              <td>{m.licence ? <LicencePill state={licenceState(m.licence)} /> : <span className="text-xs text-muted-foreground">None</span>}</td>
              <td className="text-xs">{m.matches_season ?? 0} matches{m.season_decision && m.season_decision !== "pending" ? ` · ${DECISIONS[m.season_decision]}` : ""}</td>
              <td className="font-bold">{m.skor_rating ? Number(m.skor_rating).toFixed(2) : "–"}</td>
              <td><span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${m.status === "active" ? "bg-primary/15 text-primary" : m.status === "pending" ? "bg-amber-400/15 text-amber-300" : "bg-white/10"}`}>{m.status}</span></td>
              <td className="p-3 text-right">{canEdit && <div className="flex justify-end gap-1">
                {m.status === "pending" && <><button type="button" disabled={busy === m.id} onClick={() => upd(m, { status: "active" }, `${m.name} approved`)} className="rounded-lg bg-primary px-2 py-1 text-xs font-black text-black">Approve</button><button type="button" disabled={busy === m.id} onClick={() => upd(m, { status: "left" }, "Request declined")} className="rounded-lg border border-border px-2 py-1 text-xs">Decline</button></>}
                {m.status === "active" && <button type="button" disabled={busy === m.id} onClick={() => window.confirm(`Suspend ${m.name}?`) && upd(m, { status: "suspended" }, "Member suspended")} className="rounded-lg border border-border px-2 py-1 text-xs">Suspend</button>}
                {m.status === "suspended" && <button type="button" disabled={busy === m.id} onClick={() => upd(m, { status: "active" }, "Member reinstated")} className="rounded-lg border border-border px-2 py-1 text-xs">Reinstate</button>}
                {isAdmin && m.status === "active" && <select value={m.role} onChange={(e) => upd(m, { role: e.target.value }, "Role updated")} className="rounded-lg border border-border bg-background px-1 py-1 text-xs">{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
              </div>}</td>
            </tr>))}</tbody>
        </table>
        {!list.length && <p className="p-6 text-center text-sm text-muted-foreground">No members match.</p>}
      </div>
      <form onSubmit={invite} className="flex flex-wrap items-end gap-2 rounded-2xl border border-border p-4">
        <label className="min-w-[220px] flex-1 text-xs font-bold">Add by email<input type="email" required value={add.email} onChange={(e) => setAdd({ ...add, email: e.target.value })} placeholder="referee@email.com" className={field} /></label>
        <label className="text-xs font-bold">As<select value={add.role} onChange={(e) => setAdd({ ...add, role: e.target.value })} disabled={!isAdmin} className={field}>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <button disabled={busy === "add" || !isAdmin} className="min-h-10 rounded-xl bg-primary px-4 font-black text-black disabled:opacity-50">{busy === "add" ? "Sending…" : "Send invitation"}</button>
        <p className="w-full text-[11px] text-muted-foreground">{isAdmin ? "They get an email. If they already have a SKOR referee profile, they are added right away." : "Only association admins add people. Referees can also request membership from their Licence & association page."}</p>
      </form>
    </div>
  );
}

function Licences({ d, refresh }) {
  const [busy, setBusy] = useState(""), [notes, setNotes] = useState({});
  const act = async (l, ok) => {
    if (!ok && (notes[l.id] || "").trim().length < 3) { toast.error("Add a short reason for the referee"); return; }
    setBusy(l.id); try { await reviewLicence(l.id, ok, notes[l.id]); toast.success(ok ? `${l.name}'s licence verified` : "Licence rejected"); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  return (
    <div className="space-y-5">
      <section className="space-y-3"><h3 className="font-heading text-2xl">To verify ({d.licences_pending.length})</h3>
        {d.licences_pending.length ? d.licences_pending.map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
            <div className="min-w-[180px] flex-1"><p className="font-black">{l.name}</p><p className="text-xs text-muted-foreground">{[l.grade, l.licence_no, l.expires_on && `expires ${fmtDate(l.expires_on)}`].filter(Boolean).join(" · ")}</p></div>
            {l.document_path && <button type="button" onClick={() => openEvidence(l.document_path).catch((e) => toast.error(e.message))} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-bold"><Paperclip className="h-3 w-3" />Open document</button>}
            <input value={notes[l.id] || ""} onChange={(e) => setNotes({ ...notes, [l.id]: e.target.value })} placeholder="Note (needed to reject)" className="min-h-10 min-w-[180px] flex-1 rounded-xl border border-border bg-background px-3 text-xs" />
            <button type="button" disabled={busy === l.id} onClick={() => act(l, true)} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-primary px-3 font-black text-black"><Check className="h-4 w-4" />Verify</button>
            <button type="button" disabled={busy === l.id} onClick={() => act(l, false)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 font-bold"><X className="h-4 w-4" />Reject</button>
          </div>)) : <p className="text-sm text-muted-foreground">Nothing waiting.</p>}
      </section>
      <section className="space-y-2"><h3 className="font-heading text-2xl">Expiring soon or just expired</h3>
        {d.licences_expiring.length ? d.licences_expiring.map((l, i) => <p key={i} className="flex items-center gap-2 text-sm"><AlertTriangle className="h-4 w-4 text-amber-300" /><b>{l.name}</b> {l.grade} · {new Date(l.expires_on) < new Date() ? "expired" : "expires"} {fmtDate(l.expires_on)}</p>) : <p className="text-sm text-muted-foreground">No licences expire in the next 60 days.</p>}
      </section>
    </div>
  );
}

function Records({ d, refresh }) {
  const [busy, setBusy] = useState(""), [notes, setNotes] = useState({});
  const act = async (x, ok) => { setBusy(x.id); try { await reviewExternal(x.id, ok, notes[x.id]); toast.success(ok ? "Match confirmed" : "Match not confirmed"); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); } };
  return d.external_pending.length ? (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Matches your members officiated outside SKOR. Confirm the ones you can verify (appointment records, proof attached). Confirmed matches count in their stats and season totals.</p>
      {d.external_pending.map((x) => (
        <article key={x.id} className="rounded-2xl border border-border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2"><b>{x.name}</b><span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-black uppercase text-primary">{roleLabel(x.role)}</span><span className="text-xs text-muted-foreground">{x.status === "evidence" ? "Proof attached" : "No proof"}{x.confirm_sent_at ? " · organiser emailed" : ""}</span></div>
          <p className="mt-1 font-bold">{x.home_team} {x.home_score != null ? `${x.home_score}–${x.away_score ?? 0}` : "vs"} {x.away_team}</p>
          <p className="text-xs text-muted-foreground">{x.competition_name}{x.round ? ` · ${x.round}` : ""} · {fmtDate(x.match_date)}{x.venue ? ` · ${x.venue}` : ""}</p>
          {(x.organiser_name || x.organiser_phone || x.organiser_email) && <p className="text-xs text-muted-foreground">Organiser: {[x.organiser_name, x.organiser_phone, x.organiser_email].filter(Boolean).join(" · ")}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {(x.documents || []).map((doc, i) => <button type="button" key={i} onClick={() => openEvidence(doc.path).catch((e) => toast.error(e.message))} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs"><Paperclip className="h-3 w-3" />{doc.kind}</button>)}
            <input value={notes[x.id] || ""} onChange={(e) => setNotes({ ...notes, [x.id]: e.target.value })} placeholder="Note to the referee" className="min-h-10 min-w-[160px] flex-1 rounded-xl border border-border bg-background px-3 text-xs" />
            <button type="button" disabled={busy === x.id} onClick={() => act(x, true)} className="min-h-10 rounded-xl bg-primary px-3 font-black text-black">Confirm</button>
            <button type="button" disabled={busy === x.id} onClick={() => act(x, false)} className="min-h-10 rounded-xl border border-border px-3 font-bold">Not confirmed</button>
          </div>
        </article>))}
    </div>) : <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No outside matches waiting for review.</p>;
}

function SeasonRow({ assocId, season, r, grades, canEdit, refresh }) {
  const rec = r.record || {};
  const [f, setF] = useState({ fitness_passed: rec.fitness_passed ?? "", fitness_result: rec.fitness_result || "", exam_score: rec.exam_score ?? "", cpd_sessions: rec.cpd_sessions ?? 0, decision: rec.decision || "pending", grade_after: rec.grade_after || "", notes: rec.notes || "" });
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const save = async () => {
    if (["promote", "demote"].includes(f.decision) && !f.grade_after) { toast.error("Choose the new grade"); return; }
    setBusy(true);
    try { await saveSeason(assocId, r.referee_profile_id, season, { ...f, fitness_passed: f.fitness_passed === "" ? null : f.fitness_passed === "true" || f.fitness_passed === true }); toast.success(`${r.name} saved`); setOpen(false); refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <tr className="border-t border-border/60">
        <td className="p-3 font-bold">{r.name}<p className="text-[11px] font-normal text-muted-foreground">{r.grade || "No grade"}{r.licence_valid ? "" : " · no valid licence"}</p></td>
        <td>{r.matches}</td><td>{r.practical != null ? `${r.practical} (${r.practical_count})` : "–"}</td>
        <td>{rec.fitness_passed == null ? "–" : rec.fitness_passed ? "Passed" : "Failed"}</td><td>{rec.exam_score ?? "–"}</td><td>{rec.cpd_sessions ?? 0}</td>
        <td><span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${rec.decision === "promote" ? "bg-primary text-black" : rec.decision === "demote" ? "bg-red-500/20 text-red-200" : rec.decision === "retain" ? "bg-white/15" : "bg-white/5 text-muted-foreground"}`}>{DECISIONS[rec.decision || "pending"]}{rec.grade_after && rec.grade_after !== rec.grade_before ? ` → ${rec.grade_after}` : ""}</span></td>
        <td className="p-3 text-right">{canEdit && <button type="button" onClick={() => setOpen(!open)} className="rounded-lg border border-border px-2 py-1 text-xs font-bold">{open ? "Close" : "Edit"}</button>}</td>
      </tr>
      {open && <tr><td colSpan={8} className="bg-white/[.02] p-3"><div className="grid gap-2 sm:grid-cols-4">
        <label className="text-xs font-bold">Fitness test<select value={String(f.fitness_passed)} onChange={(e) => setF({ ...f, fitness_passed: e.target.value })} className={field}><option value="">Not taken</option><option value="true">Passed</option><option value="false">Failed</option></select></label>
        <label className="text-xs font-bold">Fitness result<input value={f.fitness_result} onChange={(e) => setF({ ...f, fitness_result: e.target.value })} placeholder="e.g. 40×75 m, 6×40 m sprints" className={field} /></label>
        <label className="text-xs font-bold">Laws exam (%)<input type="number" min="0" max="100" value={f.exam_score} onChange={(e) => setF({ ...f, exam_score: e.target.value })} className={field} /></label>
        <label className="text-xs font-bold">CPD sessions<input type="number" min="0" value={f.cpd_sessions} onChange={(e) => setF({ ...f, cpd_sessions: e.target.value })} className={field} /></label>
        <label className="text-xs font-bold">Decision<select value={f.decision} onChange={(e) => setF({ ...f, decision: e.target.value })} className={field}>{Object.entries(DECISIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {["promote", "demote"].includes(f.decision) && <label className="text-xs font-bold">New grade<select value={f.grade_after} onChange={(e) => setF({ ...f, grade_after: e.target.value })} className={field}><option value="">Choose</option>{grades.map((g) => <option key={g}>{g}</option>)}</select></label>}
        <label className="text-xs font-bold sm:col-span-2">Notes<input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={field} /></label>
        <button type="button" disabled={busy} onClick={save} className="min-h-10 self-end rounded-xl bg-primary px-4 font-black text-black">{busy ? "Saving…" : "Save"}</button>
      </div><p className="mt-2 text-[11px] text-muted-foreground">Matches and the practical mark (assessor average) come from SKOR. A decision other than “Not decided” is shown to the referee; promote or demote also updates their grade.</p></td></tr>}
    </>
  );
}

function Season({ d, canEdit }) {
  const [season, setSeason] = useState(d.season);
  const { data = [], isLoading, refetch } = useQuery({ queryKey: ["assoc-season", d.association.id, season], queryFn: () => loadSeason(d.association.id, season) });
  const years = Array.from({ length: 4 }, (_, i) => String(Number(d.season) - i));
  const decided = data.filter((r) => r.record && r.record.decision !== "pending").length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><select value={season} onChange={(e) => setSeason(e.target.value)} className="min-h-10 rounded-xl border border-border bg-background px-3 text-sm">{years.map((y) => <option key={y}>{y}</option>)}</select>
        <p className="text-sm text-muted-foreground">{decided}/{data.length} decided · fitness test: {d.association.fitness_test || "set in Settings"}</p>
        <button type="button" onClick={() => csv([["Name", "Grade", "Matches", "Practical", "Fitness", "Exam", "CPD", "Decision", "New grade", "Notes"], ...data.map((r) => [r.name, r.grade, r.matches, r.practical, r.record?.fitness_passed, r.record?.exam_score, r.record?.cpd_sessions, r.record?.decision, r.record?.grade_after, r.record?.notes])], `${d.association.slug}-assessment-${season}.csv`)} className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 text-sm font-bold"><Download className="h-4 w-4" />CSV</button></div>
      {isLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /> : (
        <div className="overflow-x-auto rounded-2xl border border-border"><table className="w-full min-w-[760px] text-sm">
          <thead className="bg-white/[.03] text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-3">Referee</th><th>Matches</th><th>Practical</th><th>Fitness</th><th>Exam</th><th>CPD</th><th>Decision</th><th /></tr></thead>
          <tbody>{data.map((r) => <SeasonRow key={`${r.referee_profile_id}-${season}`} assocId={d.association.id} season={season} r={r} grades={d.association.grades || []} canEdit={canEdit} refresh={refetch} />)}</tbody>
        </table>{!data.length && <p className="p-6 text-center text-sm text-muted-foreground">No active members yet.</p>}</div>)}
    </div>
  );
}

function SettingsTab({ d, refresh }) {
  const a = d.association;
  const [f, setF] = useState({ name: a.name, short_name: a.short_name || "", state: a.state || "", email: a.email || "", phone: a.phone || "", website: a.website || "", logo_url: a.logo_url || "", fitness_test: a.fitness_test || "", grades: (a.grades || []).join(", ") });
  const [busy, setBusy] = useState(false);
  const save = async (e) => { e.preventDefault(); setBusy(true); try { await updateAssociation(a.id, { ...f, grades: f.grades.split(",").map((g) => g.trim()).filter(Boolean) }); toast.success("Saved"); refresh(); } catch (err) { toast.error(err.message); } finally { setBusy(false); } };
  return (
    <form onSubmit={save} className="grid gap-3 rounded-2xl border border-border p-5 sm:grid-cols-2">
      {[["name", "Name"], ["short_name", "Short name"], ["state", "State"], ["email", "Email"], ["phone", "Phone"], ["website", "Website"], ["logo_url", "Logo URL (https)"], ["fitness_test", "Fitness test used"]].map(([k, l]) => <label key={k} className="text-xs font-bold">{l}<input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={field} /></label>)}
      <label className="text-xs font-bold sm:col-span-2">Grades, lowest to highest (comma separated)<input value={f.grades} onChange={(e) => setF({ ...f, grades: e.target.value })} className={field} /></label>
      <button disabled={busy} className="min-h-11 rounded-xl bg-primary px-5 font-black text-black sm:justify-self-start">{busy ? "Saving…" : "Save settings"}</button>
    </form>
  );
}

/** /association/:id: a referees' association's workspace (admins, secretaries, assessors). */
export default function AssociationWorkspace() {
  const { id } = useParams();
  const qc = useQueryClient();
  const [tab, setTab] = useState("overview");
  const { data: d, isLoading, error } = useQuery({ queryKey: ["assoc", id], queryFn: () => associationDashboard(id) });
  usePageMeta({ title: `${d?.association?.short_name || d?.association?.name || "Association"} workspace | SKOR Africa`, description: "Referees' association workspace.", robots: "noindex, nofollow" });
  const refresh = () => qc.invalidateQueries({ queryKey: ["assoc", id] });
  const tabs = useMemo(() => TABS.filter(([k]) => k !== "settings" || d?.my_role === "admin"), [d?.my_role]);
  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error || !d) return <div className="mx-auto max-w-xl p-10 text-center"><p className="font-bold">{error?.message || "Workspace not available"}</p><Link to="/referee/credentials" className="mt-3 inline-block font-bold text-primary">My associations</Link></div>;
  const a = d.association, c = d.counts || {};
  const isAdmin = d.my_role === "admin", canEdit = ["admin", "secretary"].includes(d.my_role);
  const badge = { members: c.pending, licences: d.licences_pending.length, records: d.external_pending.length };
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-center gap-4">
        {a.logo_url ? <img src={a.logo_url} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : <span className="grid h-16 w-16 place-items-center rounded-2xl bg-primary/15 font-heading text-2xl text-primary">{(a.short_name || a.name).slice(0, 3)}</span>}
        <div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Association workspace · {ROLE_LABEL[d.my_role]}</p><h1 className="font-heading text-3xl sm:text-4xl">{a.name}</h1><p className="text-sm text-muted-foreground">{[a.state, a.country].filter(Boolean).join(", ")}</p></div>
      </header>
      <nav className="flex gap-1 overflow-x-auto rounded-2xl border border-border p-1">{tabs.map(([k, l, Icon]) => (
        <button type="button" key={k} onClick={() => setTab(k)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-bold ${tab === k ? "bg-primary text-black" : "text-muted-foreground hover:bg-white/5"}`}><Icon className="h-4 w-4" />{l}{badge[k] ? <span className={`rounded-full px-1.5 text-[10px] ${tab === k ? "bg-black/20" : "bg-amber-400/20 text-amber-200"}`}>{badge[k]}</span> : null}</button>))}</nav>
      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{[["Active members", c.active], ["Awaiting approval", c.pending], ["Valid licences", c.verified_licences], ["Licences to verify", d.licences_pending.length], ["Outside matches to review", d.external_pending.length]].map(([l, v]) => <div key={l} className="rounded-2xl border border-border bg-card p-4"><p className="font-heading text-4xl">{v ?? 0}</p><p className="text-xs text-muted-foreground">{l}</p></div>)}</div>
          {c.active > 0 && <p className="text-sm text-muted-foreground">{Math.round(((c.verified_licences || 0) / c.active) * 100)}% of active members hold a valid verified licence.</p>}
          <section className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-border p-4"><h3 className="font-heading text-xl">Top members by SKOR rating</h3>
              <ol className="mt-2 space-y-1 text-sm">{[...d.members].filter((m) => m.status === "active" && m.skor_rating).sort((x, y) => y.skor_rating - x.skor_rating).slice(0, 8).map((m, i) => <li key={m.id} className="flex justify-between"><span>{i + 1}. {m.name} <span className="text-xs text-muted-foreground">{m.grade}</span></span><b>{Number(m.skor_rating).toFixed(2)}</b></li>)}</ol></div>
            <div className="rounded-2xl border border-border p-4"><h3 className="font-heading text-xl">Incidents in members' matches (last 120 days)</h3>
              {(d.incidents || []).length ? <ul className="mt-2 space-y-2 text-xs">{d.incidents.slice(0, 8).map((i, k) => <li key={k}><b className={i.severity === "HIGH" || i.severity === "CRITICAL" ? "text-red-300" : ""}>{i.type}</b> · {i.match} · {fmtDate(i.date)}<p className="text-muted-foreground">{i.description}</p></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">None recorded.</p>}</div>
          </section>
        </div>)}
      {tab === "members" && <Members d={d} refresh={refresh} isAdmin={isAdmin} canEdit={canEdit} />}
      {tab === "licences" && (canEdit ? <Licences d={d} refresh={refresh} /> : <p className="text-sm text-muted-foreground">Admins and secretaries verify licences.</p>)}
      {tab === "records" && <Records d={d} refresh={refresh} />}
      {tab === "season" && <Season d={d} canEdit={canEdit} />}
      {tab === "settings" && isAdmin && <SettingsTab d={d} refresh={refresh} />}
    </div>
  );
}
