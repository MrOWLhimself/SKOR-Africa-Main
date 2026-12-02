import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, ClipboardCheck, FileText, Loader2, Mail, Plus, Search, Star, Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import {
  OFFICIAL_ROLES, RIGHTS, STATUS_LABEL, addToPool, assignOfficial, fmtDate, loadFixtureCrews, loadPool, loadReviews, rateOfficial, removeFromPool, roleLabel, saveRefSettings, searchReferees, unassignOfficial,
} from "@/lib/refereeService";

const TABS = [["crews", "Fixtures & crews"], ["pool", "Referee list"], ["reviews", "Reports & ratings"], ["settings", "Settings"]];
const pill = (s) => ({ pending: "bg-amber-400/15 text-amber-300", accepted: "bg-primary/15 text-primary", active: "bg-primary/15 text-primary", completed: "bg-white/10", declined: "bg-red-500/15 text-red-300", invited: "bg-amber-400/15 text-amber-300" }[s] || "bg-white/10");

function PoolTab({ tournamentId, pool, refresh }) {
  const [q, setQ] = useState(""), [res, setRes] = useState([]), [busy, setBusy] = useState(""), [inv, setInv] = useState({ email: "", name: "", phone: "" });
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return undefined; }
    const t = setTimeout(() => searchReferees(q, tournamentId).then(setRes).catch(() => setRes([])), 300);
    return () => clearTimeout(t);
  }, [q, tournamentId]);
  const add = async (args, key) => { setBusy(key); try { await addToPool(tournamentId, args); toast.success("Invitation sent"); setQ(""); setInv({ email: "", name: "", phone: "" }); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); } };
  const remove = async (id) => { if (!window.confirm("Remove from this competition's referee list? Existing assignments stay.")) return; try { await removeFromPool(id); refresh(); } catch (e) { toast.error(e.message); } };
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <section className="rounded-2xl border border-border bg-card p-4">
        <h3 className="font-heading text-2xl">Referee list ({pool.length})</h3>
        <p className="text-xs text-muted-foreground">Referees on the list are the first choices when you assign crews. They accept the invitation on their dashboard.</p>
        <div className="mt-3 divide-y divide-border/50">
          {pool.map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-2.5">
              {r.photo_url ? <img src={r.photo_url} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-full bg-primary/15 text-sm font-black text-primary">{String(r.name || "?").slice(0, 2).toUpperCase()}</span>}
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{r.referee_profile_id ? <Link to={`/referee/${r.referee_profile_id}`} className="hover:text-primary">{r.name}</Link> : r.name} <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${pill(r.status)}`}>{STATUS_LABEL[r.status] || r.status}</span></p>
                <p className="truncate text-xs text-muted-foreground">{[r.badge_level, r.association, r.email && !r.referee_profile_id ? `${r.email} · no SKOR profile yet` : null].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="hidden text-right text-xs text-muted-foreground sm:block"><p>{r.matches_here} here · {r.matches_total} total</p>{r.skor_rating != null && <p>SKOR {Number(r.skor_rating).toFixed(2)}</p>}</div>
              <button type="button" onClick={() => remove(r.id)} className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted-foreground hover:text-red-300" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          {!pool.length && <p className="py-6 text-center text-sm text-muted-foreground">No referees yet. Find them on SKOR or invite by email.</p>}
        </div>
      </section>
      <aside className="space-y-4">
        <section className="rounded-2xl border border-border bg-card p-4">
          <h3 className="flex items-center gap-2 font-bold"><Search className="h-4 w-4" />Find a referee on SKOR</h3>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or phone" className="mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" />
          <div className="mt-2 space-y-1">{res.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-border/60 p-2 text-sm">
              <span className="min-w-0"><b className="block truncate">{r.full_name}</b><span className="block truncate text-xs text-muted-foreground">{[r.badge_level, r.association, r.city, `${r.matches} matches`].filter(Boolean).join(" · ")}</span></span>
              {r.in_pool ? <span className="text-xs text-primary">On list</span> : <button type="button" disabled={!!busy} onClick={() => add({ profileId: r.id }, r.id)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-black text-black">{busy === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}Add</button>}
            </div>))}
          </div>
        </section>
        <section className="space-y-2 rounded-2xl border border-border bg-card p-4">
          <h3 className="flex items-center gap-2 font-bold"><Mail className="h-4 w-4" />Invite by email</h3>
          <p className="text-xs text-muted-foreground">For referees not on SKOR yet. They get an email to create a free profile; it links to your competition automatically.</p>
          <input value={inv.name} onChange={(e) => setInv({ ...inv, name: e.target.value })} placeholder="Full name" className="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm" />
          <input value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} placeholder="Email" type="email" className="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm" />
          <input value={inv.phone} onChange={(e) => setInv({ ...inv, phone: e.target.value })} placeholder="Phone (optional)" className="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm" />
          <button type="button" disabled={!!busy || !inv.email} onClick={() => add({ email: inv.email, name: inv.name, phone: inv.phone }, "email")} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-black text-black disabled:opacity-50">{busy === "email" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}Send invitation</button>
        </section>
      </aside>
    </div>
  );
}

function CrewEditor({ fixture, pool, onDone }) {
  const [busy, setBusy] = useState(""), [pick, setPick] = useState({});
  const current = (role) => (fixture.crew || []).find((c) => c.role === role || (role === "referee" && c.role === "centre_referee"));
  const options = pool.filter((r) => r.referee_profile_id && r.status !== "declined");
  const assign = async (role) => {
    const v = pick[role] || "";
    if (!v) return toast.error("Choose a referee or type an email");
    if (!v.includes("@") && !options.some((o) => o.referee_profile_id === v)) return toast.error("Choose someone from your referee list, or type their email");
    setBusy(role);
    try {
      const r = await assignOfficial(fixture.id, role, v.includes("@") ? { email: v } : { profileId: v });
      toast.success(r.status === "pending" ? "Assigned. Waiting for the official to accept." : "Assigned and confirmed");
      setPick((x) => ({ ...x, [role]: "" })); onDone();
    } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const remove = async (c) => { if (!window.confirm(`Remove ${c.name} as ${roleLabel(c.role)}?`)) return; setBusy(c.role); try { await unassignOfficial(c.id); onDone(); } catch (e) { toast.error(e.message); } finally { setBusy(""); } };
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {OFFICIAL_ROLES.map(([role, label]) => {
        const c = current(role);
        return (
          <div key={role} className="rounded-xl border border-border/70 p-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</p>
            {c && c.status !== "declined" ? (
              <div className="mt-1 flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate"><b>{c.name}</b> <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${pill(c.status)}`}>{STATUS_LABEL[c.status] || c.status}</span></span>
                <button type="button" disabled={!!busy} onClick={() => remove(c)} className="grid h-8 w-8 place-items-center rounded-lg border border-border" aria-label="Remove"><X className="h-4 w-4" /></button></div>
            ) : (
              <div className="mt-1 flex gap-1">
                {c?.status === "declined" && <span className="self-center text-[10px] text-red-300">{c.name} declined</span>}
                <input list={`pool-${fixture.id}`} value={pick[role] ? (options.find((o) => o.referee_profile_id === pick[role])?.name || pick[role]) : ""} onChange={(e) => { const o = options.find((x) => x.name === e.target.value); setPick((x) => ({ ...x, [role]: o ? o.referee_profile_id : e.target.value })); }}
                  placeholder="Referee list or email" className="min-h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-sm" />
                <button type="button" disabled={!!busy} onClick={() => assign(role)} className="min-h-9 rounded-lg bg-primary px-3 text-xs font-black text-black">{busy === role ? <Loader2 className="h-3 w-3 animate-spin" /> : "Assign"}</button>
              </div>
            )}
          </div>
        );
      })}
      <datalist id={`pool-${fixture.id}`}>{options.map((o) => <option key={o.referee_profile_id} value={o.name} />)}</datalist>
    </div>
  );
}

