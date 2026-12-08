import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, ClipboardList, ExternalLink, Loader2, Pencil, Search, ShieldAlert, Telescope, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { COACH_ROLES, availabilityCounts, coachDashboard, coachSquad, countdown, endTeamLink, kickoffAt, requestTeam, roleLabel, saveCoachProfile, searchTeams } from "@/lib/coach";

import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";

const LINEUP = { MISSING: ["Not submitted", "bg-red-500/15 text-red-300"], DRAFT: ["Draft", "bg-amber-500/15 text-amber-300"], SUBMITTED: ["Waiting for approval", "bg-primary/20 text-primary"],
  CHANGES_REQUESTED: ["Changes asked", "bg-amber-500/15 text-amber-300"], APPROVED: ["Approved", "bg-emerald-500/15 text-emerald-300"], LOCKED: ["Locked", "bg-emerald-500/15 text-emerald-300"] };
const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Date TBC");
const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
const btn = "inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-bold hover:border-primary";

/** Coach home: profile, teams (with approval status), next fixtures with lineup status, scout reports. */
export default function CoachHub() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["coach-dashboard"], queryFn: coachDashboard });
  const [editing, setEditing] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["coach-dashboard"] });
    qc.invalidateQueries({ queryKey: ["coach-cv"] });
  };
  if (isLoading) return <Shell><Loader2 className="h-6 w-6 animate-spin text-primary" /></Shell>;
  if (error) return <Shell><p className="text-sm text-red-400">{error.message}</p></Shell>;
  const p = data?.profile;
  if (!p || editing) return <Shell><ProfileForm profile={p} onDone={() => { setEditing(false); refresh(); }} onCancel={p ? () => setEditing(false) : null} /></Shell>;
  const teams = data.teams || [];
  return (
    <Shell>
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-secondary text-xl font-black text-primary">{p.photo_url ? <img src={p.photo_url} alt="" className="h-full w-full object-cover" /> : (p.display_name || "?")[0]}</div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-black uppercase tracking-[.2em] text-primary">Coach</p>
          <h1 className="truncate font-heading text-2xl">{p.display_name}</h1>
          <p className="text-xs text-muted-foreground">{[p.license_level && `Licence: ${p.license_level}`, p.years_experience ? `${p.years_experience} yrs experience` : null, p.preferred_formation && `Plays ${p.preferred_formation}`].filter(Boolean).join(" · ") || "Add your licence and experience"}</p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button type="button" onClick={() => setEditing(true)} className={btn}><Pencil className="h-3.5 w-3.5" />Edit</button>
          <Link to={`/coach/${encodeURIComponent(p.slug || p.id)}`} className={btn}><ExternalLink className="h-3.5 w-3.5" />My coach CV</Link>
        </div>
      </section>

      {teams.length === 0 && <p className="rounded-2xl border border-primary/25 bg-primary/5 p-4 text-sm">Join the team you coach. The team manager or competition organiser approves it, then you can submit lineups and see scout reports for your matches.</p>}
      {teams.map((t) => <TeamCard key={t.link_id} t={t} onChanged={refresh} />)}
      <JoinTeam onJoined={refresh} />
    </Shell>
  );
}

