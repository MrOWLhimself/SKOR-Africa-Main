import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, ExternalLink, History, KeyRound, Loader2, MapPin, Pause, Play, QrCode, Search, Settings, Sparkles, Users } from "lucide-react";
import { CheckinCodes, CheckinReviewQueue } from "@/components/fanleague/CheckinCodes";
import { Button } from "@/components/ui/button";
import { QrImage } from "@/components/matchday/QrBits";
import { qrDataUrl } from "@/lib/matchday";
import { AwardsManager, BantaModeration, ChallengesManager } from "@/components/fanleague/OrganizerFanLeagueEngage";
import { CHECKIN_METHODS, GROUP_LABELS, checkinUrl, downloadText, flAction, flAdmin, flAttendance, flGet, flLeaderboard, flMembers, flSave, getPosition, leagueUrl, toCsv } from "@/lib/fanLeagueEngine";

const box = "rounded-2xl border border-border bg-card p-4";
const STEPS = ["Basics", "Activities", "Points & check-in", "Review"];

/** Competition dashboard → Fan League: activate, configure, publish and run a competition's Fan League. */
export default function OrganizerFanLeaguePanel({ tournamentId, tournamentName }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["fl", "org-get", tournamentId], queryFn: () => flGet(tournamentId), enabled: !!tournamentId });
  const [editing, setEditing] = useState(false);
  if (!tournamentId) return <p className="text-sm text-muted-foreground">Select a season first.</p>;
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" />;
  const league = data?.found ? data.league : null;
  const refresh = () => qc.invalidateQueries({ queryKey: ["fl"] });
  if (!league || editing) return <SetupWizard tournamentId={tournamentId} tournamentName={tournamentName} league={league} groups={data?.groups || []} onDone={() => { setEditing(false); refresh(); }} onCancel={league ? () => setEditing(false) : null} />;
  return <Manage league={league} groups={data.groups || []} onEdit={() => setEditing(true)} refresh={refresh} />;
}