function CrewsTab({ tournamentId, pool }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(null), [filter, setFilter] = useState("upcoming");
  const { data: fixtures = [], isLoading } = useQuery({ queryKey: ["ref-crews", tournamentId], queryFn: () => loadFixtureCrews(tournamentId) });
  const shown = useMemo(() => fixtures.filter((f) => {
    const done = String(f.status || "").toLowerCase() === "completed";
    if (filter === "upcoming") return !done; if (filter === "unassigned") return !done && !(f.crew || []).some((c) => ["referee", "centre_referee"].includes(c.role) && c.status !== "declined"); if (filter === "completed") return done; return true;
  }), [fixtures, filter]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["ref-crews", tournamentId] });
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">{[["upcoming", "Upcoming"], ["unassigned", "No referee yet"], ["completed", "Completed"], ["all", "All"]].map(([k, l]) => <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full border px-3 py-1.5 text-sm font-bold ${filter === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>
      {!pool.some((p) => p.referee_profile_id) && <p className="rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-xs text-amber-200">Your referee list is empty. Add referees in the Referee list tab, or type an official's email directly in a crew slot.</p>}
      {shown.map((f) => {
        const ref = (f.crew || []).find((c) => ["referee", "centre_referee"].includes(c.role));
        return (
          <article key={f.id} className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0"><p className="font-black">{f.home} {String(f.status).toLowerCase() === "completed" ? `${f.home_score ?? 0}–${f.away_score ?? 0}` : "vs"} {f.away}</p><p className="text-xs text-muted-foreground">{fmtDate(f.date, f.time)}{f.venue ? ` · ${f.venue}` : ""}{f.round ? ` · ${f.round}` : ""}</p></div>
              <div className="flex items-center gap-2 text-xs">
                <span className={`rounded-full px-2 py-1 font-black ${ref && ref.status !== "declined" ? pill(ref.status) : "bg-red-500/15 text-red-300"}`}>{ref && ref.status !== "declined" ? `Ref: ${ref.name}` : "No referee"}</span>
                <span className="text-muted-foreground">{(f.crew || []).filter((c) => c.status !== "declined").length}/6 officials</span>
                {f.report && <Link to={`/referee/report/${encodeURIComponent(f.id)}`} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-1 font-bold"><FileText className="h-3 w-3" />Report: {f.report.status}</Link>}
                <button type="button" onClick={() => setOpen(open === f.id ? null : f.id)} className="rounded-xl border border-border px-3 py-1.5 font-bold">{open === f.id ? "Close" : "Edit crew"}</button>
              </div>
            </div>
            {open === f.id && <CrewEditor fixture={f} pool={pool} onDone={refresh} />}
          </article>
        );
      })}
      {!shown.length && <p className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">No fixtures in this view.</p>}
    </div>
  );
}

function RateForm({ match, official, onDone }) {
  const prev = official.my_rating || {};
  const [s, setS] = useState({ match_control: prev.match_control ?? 7, consistency: prev.consistency ?? 7, communication: prev.communication ?? 7, reporting: prev.reporting ?? 7, professionalism: prev.professionalism ?? 7, notes: prev.notes || "" });
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await rateOfficial(match.match_id, official.referee_profile_id, s); toast.success(`Rated ${official.name}`); onDone(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  return (
    <div className="mt-2 grid gap-2 rounded-xl border border-border/70 p-3 sm:grid-cols-5">
      {[["match_control", "Control"], ["consistency", "Consistency"], ["communication", "Communication"], ["reporting", "Reporting"], ["professionalism", "Professionalism"]].map(([k, l]) => (
        <label key={k} className="text-[11px] font-bold">{l} <b className="text-primary">{s[k]}</b><input type="range" min={1} max={10} value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} className="w-full accent-[#BFFE00]" /></label>
      ))}
      <input value={s.notes} onChange={(e) => setS({ ...s, notes: e.target.value })} placeholder="Private note (optional)" className="min-h-9 rounded-lg border border-border bg-background px-2 text-sm sm:col-span-4" />
      <button type="button" disabled={busy} onClick={save} className="min-h-9 rounded-lg bg-primary text-xs font-black text-black">{busy ? "Saving…" : "Save rating"}</button>
    </div>
  );
}

function ReviewsTab({ tournamentId, settings }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState("");
  const { data: rows = [], isLoading } = useQuery({ queryKey: ["ref-reviews", tournamentId], queryFn: () => loadReviews(tournamentId) });
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  if (!rows.length) return <p className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">Completed matches with officials appear here for report review and rating.</p>;
  const refresh = () => qc.invalidateQueries({ queryKey: ["ref-reviews", tournamentId] });
  return (
    <div className="space-y-3">
      {rows.map((m) => (
        <article key={m.match_id} className="rounded-2xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><p className="font-black">{m.home} {m.home_score ?? 0}–{m.away_score ?? 0} {m.away}</p><p className="text-xs text-muted-foreground">{fmtDate(m.date)}</p></div>
            <Link to={`/referee/report/${encodeURIComponent(m.match_id)}`} className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black ${m.report?.status === "submitted" ? "bg-primary text-black" : "border border-border"}`}><FileText className="h-3.5 w-3.5" />{m.report ? (m.report.status === "submitted" ? "Review report" : `Report: ${m.report.status === "verified" ? "accepted" : m.report.status}`) : "No report yet"}</Link>
          </div>
          {(m.has_commissioner || m.commissioner_report || m.has_assessor) && <div className="mt-2 flex flex-wrap gap-2">
            {(m.has_commissioner || m.commissioner_report) && <Link to={`/referee/commissioner/${encodeURIComponent(m.match_id)}`} className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black ${m.commissioner_report?.status === "submitted" ? "bg-primary text-black" : "border border-border"}`}><ClipboardCheck className="h-3.5 w-3.5" />{m.commissioner_report ? (m.commissioner_report.status === "submitted" ? "Review commissioner report" : `Commissioner: ${m.commissioner_report.status === "verified" ? "accepted" : m.commissioner_report.status}`) : "Commissioner report pending"}{m.commissioner_report?.recommendation && m.commissioner_report.recommendation !== "no_action" ? ` · ${m.commissioner_report.recommendation}` : ""}</Link>}
            {m.has_assessor && <Link to={`/referee/assess/${encodeURIComponent(m.match_id)}`} className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-1.5 text-xs font-black"><Award className="h-3.5 w-3.5" />Assessments ({m.assessments || 0})</Link>}
          </div>}
          {settings.ratings_enabled && <div className="mt-2 space-y-1">{(m.officials || []).filter((o) => o.referee_profile_id).map((o) => (
            <div key={o.referee_profile_id}>
              <div className="flex items-center justify-between gap-2 text-sm"><span>{o.name} <span className="text-xs text-muted-foreground">· {roleLabel(o.role)}</span></span>
                <button type="button" onClick={() => setOpen(open === `${m.match_id}-${o.referee_profile_id}` ? "" : `${m.match_id}-${o.referee_profile_id}`)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-bold"><Star className="h-3.5 w-3.5 text-primary" />{o.my_rating ? `Rated ${Number(o.my_rating.overall).toFixed(1)}` : "Rate"}</button></div>
              {open === `${m.match_id}-${o.referee_profile_id}` && <RateForm match={m} official={o} onDone={() => { setOpen(""); refresh(); }} />}
            </div>))}</div>}
        </article>
      ))}
    </div>
  );
}

