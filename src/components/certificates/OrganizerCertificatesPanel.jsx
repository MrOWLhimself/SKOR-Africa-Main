import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, BellRing, CheckCircle2, ExternalLink, Gift, Loader2, Lock, PenLine, Search, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import {
  KIND_LABEL, certOverview, certStaffOverview, cleanSignature, issueCertificates, issueStaffCertificates, listIssued, notePreview,
  printEarnings, remindHeld, revokeCertificate, saveTemplate, uploadTemplateFile,
} from "@/lib/certificates";
import { ScaledCertificate } from "@/components/certificates/CertificateArt";

const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50";
const AWARDS = ["top_scorer", "best_player", "best_goalkeeper", "best_young_player", "fair_play", "champion", "runner_up", "third_place", "custom"];
const PARTICIPATION_KINDS = ["participation", "coach_recognition", "official_service"];
const AWARD_KINDS = [...AWARDS, "coach_of_tournament", "referee_of_tournament"];
const naira = (m) => `₦${(Number(m || 0) / 100).toLocaleString("en-NG")}`;

/** Organiser's certificates tab: issue to players, coaches and referees, design the certificate and the note. */
export default function OrganizerCertificatesPanel({ tournamentId }) {
  const [tab, setTab] = useState("players");
  if (!tournamentId) return <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Create a season first.</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">{[["players", "Players"], ["staff", "Coaches & referees"], ["design", "Design & note"], ["issued", "Issued"]].map(([k, l]) => (
        <button key={k} type="button" onClick={() => setTab(k)} className={`${btn} ${tab === k ? "bg-primary text-primary-foreground" : "border border-border"}`}>{l}</button>))}</div>
      {tab === "players" && <Players tournamentId={tournamentId} />}
      {tab === "staff" && <Staff tournamentId={tournamentId} />}
      {tab === "design" && <Design tournamentId={tournamentId} />}
      {tab === "issued" && <Issued tournamentId={tournamentId} />}
    </div>
  );
}

function Status({ c }) {
  if (!c) return null;
  if (c.status === "awaiting_profile") return <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300"><Lock className="h-3 w-3" />{KIND_LABEL[c.kind]} · held</span>;
  return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300"><CheckCircle2 className="h-3 w-3" />{KIND_LABEL[c.kind]}</span>;
}