function SetupWizard({ tournamentId, tournamentName, league, groups, onDone, onCancel }) {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(() => ({
    name: league?.name || `${tournamentName || "Competition"} Fan League`,
    description: league?.description || "Watch. Predict. Participate. Earn. Check in at matches, predict scores and climb the leaderboard for weekly prizes.",
    group_label: league?.group_label || "Team",   // what fans support: the competition's registered teams (hostels for IHFL)
    settle_on: league?.settle_on || "final",
    group_required: !!league?.group_required,
    features: { attendance: true, predictions: true, banta: true, challenges: false, voting: false, ...(league?.features || {}) },
    points: { attendance: 10, exact: 10, outcome: 5, ...(league?.points || {}) },
    checkin: { second_half_minutes: 15, method: "location", radius_m: 150, max_accuracy_m: 150, ...(league?.checkin || {}) },
  }));
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (status) => {
    setBusy(true);
    try {
      await flSave(tournamentId, { ...f, ...(status ? { status } : {}) });
      if (status === "published") toast.success("Fan League published. Fans can join now.");
      else if (status) toast.success("Saved");
      return true;
    } catch (e) { toast.error(e.message); return false; } finally { setBusy(false); }
  };
  const next = async () => { if (await save(null)) setStep((s) => s + 1); };
  const useMyLocation = async () => {
    const p = await getPosition(8000);
    if (!p) { toast.error("Location not available. Allow location for this site and try again at the venue."); return; }
    set("checkin", { ...f.checkin, lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) });
    toast.success("Venue location set");
  };
  const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
  const toggle = (k, label, desc, soon) => (
    <label key={k} className={`flex items-start justify-between gap-3 rounded-xl border border-border p-3 ${soon ? "opacity-60" : ""}`}>
      <span><span className="block text-sm font-bold">{label}{soon ? " · coming next" : ""}</span><span className="block text-xs text-muted-foreground">{desc}</span></span>
      <input type="checkbox" disabled={soon} checked={!!f.features[k] && !soon} onChange={(e) => set("features", { ...f.features, [k]: e.target.checked })} className="mt-1 h-5 w-5" />
    </label>
  );
  return (
    <section className={`${box} space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-xs font-black uppercase tracking-widest text-primary">{league ? "Edit Fan League" : "Activate Fan League"}</p><h2 className="mt-1 font-heading text-2xl">{league ? f.name : "Give your fans a competition of their own"}</h2>
          {!league && <p className="mt-1 text-sm text-muted-foreground">Supporters join with their SKOR account, check in at matches with one QR code, predict scores and compete on individual and {f.group_label.toLowerCase()} leaderboards. Nothing goes public until you publish.</p>}</div>
        {onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}
      </div>
      <div className="flex gap-1.5">{STEPS.map((s, i) => <button key={s} type="button" onClick={() => setStep(i)} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-secondary"}`} aria-label={s} />)}</div>
      <p className="text-xs font-bold text-muted-foreground">Step {step + 1} of {STEPS.length}: {STEPS[step]}</p>

      {step === 0 && (
        <div className="grid gap-3">
          <label className="text-sm font-bold">Fan League name<input className={input} value={f.name} onChange={(e) => set("name", e.target.value)} /></label>
          <label className="text-sm font-bold">Description<textarea rows={3} className={`${input} py-2`} value={f.description} onChange={(e) => set("description", e.target.value)} /></label>
          <label className="text-sm font-bold">What do fans support?<select className={input} value={GROUP_LABELS.includes(f.group_label) ? f.group_label : "Team"} onChange={(e) => set("group_label", e.target.value)}>{GROUP_LABELS.map((g) => <option key={g}>{g}</option>)}</select>
            <span className="mt-1 block text-xs font-normal text-muted-foreground">The competition's {groups.length} registered teams are listed under this name (e.g. "Hostel" for an inter-hostel league).</span></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.group_required} onChange={(e) => set("group_required", e.target.checked)} className="h-5 w-5" />Fans must pick a {f.group_label.toLowerCase()} to join (otherwise optional)</label>
          <p className="text-xs text-muted-foreground">Fans' points also count for their {f.group_label.toLowerCase()} on the {f.group_label.toLowerCase()} leaderboard. Their choice locks after their first points. Registration is open to everyone with a SKOR account.</p>
        </div>
      )}
      {step === 1 && (
        <div className="grid gap-2">
          {toggle("attendance", "Matchday attendance", "Fans scan one reusable QR at the venue when a match is live.")}
          {toggle("predictions", "Match predictions", "Fans predict scores; points are given automatically at full time.")}
          {toggle("banta", "Banta", "Match discussion threads (photos and video links with points come next).")}
          {toggle("challenges", "Fan challenges", "Quizzes and photo/video challenges.", true)}
          {toggle("voting", "Fan voting", "Polls and player votes for points.", true)}
        </div>
      )}
      {step === 2 && (
        <div className="grid gap-3">
          <div className="grid grid-cols-3 gap-2">{[["attendance", "Attendance"], ["exact", "Exact score"], ["outcome", "Right result"]].map(([k, lb]) => <label key={k} className="text-xs font-bold">{lb}<input type="number" min={0} max={1000} className={input} value={f.points[k]} onChange={(e) => set("points", { ...f.points, [k]: Number(e.target.value) || 0 })} /></label>)}</div>
          <label className="text-sm font-bold">Check-in stays open until this many minutes into the second half<input type="number" min={0} max={60} className={input} value={f.checkin.second_half_minutes} onChange={(e) => set("checkin", { ...f.checkin, second_half_minutes: Number(e.target.value) || 0 })} /></label>
          <p className="text-xs text-muted-foreground">Check-in opens when the match is set to Live on the Match Desk, and stays open through half-time.</p>
          <div className="rounded-xl border border-border p-3">
            <p className="flex items-center gap-1.5 text-sm font-bold"><MapPin className="h-4 w-4 text-primary" />How fans prove they're at the ground</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">{CHECKIN_METHODS.map(([k, lb, desc]) => (
              <label key={k} className={`cursor-pointer rounded-xl border p-3 ${f.checkin.method === k ? "border-primary bg-primary/10" : "border-border"}`}>
                <span className="flex items-center gap-2 text-sm font-bold"><input type="radio" name="checkin-method" checked={f.checkin.method === k} onChange={() => set("checkin", { ...f.checkin, method: k })} />{lb}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{desc}</span></label>))}</div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <Button type="button" variant="outline" size="sm" onClick={useMyLocation}><MapPin className="mr-1 h-3.5 w-3.5" />Stand at the pitch and use my location as the venue</Button>
              {f.checkin.lat ? <span className="text-muted-foreground">Venue: {f.checkin.lat}, {f.checkin.lng}</span> : <span className="font-bold text-amber-500">No venue set yet: every check-in will wait for your approval{f.checkin.method === "location_code" ? " unless the fan has the code" : ""}.</span>}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-xs font-bold">Venue radius (m)<input type="number" min={30} max={2000} value={f.checkin.radius_m} onChange={(e) => set("checkin", { ...f.checkin, radius_m: Number(e.target.value) || 150 })} className={input} /><span className="font-normal text-muted-foreground">150 m covers most grounds and stands.</span></label>
              <label className="text-xs font-bold">Weakest GPS accepted (± m)<input type="number" min={20} max={500} value={f.checkin.max_accuracy_m} onChange={(e) => set("checkin", { ...f.checkin, max_accuracy_m: Number(e.target.value) || 150 })} className={input} /><span className="font-normal text-muted-foreground">Weaker signals go to your approval list.</span></label>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Inside the radius: checked in at once. Clearly outside: refused. No location or weak signal: waits for your approval, with no points until you approve. One match at a time per fan.</p>
          </div>
          <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm"><input type="checkbox" checked={f.settle_on === "confirmed"} onChange={(e) => set("settle_on", e.target.checked ? "confirmed" : "final")} className="mt-0.5 h-5 w-5" />
            <span><b>Wait for result confirmation before giving prediction points</b><span className="block text-xs text-muted-foreground">Off: points at full time (results under review or protest are always held). On: only after you confirm the result on the Match Desk. Predictions use the score after 90 minutes; extra time and penalties don't count.</span></span></label>
        </div>
      )}
      {step === 3 && (
        <div className="grid gap-2 text-sm">
          {[["Name", f.name], ["Registration", "Open to everyone"], [`${f.group_label}s`, f.group_required ? "Required" : "Optional"], ["Attendance", f.features.attendance ? `${f.points.attendance} pts · until ${f.checkin.second_half_minutes}' of the 2nd half` : "Off"], ["Predictions", f.features.predictions ? `${f.points.exact} exact · ${f.points.outcome} right result · ${f.settle_on === "confirmed" ? "after confirmation" : "at full time"}` : "Off"], ["Check-in", `${CHECKIN_METHODS.find(([k]) => k === f.checkin.method)?.[1] || "Location only"} · ${f.checkin.radius_m} m${f.checkin.lat ? "" : " · venue not set"}`], ["Leaderboards", `Individual and ${f.group_label.toLowerCase()} · weekly (Mon–Sun) and season`], ["Weekly awards", "Fan of the Week, Prediction Champion, Most Active, Creator of the Week, Best Supported " + f.group_label]].map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-border/60 pb-2"><span className="text-muted-foreground">{k}</span><span className="text-right font-semibold">{v}</span></div>)}
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-2 pt-1">
        <Button variant="outline" disabled={step === 0 || busy} onClick={() => setStep((s) => s - 1)}>Back</Button>
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} onClick={async () => { if (await save(league?.status || "draft")) onDone(); }}>Save {league ? "changes" : "as draft"}</Button>
          {step < STEPS.length - 1 ? <Button disabled={busy} onClick={next}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Continue"}</Button>
            : <Button disabled={busy} onClick={async () => { if (await save("published")) onDone(); }}><Sparkles className="mr-1.5 h-4 w-4" />{league?.status === "published" ? "Save and keep live" : "Publish Fan League"}</Button>}
        </div>
      </div>
    </section>
  );
}