function SettingsTab({ tournamentId, settings, refresh }) {
  const [s, setS] = useState(settings), [busy, setBusy] = useState(false);
  useEffect(() => setS(settings), [settings]);
  const save = async () => { setBusy(true); try { await saveRefSettings(tournamentId, s); toast.success("Referee settings saved"); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  return (
    <div className="max-w-3xl space-y-4">
      <section className="space-y-2 rounded-2xl border border-border bg-card p-4">
        <h3 className="font-heading text-2xl">What the referee can record on match day</h3>
        {RIGHTS.map(([k, l, d]) => <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${s.match_rights === k ? "border-primary bg-primary/5" : "border-border"}`}><input type="radio" name="rights" checked={s.match_rights === k} onChange={() => setS({ ...s, match_rights: k })} className="mt-1" /><span><b className="text-sm">{l}</b><span className="block text-xs text-muted-foreground">{d}</span></span></label>)}
        <p className="text-xs text-muted-foreground">Applies to the referee and match commissioner after they accept. Everything they record goes into the same match record as the Match Desk and is logged.</p>
      </section>
      <section className="space-y-2 rounded-2xl border border-border bg-card p-4">
        {[["require_acceptance", "Officials accept or decline each assignment", "Off: assignments are confirmed immediately."], ["reports_required", "Referee report after every match", "The referee is reminded on their dashboard until the report is submitted."],
          ["ratings_enabled", "Rate officials after each match", "Ratings feed each official's SKOR rating and the public rankings."], ["show_crew_publicly", "Show match officials on the public match page", ""]].map(([k, l, d]) => (
          <label key={k} className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-border p-3"><span><b className="text-sm">{l}</b>{d && <span className="block text-xs text-muted-foreground">{d}</span>}</span><input type="checkbox" checked={!!s[k]} onChange={(e) => setS({ ...s, [k]: e.target.checked })} className="mt-1 h-5 w-5 accent-[#BFFE00]" /></label>
        ))}
      </section>
      <button type="button" disabled={busy} onClick={save} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-6 font-black text-black">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save settings</button>
    </div>
  );
}

/** Referees & officials for one tournament/edition: referee list, crews per fixture, reports, ratings and match-day rights. */
export default function RefereeAdminPanel({ tournamentId }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState("crews");
  const { data, isLoading, error } = useQuery({ queryKey: ["ref-pool", tournamentId], enabled: !!tournamentId, queryFn: () => loadPool(tournamentId) });
  if (!tournamentId) return <p className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">Create a tournament or season first.</p>;
  if (isLoading) return <div className="grid place-items-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error) return <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">{error.message}</p>;
  const refresh = () => qc.invalidateQueries({ queryKey: ["ref-pool", tournamentId] });
  const pool = data?.pool || [], settings = data?.settings || {};
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-black uppercase tracking-[.25em] text-primary">Referees & officials</p>
        <h2 className="font-heading text-3xl">Match officials</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Build your referee list, assign a crew to every fixture, review referee reports and rate officials. Officials get an email and a dashboard notice for every assignment. Match-day recording rights: <b className="text-foreground">{RIGHTS.find(([k]) => k === settings.match_rights)?.[1] || "View only"}</b>.</p>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">{TABS.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold ${tab === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground"}`}>{l}{k === "pool" ? ` (${pool.length})` : ""}</button>)}</div>
      {tab === "pool" && <PoolTab tournamentId={tournamentId} pool={pool} refresh={refresh} />}
      {tab === "crews" && <CrewsTab tournamentId={tournamentId} pool={pool} />}
      {tab === "reviews" && <ReviewsTab tournamentId={tournamentId} settings={settings} />}
      {tab === "settings" && <SettingsTab tournamentId={tournamentId} settings={settings} refresh={refresh} />}
    </div>
  );
}