function Players({ tournamentId }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["cert-overview", tournamentId], queryFn: () => certOverview(tournamentId) });
  const [q, setQ] = useState(""); const [busy, setBusy] = useState(""); const [award, setAward] = useState("top_scorer"); const [honour, setHonour] = useState(""); const [picked, setPicked] = useState([]);
  const players = data?.players || [];
  const shown = useMemo(() => players.filter((p) => !q || `${p.name} ${p.team}`.toLowerCase().includes(q.toLowerCase())), [players, q]);
  const counts = useMemo(() => ({
    ready: players.filter((p) => p.readiness?.ready).length,
    issued: players.filter((p) => (p.certificates || []).some((c) => c.kind === "participation" && c.status === "issued")).length,
    held: players.filter((p) => (p.certificates || []).some((c) => c.status === "awaiting_profile")).length,
  }), [players]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["cert-overview", tournamentId] });
  const run = async (key, fn, msg) => { setBusy(key); try { const r = await fn(); toast.success(msg(r)); refresh(); } catch (e) { toast.error(e.message); } finally { setBusy(""); } };
  const summary = (r) => `${r.issued || 0} delivered${r.held_for_profile ? `, ${r.held_for_profile} waiting for players to complete their profile` : ""}${r.refreshed ? `, ${r.refreshed} updated` : ""}`;
  const comp = data?.competition || {};
  const quickPick = (team) => setPicked(players.filter((p) => team && p.team?.trim().toLowerCase() === team.trim().toLowerCase()).map((p) => p.profile_id));
  useEffect(() => { if (award === "top_scorer") setPicked(players.filter((p) => p.top_scorer).map((p) => p.profile_id)); else if (award === "champion") quickPick(comp.champion); else if (award === "runner_up") quickPick(comp.runner_up); else if (award === "third_place") quickPick(comp.third_place); else setPicked([]); }, [award, players.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">{[["Played", players.length], ["Certificates delivered", counts.issued], ["Held: profile incomplete", counts.held]].map(([l, n]) => (
        <div key={l} className="rounded-2xl border border-border bg-card p-3 text-center"><p className="text-2xl font-black">{n}</p><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{l}</p></div>))}</div>
      <section className="rounded-2xl border border-border bg-card p-4">
        <h3 className="flex items-center gap-2 font-bold"><Gift className="h-4 w-4 text-primary" />Certificate for everyone who played</h3>
        <p className="mt-1 text-sm text-muted-foreground">Players with a complete profile get theirs straight away, in a gift box with a personal note. The rest are held and told exactly what to add (passport photo, date of birth…). Issuing again updates the numbers and keeps the same codes.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} onClick={() => run("all", () => issueCertificates({ tournament_id: tournamentId }), summary)} className={`${btn} bg-primary text-primary-foreground`}>{busy === "all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />}Issue to all {players.length} players</button>
          {counts.held > 0 && <button type="button" disabled={!!busy} onClick={() => run("remind", () => remindHeld(tournamentId), (n) => `Reminder sent to ${n} player${n === 1 ? "" : "s"}`)} className={`${btn} border border-border`}><BellRing className="h-4 w-4" />Remind {counts.held} held players</button>}
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-card p-4">
        <h3 className="flex items-center gap-2 font-bold"><Award className="h-4 w-4 text-primary" />Awards</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="text-sm font-bold">Award<select value={award} onChange={(e) => setAward(e.target.value)} className={input}>{AWARDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></label>
          <label className="text-sm font-bold">Name on the certificate <span className="font-normal text-muted-foreground">(optional)</span><input value={honour} onChange={(e) => setHonour(e.target.value)} placeholder={award === "custom" ? "e.g. Most Improved Player" : KIND_LABEL[award]} className={input} /></label>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{picked.length ? `${picked.length} selected` : "Tick the player(s) in the list below."}{award === "top_scorer" && " Top scorer is suggested from the goals recorded."}{["champion", "runner_up", "third_place"].includes(award) && " The whole team is selected from the final standings when known."}</p>
        <button type="button" disabled={!!busy || !picked.length || (award === "custom" && !honour.trim())} onClick={() => run("award", () => issueCertificates({ tournament_id: tournamentId, kind: award, honour: honour || null, profile_ids: picked }), summary)} className={`${btn} mt-2 bg-primary text-primary-foreground`}>{busy === "award" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Award className="h-4 w-4" />}Give {KIND_LABEL[award]} to {picked.length || "…"}</button>
      </section>
      <label className="relative block"><Search className="absolute left-3 top-[1.15rem] h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player or team" className={`${input} pl-9`} /></label>
      <div className="divide-y divide-border rounded-2xl border border-border bg-card">{shown.map((p) => (
        <label key={p.profile_id} className="flex cursor-pointer items-start gap-3 p-3">
          <input type="checkbox" checked={picked.includes(p.profile_id)} onChange={(e) => setPicked((x) => (e.target.checked ? [...x, p.profile_id] : x.filter((i) => i !== p.profile_id)))} className="mt-1 h-5 w-5 accent-primary" />
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-secondary">{p.photo && <img src={p.photo} alt="" className="h-full w-full object-cover" />}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{p.name}{p.top_scorer && <span className="ml-1 text-xs text-primary">· top scorer</span>}</p>
            <p className="truncate text-xs text-muted-foreground">{p.team} · {p.apps} apps · {p.goals} goals · {p.assists} assists</p>
            <div className="mt-1 flex flex-wrap gap-1">{(p.certificates || []).map((c) => <Status key={c.id} c={c} />)}
              {!p.readiness?.ready && <span className="text-[11px] text-amber-300/80">Needs: {(p.readiness?.missing || []).map((m) => m.label.split(" (")[0].toLowerCase()).slice(0, 4).join(", ")}</span>}</div>
          </div>
        </label>))}</div>
    </div>
  );
}

