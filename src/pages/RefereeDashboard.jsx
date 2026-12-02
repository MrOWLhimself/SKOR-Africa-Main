import React, { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, BadgeCheck, Building2, CalendarDays, Check, ClipboardCheck, ClipboardList, ExternalLink, FileText, History, IdCard, Loader2, Radio, Shield, Star, Trophy, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { STATUS_LABEL, fmtDate, refDashboard, refStatus, respondAssignment, respondInvite, roleLabel } from "@/lib/refereeService";

const isDone = (a) => String(a.match_status || "").toLowerCase() === "completed";
const pill = (status) => ({ pending: "bg-amber-400/15 text-amber-300", accepted: "bg-primary/15 text-primary", active: "bg-primary/15 text-primary", completed: "bg-white/10 text-white/70", declined: "bg-red-500/15 text-red-300" }[status] || "bg-white/10");
// A completed match still needs paperwork from this official (referee report, commissioner report or assessments).
const owes = (a) => isDone(a) && a.status !== "declined" && (
  (["referee", "centre_referee"].includes(a.role) && !["submitted", "verified"].includes(a.report?.status))
  || (a.role === "match_commissioner" && !["submitted", "verified"].includes(a.comm_report?.status))
  || (a.role === "referee_assessor" && Number(a.assessed || 0) < Number(a.to_assess || 0)));
const reportPill = (s) => ({ draft: ["Draft", "bg-white/10"], submitted: ["Submitted", "bg-sky-400/15 text-sky-300"], returned: ["Returned", "bg-amber-400/15 text-amber-300"], verified: ["Accepted", "bg-primary/15 text-primary"] }[s] || ["Not started", "bg-red-500/15 text-red-300"]);

function AssignmentCard({ a, onRespond, busy }) {
  const centre = ["referee", "centre_referee"].includes(a.role);
  const done = isDone(a);
  const canRecord = !done && centre && ["accepted", "active"].includes(a.status) && a.match_rights !== "view";
  const [rp, rc] = reportPill(a.report?.status);
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase">
        <span className="rounded-full bg-primary px-2 py-1 text-black">{roleLabel(a.role)}</span>
        <span className={`rounded-full px-2 py-1 ${pill(a.status)}`}>{STATUS_LABEL[a.status] || a.status}</span>
        {a.tournament && <span className="truncate text-muted-foreground">{a.tournament}</span>}
      </div>
      <p className="mt-2 text-lg font-black">{a.home} {done ? <span className="text-primary">{a.home_score ?? 0}–{a.away_score ?? 0}</span> : <span className="text-muted-foreground">vs</span>} {a.away}</p>
      <p className="text-xs text-muted-foreground">{fmtDate(a.date, a.time)} · {a.venue || "Venue TBC"}{a.round ? ` · ${a.round}` : ""}</p>
      {(a.crew || []).length > 1 && <p className="mt-2 text-xs text-muted-foreground">Crew: {(a.crew || []).map((c) => `${c.name || "TBC"} (${roleLabel(c.role)})`).join(" · ")}</p>}
      {a.status === "pending" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => onRespond(a, true)} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-primary px-4 text-sm font-black text-black"><Check className="h-4 w-4" />Accept</button>
          <button type="button" disabled={busy} onClick={() => onRespond(a, false)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-4 text-sm font-bold"><X className="h-4 w-4" />Decline</button>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        <Link to={`/matches/${encodeURIComponent(a.match_id)}`} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 font-bold"><ExternalLink className="h-4 w-4" />Match page</Link>
        {a.status !== "declined" && <Link to={`/referee/match/${encodeURIComponent(a.match_id)}`} className={`inline-flex min-h-10 items-center gap-1 rounded-xl px-3 font-bold ${canRecord ? "bg-primary text-black" : "border border-border"}`}><Radio className="h-4 w-4" />{canRecord ? "Match console" : "Line-ups & events"}</Link>}
        {centre && done && a.status !== "declined" && <Link to={`/referee/report/${encodeURIComponent(a.match_id)}`} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 font-bold"><FileText className="h-4 w-4" />Report <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] ${rc}`}>{rp}</span></Link>}
        {a.role === "match_commissioner" && a.status !== "declined" && <Link to={`/referee/commissioner/${encodeURIComponent(a.match_id)}`} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 font-bold"><ClipboardCheck className="h-4 w-4" />Commissioner report <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] ${reportPill(a.comm_report?.status)[1]}`}>{reportPill(a.comm_report?.status)[0]}</span></Link>}
        {a.role === "referee_assessor" && done && a.status !== "declined" && <Link to={`/referee/assess/${encodeURIComponent(a.match_id)}`} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 font-bold"><Award className="h-4 w-4" />Assess officials <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px]">{a.assessed || 0}/{a.to_assess || 0}</span></Link>}
        {a.rating != null && <span className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 text-xs"><Star className="h-4 w-4 text-primary" />Organiser rating {a.rating}</span>}
      </div>
      {a.comm_report?.status === "returned" && a.comm_report?.return_note && <p className="mt-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-2 text-xs text-amber-200">Returned by the organiser: {a.comm_report.return_note}</p>}
      {a.report?.status === "returned" && a.report?.return_note && <p className="mt-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-2 text-xs text-amber-200">Returned by the organiser: {a.report.return_note}</p>}
    </article>
  );
}

/** /referee-dashboard: the official's home. Assignments in every role, invitations, reports and record. */
export default function RefereeDashboard() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  usePageMeta({ title: "Referee dashboard | SKOR Africa", description: "Your officiating assignments, reports and record.", robots: "noindex, nofollow" });
  const { data, isLoading } = useQuery({ queryKey: ["ref-dashboard"], queryFn: refDashboard, enabled: !!user?.id });
  const { data: status } = useQuery({ queryKey: ["ref-status"], queryFn: refStatus, enabled: !!user?.id, staleTime: 60000 });
  if (!user) return <div className="mx-auto max-w-xl p-10 text-center"><p>Sign in to see your officiating.</p><Link to="/login?redirect=%2Freferee-dashboard" className="mt-3 inline-block font-bold text-primary">Sign in</Link></div>;
  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  const p = data?.profile;
  const list = data?.assignments || [];
  if (!p && !list.length && !(data?.invites || []).length) return <Navigate to="/referee/onboarding" replace />;
  const refresh = () => { qc.invalidateQueries({ queryKey: ["ref-dashboard"] }); qc.invalidateQueries({ queryKey: ["ref-status"] }); };
  const respond = async (a, accept) => {
    const note = accept ? null : window.prompt("Reason for declining (shared with the organiser):", "") ?? null;
    if (!accept && note === null) return;
    setBusy(true);
    try { await respondAssignment(a.id, accept, note); toast.success(accept ? "Assignment accepted" : "Assignment declined"); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const invite = async (i, accept) => { setBusy(true); try { await respondInvite(i.id, accept); toast.success(accept ? `You're on the ${i.tournament} referee list` : "Invitation declined"); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  const pending = list.filter((a) => a.status === "pending");
  const upcoming = list.filter((a) => !isDone(a) && ["accepted", "active"].includes(a.status)).sort((x, y) => String(x.date || "").localeCompare(String(y.date || "")));
  const reportsDue = list.filter(owes);
  const history = list.filter((a) => isDone(a) && a.status !== "declined");
  const invites = (data?.invites || []).filter((i) => i.status === "invited");
  const pools = (data?.invites || []).filter((i) => i.status === "active");
  const stats = [["Matches", p?.matches_officiated], ["As referee", p?.centre_matches], ["As assistant", p?.assistant_matches], ["Finals", p?.finals_officiated],
    ["Yellow cards", p?.yellow_cards_issued], ["Red cards", p?.red_cards_issued], ["Reports", p?.completed_reports], ["Organiser rating", p?.rating_count ? Number(p.organizer_rating).toFixed(1) : "–"],
    ["Assessor mark", p?.assessment_count ? Number(p.assessment_avg).toFixed(1) : "–"], ["As commissioner", p?.commissioner_matches], ["Outside SKOR (confirmed)", p?.external_matches_confirmed], ["Assessments given", p?.assessments_done]];
  return (
    <div className="mx-auto max-w-6xl space-y-7 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="flex items-center gap-4">
          {p?.photo_url ? <img src={p.photo_url} alt="" className="h-20 w-20 rounded-2xl object-cover" /> : <span className="grid h-20 w-20 place-items-center rounded-2xl bg-primary/15"><Shield className="h-8 w-8 text-primary" /></span>}
          <div>
            <p className="flex items-center gap-1 text-xs font-black uppercase tracking-[.2em] text-primary">Referee {p?.is_verified && <BadgeCheck className="h-4 w-4" />}</p>
            <h1 className="font-heading text-4xl sm:text-5xl">{p?.full_name || user.full_name || "My officiating"}</h1>
            <p className="text-sm text-muted-foreground">{[p?.badge_level, p?.association, p?.location_city].filter(Boolean).join(" · ") || "Complete your profile so organisers can find you"}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="rounded-2xl border border-primary/40 bg-primary/10 px-4 py-2 text-center"><p className="text-[10px] font-black uppercase tracking-widest text-primary">SKOR rating</p><p className="font-heading text-3xl">{p ? Number(p.skor_rating || 0).toFixed(2) : "–"}</p></div>
          {data?.rank && <div className="rounded-2xl border border-border px-4 py-2 text-center"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Rank</p><p className="font-heading text-3xl">#{data.rank}</p></div>}
        </div>
      </header>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link to="/referee/onboarding" className="rounded-xl border border-border px-3 py-2 font-bold">{p ? "Edit profile" : "Create profile"}</Link>
        {p && <Link to={`/referee/${p.id}`} className="rounded-xl border border-border px-3 py-2 font-bold">Public profile</Link>}
        {p && <Link to={`/id/referee/${p.id}`} className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 font-bold"><IdCard className="h-4 w-4" />Digital ID</Link>}
        <Link to="/referee/records" className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 font-bold"><History className="h-4 w-4" />Matches outside SKOR</Link>
        <Link to="/referee/credentials" className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 font-bold"><BadgeCheck className="h-4 w-4" />Licence & association</Link>
        <Link to="/referees" className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 font-bold"><Trophy className="h-4 w-4" />Rankings</Link>
        {(status?.association_staff || []).map((x) => <Link key={x.id} to={`/association/${x.id}`} className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-2 font-black text-black"><Building2 className="h-4 w-4" />{x.name} workspace</Link>)}
      </div>
      {!p && <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm text-amber-100">You have assignments but no referee profile yet. <Link to="/referee/onboarding" className="font-black text-primary">Create it in one minute</Link> to keep your record, file reports and appear in the rankings.</div>}

      {invites.length > 0 && <section className="space-y-2"><h2 className="font-heading text-2xl">Competition invitations</h2>{invites.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4"><div><p className="font-black">{i.tournament}</p><p className="text-xs text-muted-foreground">wants you on its referee list</p></div>
          <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => invite(i, true)} className="rounded-xl bg-primary px-4 py-2 text-sm font-black text-black">Accept</button><button type="button" disabled={busy} onClick={() => invite(i, false)} className="rounded-xl border border-border px-4 py-2 text-sm font-bold">Decline</button></div></div>))}</section>}

      {pending.length > 0 && <section className="space-y-3"><h2 className="font-heading text-2xl">Waiting for your reply ({pending.length})</h2><div className="grid gap-3 md:grid-cols-2">{pending.map((a) => <AssignmentCard key={a.id} a={a} onRespond={respond} busy={busy} />)}</div></section>}
      {reportsDue.length > 0 && <section className="space-y-3"><h2 className="flex items-center gap-2 font-heading text-2xl"><ClipboardList className="h-5 w-5 text-amber-300" />Reports due ({reportsDue.length})</h2><div className="grid gap-3 md:grid-cols-2">{reportsDue.map((a) => <AssignmentCard key={a.id} a={a} onRespond={respond} busy={busy} />)}</div></section>}
      <section className="space-y-3"><h2 className="flex items-center gap-2 font-heading text-2xl"><CalendarDays className="h-5 w-5 text-primary" />Upcoming</h2>{upcoming.length ? <div className="grid gap-3 md:grid-cols-2">{upcoming.map((a) => <AssignmentCard key={a.id} a={a} onRespond={respond} busy={busy} />)}</div> : <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No upcoming matches. Organisers add you from their competition's Referees tab.</p>}</section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <p className="text-xs font-black uppercase tracking-[.18em] text-primary">My record</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{stats.map(([l, v]) => <div key={l} className="rounded-xl border border-border/60 p-3"><p className="font-heading text-3xl">{v ?? 0}</p><p className="text-xs text-muted-foreground">{l}</p></div>)}</div>
        <p className="mt-3 text-[11px] text-muted-foreground">Counted from completed matches you officiated. Cards and penalties count matches where you were the referee. Confirmed matches outside SKOR count too. The SKOR rating combines assessor marks (weighted most), organiser ratings, matches, finals and accepted reports.</p>
        {pools.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Referee lists: {pools.map((i) => i.tournament).join(" · ")}</p>}
      </section>
      <section className="space-y-3"><h2 className="font-heading text-2xl">History</h2>{history.length ? <div className="grid gap-3 md:grid-cols-2">{history.map((a) => <AssignmentCard key={a.id} a={a} onRespond={respond} busy={busy} />)}</div> : <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Completed matches appear here after full time.</p>}</section>
    </div>
  );
}