async function downloadPoster(league) {
  const url = checkinUrl(league.slug);
  const qr = await qrDataUrl(url, { size: 900 });
  const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = qr; });
  const c = document.createElement("canvas"); c.width = 1240; c.height = 1754; const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0, "#0F2416"); g.addColorStop(1, "#050806"); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
  x.textAlign = "center"; x.fillStyle = "#BFFE00"; x.font = "900 54px Inter, Arial, sans-serif"; x.fillText("MATCHDAY CHECK-IN", 620, 190);
  x.fillStyle = "#FFFFFF"; x.font = "900 76px Inter, Arial, sans-serif";
  const words = String(league.name).toUpperCase().split(" "); let line = "", y = 300; const lines = [];
  words.forEach((w) => { const t = line ? `${line} ${w}` : w; if (x.measureText(t).width > 1080) { lines.push(line); line = w; } else line = t; }); lines.push(line);
  lines.slice(0, 2).forEach((l2) => { x.fillText(l2, 620, y); y += 88; });
  x.fillStyle = "#FFFFFF"; x.beginPath(); x.roundRect?.(220, y + 20, 800, 800, 48); x.fill(); if (!x.roundRect) x.fillRect(220, y + 20, 800, 800);
  x.drawImage(img, 260, y + 60, 720, 720);
  x.fillStyle = "#BFFE00"; x.font = "900 64px Inter, Arial, sans-serif"; x.fillText(`SCAN · EARN ${league.points?.attendance ?? 10} POINTS`, 620, y + 920);
  x.fillStyle = "rgba(255,255,255,.75)"; x.font = "700 34px Inter, Arial, sans-serif"; x.fillText("Opens when the match kicks off", 620, y + 990);
  x.fillStyle = "rgba(255,255,255,.5)"; x.font = "600 28px Inter, Arial, sans-serif"; x.fillText(url.replace(/^https?:\/\//, ""), 620, c.height - 120);
  x.fillStyle = "#FFFFFF"; x.font = "900 40px Inter, Arial, sans-serif"; x.fillText("skor.africa", 620, c.height - 60);
  const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `${league.slug}-checkin-poster.png`; a.click();
}

function Manage({ league, groups, onEdit, refresh }) {
  const { data: admin, refetch } = useQuery({ queryKey: ["fl", "admin", league.id], queryFn: () => flAdmin(league.id), refetchInterval: 20000 });
  const [q, setQ] = useState("");
  const [qDebounced, setQD] = useState("");
  useEffect(() => { const t = setTimeout(() => setQD(q), 300); return () => clearTimeout(t); }, [q]);
  const { data: members = [], refetch: refetchMembers } = useQuery({ queryKey: ["fl", "members", league.id, qDebounced], queryFn: () => flMembers(league.id, qDebounced || null) });
  const [matchView, setMatchView] = useState(null);
  const [sub, setSub] = useState("overview");
  const { data: attendance = [] } = useQuery({ queryKey: ["fl", "att", league.id, matchView], queryFn: () => flAttendance(league.id, matchView), enabled: !!matchView });
  const s = admin?.stats || {};
  const gl = league.group_label || "Team";
  const live = (admin?.matches || []).filter((m) => m.live);
  const setStatus = async (status) => { try { await flSave(league.tournament_id, { status }); toast.success(`Fan League ${status}`); refresh(); } catch (e) { toast.error(e.message); } };
  const act = async (action, payload, okMsg) => { try { await flAction(league.id, action, payload); toast.success(okMsg); refetch(); refetchMembers(); } catch (e) { toast.error(e.message); } };
  const adjust = (m) => { const pts = window.prompt(`Points to add (use minus to remove) for ${m.display_name}:`); if (!pts) return; const reason = window.prompt("Reason (required, saved in the audit log):"); if (!reason) return; act("adjust", { user_id: m.user_id, points: Number(pts), reason }, "Points adjusted"); };
  const suspend = (m) => { if (m.status === "suspended") { act("reinstate", { user_id: m.user_id }, "Fan reinstated"); return; } const reason = window.prompt(`Why suspend ${m.display_name}? Their points stay; they can't earn new ones.`); if (reason) act("suspend", { user_id: m.user_id, reason }, "Fan suspended"); };
  const staffCheckin = (m) => { if (!live.length) { toast.error("No match is live right now"); return; } const match = live.length === 1 ? live[0] : live[Number(window.prompt(live.map((x, i) => `${i + 1}. ${x.home} vs ${x.away}`).join("\n") + "\n\nWhich match? (number)")) - 1]; if (match) act("staff_checkin", { user_id: m.user_id, match_id: match.id }, `${m.display_name} checked in`); };
  const exportAll = async () => { const rows = await flAttendance(league.id, null); downloadText(toCsv(rows, [["date", "Date"], ["match", "Match"], ["fan", "Fan"], ["group", gl], ["at", "Checked in at"], ["method", "Method"], ["status", "Status"], ["distance_m", "Distance (m)"], ["flag_reason", "Reason"]]), `${league.slug}-attendance.csv`); };
  const exportBoard = async () => { const b = await flLeaderboard(league.id, "season"); downloadText(toCsv(b.fans, [["rank", "Rank"], ["display_name", "Fan"], ["group", gl], ["points", "Points"], ["attended", "Matches attended"], ["exact", "Exact predictions"]]) + "\n\n" + toCsv(b.groups, [["rank", "Rank"], ["name", gl], ["points", "Points"], ["supporters", "Supporters"], ["attended", "Check-ins"]]), `${league.slug}-leaderboards.csv`); };

  return (
    <div className="space-y-4">
      <section className={`${box} flex flex-wrap items-start justify-between gap-3`}>
        <div><p className="text-xs font-black uppercase tracking-widest text-primary">Fan League</p><h2 className="mt-1 font-heading text-2xl">{league.name}</h2>
          <p className="mt-1 text-sm"><span className={`rounded-full px-2 py-0.5 text-xs font-black ${league.status === "published" ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{league.status}</span></p></div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link to={`/fan-league/${league.slug}`}><ExternalLink className="mr-1.5 h-4 w-4" />Public page</Link></Button>
          <Button variant="outline" onClick={onEdit}><Settings className="mr-1.5 h-4 w-4" />Settings</Button>
          {league.status === "published" ? <Button variant="outline" onClick={() => setStatus("paused")}><Pause className="mr-1.5 h-4 w-4" />Pause</Button>
            : <Button onClick={() => setStatus("published")}><Play className="mr-1.5 h-4 w-4" />{league.status === "draft" ? "Publish" : "Resume"}</Button>}
        </div>
      </section>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1 [scrollbar-width:none]">
        {[["overview", "Overview"], ["checkins", `Check-ins${s.pending_checkins ? ` (${s.pending_checkins})` : ""}`], ["fans", "Fans"], ["banta", "Banta"], ["challenges", "Challenges"], ["awards", "Weekly awards"]].map(([k, l]) => <button key={k} type="button" onClick={() => setSub(k)} className={`min-h-10 shrink-0 rounded-lg px-4 text-sm font-bold ${sub === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{l}</button>)}
      </div>
      {sub === "banta" && <BantaModeration league={league} />}
      {sub === "challenges" && <ChallengesManager league={league} />}
      {sub === "awards" && <AwardsManager league={league} />}
      {sub === "checkins" && <div className="space-y-4">
        <section className={box}>
          <p className="flex items-center gap-1.5 font-black"><KeyRound className="h-4 w-4 text-primary" />{league.checkin?.method === "location_code" ? "Matchday codes" : "Check-in method"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{league.checkin?.method === "location_code" ? "Read the code out or show this screen at the ground. Your accepted match officials also see it on their match console." : "Location only: fans inside the venue area are checked in at once. Switch to “Location + matchday code” in Settings for stronger proof."}{league.checkin?.lat ? "" : " The venue location isn't set yet, so every check-in waits for your approval. Set it in Settings while standing at the pitch."}</p>
          <div className="mt-3"><CheckinCodes leagueId={league.id} /></div>
        </section>
        <CheckinReviewQueue league={league} onChanged={refetch} />
      </div>}
      {sub === "overview" && <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Registered fans", s.fans], ["Check-ins", s.checkins], ["Unique attendees", s.unique_attendees], ["Points awarded", s.points], ["Predictions", s.predictions], [`With a ${gl.toLowerCase()}`, s.fans_with_group], ["Repeat attendees", s.repeat_attendees], ["Waiting for approval", s.pending_checkins]].map(([k, v]) => <div key={k} className={box}><p className="font-heading text-3xl leading-none">{v ?? 0}</p><p className="mt-1 text-xs text-muted-foreground">{k}</p></div>)}
      </div>

      <section className={`${box} grid gap-4 sm:grid-cols-[auto_1fr]`}>
        <div className="mx-auto"><QrImage value={checkinUrl(league.slug)} size={170} alt="Fan League check-in QR" /></div>
        <div>
          <p className="flex items-center gap-1.5 font-black"><QrCode className="h-4 w-4 text-primary" />One QR for the whole competition</p>
          <p className="mt-1 text-sm text-muted-foreground">Print it once and display it at every match. Check-in opens when a match goes Live on the Match Desk and closes {league.checkin?.second_half_minutes ?? 15} minutes into the second half. If several matches are live, fans pick theirs. The QR alone proves nothing: fans must also be inside the venue area{league.checkin?.method === "location_code" ? " and enter the matchday code" : ""}.</p>
          <p className="mt-2 break-all font-mono text-xs">{checkinUrl(league.slug)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => downloadPoster(league).catch(() => toast.error("Could not create the poster"))}><Download className="mr-1.5 h-4 w-4" />Download poster</Button>
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(checkinUrl(league.slug)); toast.success("Check-in link copied"); }}><Copy className="mr-1.5 h-4 w-4" />Copy check-in link</Button>
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(leagueUrl(league.slug)); toast.success("Fan League link copied"); }}><Copy className="mr-1.5 h-4 w-4" />Copy join link</Button>
          </div>
        </div>
      </section>

      <section className={box}>
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-black">Attendance by match</p><Button size="sm" variant="outline" onClick={exportAll}><Download className="mr-1.5 h-4 w-4" />Export attendance (CSV)</Button></div>
        <div className="mt-2 divide-y divide-border/60">
          {(admin?.matches || []).length === 0 && <p className="py-3 text-sm text-muted-foreground">No fixtures yet.</p>}
          {(admin?.matches || []).map((m) => (
            <div key={m.id}>
              <button type="button" onClick={() => setMatchView(matchView === m.id ? null : m.id)} className="flex w-full items-center gap-2 py-2.5 text-left text-sm">
                <span className="w-20 shrink-0 text-[11px] text-muted-foreground">{m.date || "TBC"}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{m.home} vs {m.away}</span>
                {m.live && <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${m.open ? "bg-red-500 text-white" : "bg-secondary"}`}>{m.open ? "CHECK-IN OPEN" : "LIVE"}</span>}
                <span className="shrink-0 text-xs"><b>{m.checkins}</b> in{m.flagged ? <span className="text-amber-500"> · {m.flagged} to approve</span> : ""}{m.held ? <span className="text-amber-500"> · points held (review)</span> : ""} · {m.predictions} picks</span>
              </button>
              {matchView === m.id && (
                <div className="mb-3 rounded-xl bg-secondary/40 p-2 text-xs">
                  {attendance.length === 0 ? <p className="p-2 text-muted-foreground">No check-ins for this match.</p> : attendance.map((a) => <div key={a.id} className="flex items-center gap-2 border-b border-border/40 px-2 py-1.5 last:border-0"><span className="min-w-0 flex-1 truncate font-semibold">{a.fan}</span><span className="text-muted-foreground">{a.group || ""}</span><span>{new Date(a.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span><span>{a.method === "staff" ? "Staff" : "QR"}</span>{a.flagged && <span className="text-amber-500" title={a.flag_reason}>⚑ {a.flag_reason}</span>}</div>)}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {(admin?.rule_versions || []).length > 0 && <section className={box}>
        <p className="flex items-center gap-1.5 font-black"><History className="h-4 w-4 text-primary" />Scoring rules history</p>
        <p className="mt-1 text-xs text-muted-foreground">Each match is scored with the rules in force at its kick-off. Changes after the season starts are marked and logged.</p>
        <div className="mt-2 divide-y divide-border/60 text-xs">{admin.rule_versions.map((v) => <div key={v.version} className="flex flex-wrap items-center gap-2 py-2"><b>v{v.version}</b><span className="text-muted-foreground">{v.effective_from ? new Date(v.effective_from).toLocaleString("en-GB") : "From the start"}</span><span>exact {v.points?.exact ?? 10} · result {v.points?.outcome ?? 5} · attendance {v.points?.attendance ?? 10}</span>{v.mid_season && <span className="rounded bg-amber-500/15 px-1.5 font-bold text-amber-500">mid-season change</span>}</div>)}</div>
      </section>}
      </>}
      {sub === "fans" && (
      <section className={box}>
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="flex items-center gap-1.5 font-black"><Users className="h-4 w-4 text-primary" />Fans</p><Button size="sm" variant="outline" onClick={exportBoard}><Download className="mr-1.5 h-4 w-4" />Export leaderboards (CSV)</Button></div>
        <label className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-border px-3"><Search className="h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search fans" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
        <div className="mt-2 max-h-[480px] divide-y divide-border/60 overflow-y-auto">
          {members.length === 0 && <p className="py-3 text-sm text-muted-foreground">No fans yet. Share the join link.</p>}
          {members.map((m) => (
            <div key={m.user_id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{m.display_name}{m.status === "suspended" ? " · suspended" : ""}</span><span className="block truncate text-[11px] text-muted-foreground">{m.group || `No ${gl.toLowerCase()}`}{m.group_locked ? " (locked)" : ""} · {m.attended} matches · {m.predictions} predictions</span></span>
              <b className="w-12 text-right font-heading text-lg">{m.points}</b>
              <div className="flex flex-wrap gap-1">
                <button type="button" onClick={() => adjust(m)} className="rounded-lg border border-border px-2 py-1 text-[11px] font-bold">± Points</button>
                <button type="button" onClick={() => staffCheckin(m)} className="rounded-lg border border-border px-2 py-1 text-[11px] font-bold">Check in</button>
                <select aria-label={`Change ${m.display_name}'s team`} value="" onChange={(e) => { const g = e.target.value; if (!g) return; const reason = window.prompt(`Reason for changing ${m.display_name}'s ${gl.toLowerCase()}? Points already earned stay with the old one.`); if (reason) act("set_group", { user_id: m.user_id, group_id: g === "none" ? "" : g, reason }, "Updated"); }} className="rounded-lg border border-border bg-background px-1 py-1 text-[11px]"><option value="">{gl}…</option><option value="none">None</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
                <button type="button" onClick={() => suspend(m)} className="rounded-lg border border-border px-2 py-1 text-[11px] font-bold">{m.status === "suspended" ? "Reinstate" : "Suspend"}</button>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Every adjustment, suspension, {gl.toLowerCase()} change and staff check-in is saved in the audit log with your name and the reason.</p>
      </section>
      )}
    </div>
  );
}