function Staff({ tournamentId }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["cert-staff", tournamentId], queryFn: () => certStaffOverview(tournamentId) });
  const [busy, setBusy] = useState("");
  const run = async (key, p) => { setBusy(key); try { const r = await issueStaffCertificates({ tournament_id: tournamentId, ...p }); toast.success(`${r.issued} delivered${r.held_for_profile ? `, ${r.held_for_profile} held until the profile is complete` : ""}${r.refreshed ? `, ${r.refreshed} updated` : ""}`); qc.invalidateQueries({ queryKey: ["cert-staff", tournamentId] }); } catch (e) { toast.error(e.message); } finally { setBusy(""); } };
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  const Row = ({ x, recipient, award, line }) => (
    <div className="flex items-start gap-3 p-3">
      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-secondary">{x.photo && <img src={x.photo} alt="" className="h-full w-full object-cover" />}</div>
      <div className="min-w-0 flex-1"><p className="text-sm font-bold">{x.name}</p><p className="text-xs text-muted-foreground">{line}</p>
        <div className="mt-1 flex flex-wrap gap-1">{(x.certificates || []).map((c) => <Status key={c.id} c={c} />)}{!x.readiness?.ready && <span className="text-[11px] text-amber-300/80">Needs: {(x.readiness?.missing || []).map((m) => m.label.split(" (")[0].toLowerCase()).join(", ")}</span>}</div></div>
      <button type="button" disabled={!!busy} onClick={() => run(`${x.profile_id}-a`, { recipient, kind: award, profile_ids: [x.profile_id] })} className="min-h-9 shrink-0 rounded-lg border border-border px-2 text-xs font-bold">{KIND_LABEL[award]}</button>
    </div>
  );
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4"><h3 className="flex items-center gap-2 font-bold"><Users className="h-4 w-4 text-primary" />Referees ({data?.referees?.length || 0})</h3>
          <button type="button" disabled={!!busy || !data?.referees?.length} onClick={() => run("refs", { recipient: "referee" })} className={`${btn} bg-primary text-primary-foreground`}>Certificate of service for all</button></div>
        <div className="divide-y divide-border">{(data?.referees || []).map((x) => <Row key={x.profile_id} x={x} recipient="referee" award="referee_of_tournament" line={`${x.matches} matches${x.biggest ? ` · biggest: ${x.biggest}` : ""}`} />)}
          {!data?.referees?.length && <p className="p-4 text-sm text-muted-foreground">No referee handled a completed match yet.</p>}</div>
      </section>
      <section className="rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4"><h3 className="flex items-center gap-2 font-bold"><Users className="h-4 w-4 text-primary" />Coaches ({data?.coaches?.length || 0})</h3>
          <button type="button" disabled={!!busy || !data?.coaches?.length} onClick={() => run("coaches", { recipient: "coach" })} className={`${btn} bg-primary text-primary-foreground`}>Recognition for all coaches</button></div>
        <div className="divide-y divide-border">{(data?.coaches || []).map((x) => <Row key={x.profile_id} x={x} recipient="coach" award="coach_of_tournament" line={`${x.role} · ${x.team} · ${x.record}${x.finish ? ` · ${x.finish}` : ""}`} />)}
          {!data?.coaches?.length && <p className="p-4 text-sm text-muted-foreground">No coach is linked to a team yet. Coaches sign up at skor.africa/register (choose Coach) and ask to join their team; you approve them in your to-do list.</p>}</div>
      </section>
    </div>
  );
}