function TeamCard({ t, onChanged }) {
  const approved = t.status === "approved";
  const { data: squad } = useQuery({ queryKey: ["coach-squad", t.team_id], queryFn: () => coachSquad(t.team_id), enabled: approved, staleTime: 60_000, retry: false });
  const leave = async () => { if (!window.confirm(t.status === "pending" ? "Cancel this request?" : `Leave ${t.team}?`)) return; try { await endTeamLink(t.link_id); onChanged(); } catch (e) { toast.error(e.message); } };
  const next = (t.next || [])[0];
  const kick = next ? kickoffAt(next.date, next.time) : null;
  const lineupIn = next && !["MISSING", "DRAFT", "CHANGES_REQUESTED"].includes(next.lineup);
  const counts = availabilityCounts(squad?.players || []);
  const weekAgo = Date.now() - 7 * 86400000;
  const markedThisWeek = (squad?.players || []).some((p) => p.updated_at && Date.parse(p.updated_at) > weekAgo);
  const form = squad?.season?.form || [];
  const toReport = form.find((f) => !f.reported);
  const squadUrl = `/coach/squad?team=${encodeURIComponent(t.team_id)}${next ? `&match=${encodeURIComponent(next.match_id)}` : ""}`;
  const position = t.position ? `${t.position}${["th", "st", "nd", "rd"][(t.position % 100 > 10 && t.position % 100 < 14) ? 0 : Math.min(t.position % 10, 4) % 4] || "th"} in the table` : null;
  const [label, cls] = next ? (LINEUP[next.lineup] || [String(next.lineup).toLowerCase(), "bg-white/10 text-muted-foreground"]) : [];
  const tasks = next ? [
    { done: markedThisWeek, text: "Mark who's available", to: squadUrl, cta: "Squad" },
    { done: lineupIn, text: next.lineup === "CHANGES_REQUESTED" ? "Fix the lineup (organiser asked for changes)" : "Pick and submit the lineup", to: `/squad?match=${encodeURIComponent(next.match_id)}&team=${encodeURIComponent(t.team_id)}`, cta: lineupIn ? "View" : "Pick" },
    ...(next.opponent_id ? [{ done: false, text: "Read the opponent report", to: `/coach/report?match=${encodeURIComponent(next.match_id)}&team=${encodeURIComponent(t.team_id)}`, cta: "Open" }] : []),
  ] : [];
  if (toReport) tasks.push({ done: false, text: `Rate players and add notes: ${toReport.res} ${toReport.gf}-${toReport.ga} v ${toReport.vs}`, to: `/coach/match-report?match=${encodeURIComponent(toReport.match_id)}&team=${encodeURIComponent(t.team_id)}`, cta: "Write" });

  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
        <div className="min-w-0 flex-1"><h2 className="truncate font-bold">{t.team}</h2><p className="truncate text-xs text-muted-foreground">{[roleLabel(t.role), t.tournament, position].filter(Boolean).join(" · ")}</p></div>
        {t.status === "pending" && <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-black text-amber-300">Waiting for approval</span>}
        <button type="button" onClick={leave} className="min-h-9 text-xs text-muted-foreground underline">{t.status === "pending" ? "Cancel" : "Leave"}</button>
      </div>
      {t.status === "pending" && <p className="px-4 pb-4 pt-2 text-sm text-muted-foreground">The club manager or competition organiser needs to approve you. You'll get a notification.</p>}
      {approved && <div className="space-y-3 p-4">
        {next ? (
          <div className="rounded-2xl border border-primary/25 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(191,254,0,.12),transparent_60%)] p-4">
            <p className="text-[11px] font-black uppercase tracking-[.18em] text-primary">Next match{next.round ? ` · ${next.round}` : ""}</p>
            <p className="mt-2 font-heading text-3xl leading-none">{next.home ? "v" : "at"} {next.opponent || "opponent to be decided"}</p>
            <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{day(next.date)}{next.time ? ` · ${next.time}` : ""}{next.venue ? ` · ${next.venue}` : ""}</span></p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {kick?.timed && <span className="rounded-full bg-black/30 px-3 py-1 text-xs font-black">Kick-off {countdown(kick.at)}</span>}
              <span className={`rounded-full px-3 py-1 text-xs font-black ${cls}`}>Lineup: {label}</span>
            </div>
            {!lineupIn && <p className="mt-2 text-xs text-amber-300">Submit the lineup before kick-off. You'll get a reminder the day before and 3 hours before.</p>}
          </div>
        ) : <p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">No upcoming fixtures.</p>}

        {squad && <Link to={squadUrl} className="grid grid-cols-4 gap-2" aria-label="Squad availability">
          {[["Fit", counts.available, "text-primary"], ["Doubtful", counts.doubtful, "text-amber-300"], ["Injured / away", counts.out, "text-red-300"], ["Suspended", counts.suspended, "text-muted-foreground"]].map(([l, n, c]) => (
            <span key={l} className="rounded-2xl border border-border bg-background/40 p-2.5 text-center"><b className={`block font-heading text-2xl leading-none ${c}`}>{n}</b><span className="mt-1 block text-[10px] font-bold text-muted-foreground">{l}</span></span>
          ))}
        </Link>}

        {!!tasks.length && <div className="rounded-2xl border border-border p-3">
          <p className="px-1 text-[11px] font-black uppercase tracking-[.18em] text-muted-foreground">This week</p>
          {tasks.map((k) => (
            <Link key={k.text} to={k.to} className="flex min-h-12 items-center gap-3 border-t border-border/60 px-1 first-of-type:border-t-0">
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 ${k.done ? "border-primary bg-primary text-primary-foreground" : "border-white/25"}`}>{k.done && <Check className="h-3.5 w-3.5" />}</span>
              <span className={`min-w-0 flex-1 text-sm ${k.done ? "text-muted-foreground" : ""}`}>{k.text}</span>
              <span className="shrink-0 text-xs font-black text-primary">{k.cta} →</span>
            </Link>
          ))}
        </div>}

        {!!form.length && <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-black uppercase tracking-[.18em] text-muted-foreground">Form</span>
          {[...form].reverse().map((f) => <Link key={f.match_id} to={`/coach/match-report?match=${encodeURIComponent(f.match_id)}&team=${encodeURIComponent(t.team_id)}`} title={`${f.gf}-${f.ga} v ${f.vs}`} className={`grid h-8 w-8 place-items-center rounded-lg text-xs font-black ${f.res === "W" ? "bg-primary text-primary-foreground" : f.res === "D" ? "bg-white/15" : "bg-red-500/70 text-white"}`}>{f.res}</Link>)}
          {squad?.season && <span className="ml-auto text-xs text-muted-foreground">P{squad.season.p} W{squad.season.w} D{squad.season.d} L{squad.season.l} · {squad.season.clean_sheets} clean sheet{squad.season.clean_sheets === 1 ? "" : "s"}</span>}
        </div>}

        {(t.next || []).length > 1 && <details className="rounded-2xl border border-border p-3 text-sm"><summary className="cursor-pointer text-xs font-bold text-muted-foreground">Later fixtures</summary>
          {(t.next || []).slice(1).map((m) => <p key={m.match_id} className="mt-2 flex flex-wrap gap-x-2"><b>{day(m.date)}{m.time ? ` · ${m.time}` : ""}</b><span>{m.home ? "v" : "at"} {m.opponent || "TBC"}</span><Link className="text-primary" to={`/squad?match=${encodeURIComponent(m.match_id)}&team=${encodeURIComponent(t.team_id)}`}>Lineup</Link></p>)}
        </details>}

        <div className="flex flex-wrap gap-2">
          <Link to={squadUrl} className={btn}><Users className="h-3.5 w-3.5" />Squad</Link>
          {next && <Link to={`/squad?match=${encodeURIComponent(next.match_id)}&team=${encodeURIComponent(t.team_id)}`} className={btn}><ClipboardList className="h-3.5 w-3.5" />Lineup</Link>}
          {next?.opponent_id && <Link to={`/coach/report?match=${encodeURIComponent(next.match_id)}&team=${encodeURIComponent(t.team_id)}`} className={btn}><Telescope className="h-3.5 w-3.5" />Scout report</Link>}
          {t.suspended > 0 && <span className="inline-flex items-center gap-1 rounded-xl bg-red-500/15 px-3 text-xs font-black text-red-300"><ShieldAlert className="h-3.5 w-3.5" />{t.suspended} suspended</span>}
        </div>
      </div>}
    </section>
  );
}

function JoinTeam({ onJoined }) {
  const [q, setQ] = useState(""); const [role, setRole] = useState("head_coach"); const [busy, setBusy] = useState(null);
  const { data: results = [], isFetching } = useQuery({ queryKey: ["coach-team-search", q], queryFn: () => searchTeams(q), enabled: q.trim().length >= 2 });
  const join = async (team) => {
    setBusy(team.id);
    try { const r = await requestTeam(team.id, role); toast.success(r.status === "approved" ? `You are now ${roleLabel(role).toLowerCase()} of ${team.name}` : "Request sent to the team manager"); setQ(""); onJoined(); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="flex items-center gap-2 font-bold"><UserPlus className="h-4 w-4 text-primary" />Join a team</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
        <label className="relative block"><Search className="absolute left-3 top-[1.15rem] h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Team name" className={`${input} pl-9`} aria-label="Search teams" /></label>
        <select value={role} onChange={(e) => setRole(e.target.value)} className={input} aria-label="Your role">{COACH_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {isFetching && <Loader2 className="mt-3 h-4 w-4 animate-spin text-primary" />}
      <div className="mt-2 divide-y divide-border/60">{results.map((t) => (
        <div key={t.id} className="flex items-center gap-3 py-2 text-sm">
          <div className="min-w-0 flex-1"><p className="truncate font-bold">{t.name}</p><p className="truncate text-xs text-muted-foreground">{t.tournament}</p></div>
          <button type="button" disabled={busy === t.id} onClick={() => join(t)} className="min-h-10 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-60">Ask to join</button>
        </div>))}
        {q.trim().length >= 2 && !isFetching && results.length === 0 && <p className="py-2 text-sm text-muted-foreground">No team found in a current competition.</p>}
      </div>
    </section>
  );
}

function ProfileForm({ profile, onDone, onCancel }) {
  const p = profile || {};
  const [f, setF] = useState({ display_name: p.display_name || "", license_level: p.license_level || "", years_experience: p.years_experience ?? "", preferred_formation: p.preferred_formation || "",
    association: p.association || "", state: p.state || "", specialties: p.specialties || "", bio: p.bio || "", photo_url: p.photo_url || "", is_public: p.is_public ?? true });
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const { data: playerPhoto } = useQuery({
    queryKey: ["coach-existing-player-photo", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("player_profiles").select("photo_url")
        .eq("user_id", user.id).not("photo_url", "is", null).neq("photo_url", "")
        .order("updated_at", { ascending: false }).order("id").limit(1).maybeSingle();
      if (error) throw error;
      return data?.photo_url || "";
    },
  });
  useEffect(() => {
    if (!photoFile) { setPhotoPreview(""); return; }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      let photoUrl = f.photo_url;
      if (photoFile) {
        const { file_url } = await skor.integrations.Core.UploadFile({ file: photoFile });
        if (!file_url) throw new Error("Photo upload failed");
        photoUrl = file_url;
        set("photo_url", file_url);
        setPhotoFile(null);
      }
      await saveCoachProfile({ ...f, photo_url: photoUrl });
      toast.success("Coach profile saved");
      onDone();
    } catch (err) {
      toast.error(err.message || "Could not save coach profile");
    } finally {
      setBusy(false);
    }
  };
  const changePhoto = (url) => {
    setPhotoFile(null);
    set("photo_url", url);
  };
  const checkPhoto = async (source) => {
    const image = new Image();
    image.src = source;
    try {
      await image.decode();
      return true;
    } catch {
      toast.error("This photo format could not be opened. Choose a JPG, PNG or WebP.");
      return false;
    }
  };
  const choosePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const source = URL.createObjectURL(file);
    setBusy(true);
    try {
      if (await checkPhoto(source)) setPhotoFile(file);
    } finally {
      URL.revokeObjectURL(source);
      setBusy(false);
    }
  };
  const usePlayerPhoto = async () => {
    setBusy(true);
    try {
      if (await checkPhoto(playerPhoto)) changePhoto(playerPhoto);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <p className="text-xs font-black uppercase tracking-[.2em] text-primary">Coach profile</p>
      <h1 className="font-heading text-2xl">{profile ? "Edit your coach profile" : "Set up your coach account"}</h1>
      {!profile && <p className="text-sm text-muted-foreground">Your coach CV is built from the matches your teams play on SKOR. Add your details once.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-secondary text-xl font-black text-primary">
          {photoPreview || f.photo_url ? <img src={photoPreview || f.photo_url} alt="Coach photo preview" className="h-full w-full object-cover" /> : (f.display_name || "?")[0]}
        </div>
        <div className="min-w-0 space-y-2 text-sm">
          <label className="block font-bold">Profile photo
            <input type="file" accept="image/*" disabled={busy} className="mt-1 block max-w-full text-xs" onChange={choosePhoto} />
          </label>
          {playerPhoto && <button type="button" disabled={busy} className={btn} onClick={usePlayerPhoto}>Use my player photo</button>}
          {(f.photo_url || photoFile) && <button type="button" disabled={busy} className="ml-2 underline" onClick={() => changePhoto("")}>Remove photo</button>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold">Full name<input required value={f.display_name} onChange={(e) => set("display_name", e.target.value)} className={input} /></label>
        <label className="text-sm font-bold">Coaching licence<input value={f.license_level} onChange={(e) => set("license_level", e.target.value)} placeholder="e.g. CAF D, NFF Grade 2" className={input} /></label>
        <label className="text-sm font-bold">Years coaching<input type="number" min="0" max="60" value={f.years_experience} onChange={(e) => set("years_experience", e.target.value)} className={input} /></label>
        <label className="text-sm font-bold">Preferred formation<input value={f.preferred_formation} onChange={(e) => set("preferred_formation", e.target.value)} placeholder="e.g. 4-3-3" className={input} /></label>
        <label className="text-sm font-bold">Association or school<input value={f.association} onChange={(e) => set("association", e.target.value)} className={input} /></label>
        <label className="text-sm font-bold">State<input value={f.state} onChange={(e) => set("state", e.target.value)} className={input} /></label>
      </div>
      <label className="block text-sm font-bold">Strengths<input value={f.specialties} onChange={(e) => set("specialties", e.target.value)} placeholder="e.g. youth development, pressing, set pieces" className={input} /></label>
      <label className="block text-sm font-bold">About you<textarea value={f.bio} onChange={(e) => set("bio", e.target.value)} rows={3} className={`${input} py-2`} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.is_public} onChange={(e) => set("is_public", e.target.checked)} className="h-5 w-5 accent-primary" />Show my coach CV publicly</label>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
        {onCancel && <button type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-xl border border-border px-4 text-sm font-bold">Cancel</button>}
      </div>
    </form>
  );
}

function Shell({ children }) { return <main className="mx-auto max-w-3xl space-y-3 px-4 py-6 pb-28">{children}</main>; }