function Design({ tournamentId }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["cert-overview", tournamentId], queryFn: () => certOverview(tournamentId) });
  const own = (data?.templates || []).filter((t) => t.tournament_id);
  const [selId, setSelId] = useState(null);
  const sel = own.find((t) => t.id === selId) || own[0] || null;
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(""); const [preview, setPreview] = useState(null);
  useEffect(() => { if (sel) setF({ ...sel, kinds: sel.kinds || PARTICIPATION_KINDS }); else if (data) setF({ tournament_id: tournamentId, name: "Our certificate", style: "classic", kinds: PARTICIPATION_KINDS, show_skor_branding: true, layout: {} }); }, [sel?.id, data?.templates?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const kindGroup = f?.kinds?.includes("participation") ? "participation" : "awards";
  useEffect(() => {
    if (!f) return undefined;
    const t = setTimeout(() => notePreview(tournamentId, f.message, f.sign_off, kindGroup === "awards" ? "top_scorer" : "participation", f.show_skor_branding).then(setPreview).catch(() => {}), 500);
    return () => clearTimeout(t);
  }, [f?.message, f?.sign_off, f?.show_skor_branding, kindGroup]); // eslint-disable-line react-hooks/exhaustive-deps
  const upload = async (key, file, kind, clean) => {
    setBusy(key);
    try { const ready = clean ? await cleanSignature(file) : file; set(key, await uploadTemplateFile(tournamentId, ready, kind)); toast.success("Uploaded"); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const save = async () => {
    setBusy("save");
    try { const r = await saveTemplate({ ...f, tournament_id: tournamentId }); setSelId(r.id); qc.invalidateQueries({ queryKey: ["cert-overview", tournamentId] }); toast.success("Design saved. Certificates already issued now use it."); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  if (isLoading || !f) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  const sample = { code: "SKC-SAMP-LE00", kind: kindGroup === "awards" ? "top_scorer" : "participation", recipient_type: "player", honour: kindGroup === "awards" ? "Top Scorer" : null,
    player_name: preview?.sample_player || "Ade Player", team_name: "Your Team", competition: data?.competition?.name, season: data?.competition?.season, stats: { apps: 6, goals: 5, assists: 2, minutes: 340, motm: 1 },
    skor_branding: f.show_skor_branding !== false || !preview?.white_label_allowed, issued_at: new Date().toISOString(), template: f, competition_info: { logo_url: data?.competition?.logo_url } };
  return (
    <div className="space-y-4">
      {own.length > 1 && <div className="flex flex-wrap gap-2">{own.map((t) => <button key={t.id} type="button" onClick={() => setSelId(t.id)} className={`${btn} ${sel?.id === t.id ? "bg-primary text-primary-foreground" : "border border-border"}`}>{t.name}</button>)}
        <button type="button" onClick={() => { setSelId("new"); setF({ tournament_id: tournamentId, name: "New design", style: "classic", kinds: PARTICIPATION_KINDS, show_skor_branding: true, layout: {} }); }} className={`${btn} border border-dashed border-border`}>+ New design</button></div>}
      <div className="overflow-hidden rounded-2xl border border-border"><ScaledCertificate cert={sample} /></div>
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <label className="text-sm font-bold">Design name<input value={f.name || ""} onChange={(e) => set("name", e.target.value)} className={input} /></label>
        <label className="text-sm font-bold">Used for<select value={kindGroup} onChange={(e) => set("kinds", e.target.value === "awards" ? AWARD_KINDS : PARTICIPATION_KINDS)} className={input}><option value="participation">Everyone who took part (players, coaches, referees)</option><option value="awards">Awards</option></select></label>
        <label className="text-sm font-bold">Style<select value={f.background_url ? "custom" : f.style} disabled={!!f.background_url} onChange={(e) => set("style", e.target.value)} className={input}><option value="classic">SKOR Classic (cream and gold)</option><option value="modern">SKOR Modern (dark, bold)</option>{f.background_url && <option value="custom">Your own design</option>}</select></label>
        <div className="text-sm font-bold">Your own design <span className="font-normal text-muted-foreground">(optional, A4 landscape image)</span>
          <div className="mt-1 flex flex-wrap gap-2"><FileBtn busy={busy === "background_url"} label={f.background_url ? "Replace design" : "Upload design"} onFile={(file) => upload("background_url", file, "design")} />
            {f.background_url && <button type="button" onClick={() => set("background_url", null)} className="min-h-10 rounded-xl border border-border px-3 text-xs font-bold">Remove</button>}</div></div>
        <div className="text-sm font-bold">Your logo<div className="mt-1 flex items-center gap-2">{f.logo_url && <img src={f.logo_url} alt="" className="h-10 w-10 rounded object-contain" />}<FileBtn busy={busy === "logo_url"} label={f.logo_url ? "Replace logo" : "Upload logo"} onFile={(file) => upload("logo_url", file, "logo")} /></div></div>
      </section>
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <h3 className="font-bold sm:col-span-2"><PenLine className="mr-1 inline h-4 w-4 text-primary" />Signatures</h3>
        <p className="text-xs text-muted-foreground sm:col-span-2">Sign on white paper with a dark pen, take a clear photo and upload it. SKOR removes the paper so only the ink shows.</p>
        {[["signatory_name", "signatory_title", "signature_url", "First signatory"], ["second_signatory_name", "second_signatory_title", "second_signature_url", "Second signatory (optional)"]].map(([n, t, s, label]) => (
          <div key={n} className="rounded-xl border border-border p-3"><p className="text-xs font-bold text-muted-foreground">{label}</p>
            <input value={f[n] || ""} onChange={(e) => set(n, e.target.value)} placeholder="Name" className={input} />
            <input value={f[t] || ""} onChange={(e) => set(t, e.target.value)} placeholder="Title, e.g. Chairman, Organising Committee" className={input} />
            <div className="mt-2 flex items-center gap-2">{f[s] && <img src={f[s]} alt="" className="h-10 max-w-[140px] rounded bg-white object-contain p-1" />}<FileBtn busy={busy === s} label={f[s] ? "Replace signature" : "Upload signature"} onFile={(file) => upload(s, file, "signature", true)} /></div></div>))}
      </section>
      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <h3 className="font-bold">The note in the gift box</h3>
        <p className="text-xs text-muted-foreground">Leave empty to use SKOR's personal note. Or write your own: {"{first_name}"}, {"{team}"}, {"{competition}"} and {"{honour}"} are filled in for each person.</p>
        <textarea rows={5} maxLength={1500} value={f.message || ""} onChange={(e) => set("message", e.target.value)} placeholder="e.g. {first_name}, from the first whistle to the last you carried the spirit of {team} with pride…" className={`${input} py-2`} />
        <label className="block text-sm font-bold">Sign-off<input value={f.sign_off || ""} onChange={(e) => set("sign_off", e.target.value)} placeholder="With love, The Organising Committee" className={input} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.show_skor_branding !== false} onChange={(e) => set("show_skor_branding", e.target.checked)} className="h-5 w-5 accent-primary" />Show SKOR branding
          {preview && !preview.white_label_allowed && <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold"><Lock className="h-3 w-3" />Removing it is a Competition Pro feature</span>}</label>
        {preview?.note && <div className="rounded-xl bg-[#fbf8f0] p-4 text-sm leading-relaxed text-[#2a2722]" style={{ fontFamily: "'Playfair Display', Georgia, serif", whiteSpace: "pre-line" }}><p className="mb-2 text-[11px] font-sans font-bold uppercase tracking-wider text-[#8a7a55]">Preview for {preview.sample_player}</p>{preview.note}</div>}
      </section>
      <button type="button" disabled={busy === "save"} onClick={save} className={`${btn} w-full bg-primary text-primary-foreground`}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Save design</button>
    </div>
  );
}

function FileBtn({ label, onFile, busy }) {
  return <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 text-xs font-bold">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{label}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onFile(file); }} /></label>;
}

function Issued({ tournamentId }) {
  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({ queryKey: ["cert-list", tournamentId], queryFn: () => listIssued(tournamentId) });
  const { data: earn } = useQuery({ queryKey: ["cert-earnings", tournamentId], queryFn: () => printEarnings(tournamentId) });
  const revoke = async (c) => {
    const reason = window.prompt(`Cancel ${c.player_name}'s certificate? Give a reason (the check page will show it):`);
    if (!reason) return;
    try { await revokeCertificate(c.id, reason); toast.success("Cancelled"); qc.invalidateQueries({ queryKey: ["cert-list", tournamentId] }); } catch (e) { toast.error(e.message); }
  };
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  return (
    <div className="space-y-3">
      {earn && <div className="rounded-2xl border border-border bg-card p-4 text-sm"><b>Framed copies:</b> {earn.orders} order{earn.orders === 1 ? "" : "s"}, {earn.copies} cop{earn.copies === 1 ? "y" : "ies"} · your share ({earn.commission_percent}%): <b>{naira(earn.your_share_minor)}</b></div>}
      <div className="divide-y divide-border rounded-2xl border border-border bg-card">{rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nothing issued yet.</p> : rows.map((c) => (
        <div key={c.id} className="flex items-center gap-3 p-3 text-sm">
          <div className="min-w-0 flex-1"><p className="truncate font-bold">{c.player_name}</p><p className="truncate text-xs text-muted-foreground">{String(c.honour || KIND_LABEL[c.kind]).split(" — ")[0]} · {c.recipient_type} · <span className="font-mono">{c.code}</span></p></div>
          <a href={`/certificate/${c.code}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2 text-xs font-bold"><ExternalLink className="h-3.5 w-3.5" />View</a>
          <button type="button" onClick={() => revoke(c)} className="min-h-9 rounded-lg border border-red-500/40 px-2 text-xs font-bold text-red-300">Cancel</button>
        </div>))}</div>
    </div>
  );
}
