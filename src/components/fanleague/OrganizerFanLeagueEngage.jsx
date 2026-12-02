import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, ExternalLink, Loader2, Plus, Star, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AWARDS, flAwardCandidates, flAwardSave, flChallengeEntries, flChallengeSave, flChallengeWinner, flChallenges, flFeed, flModerate, flPlayers, flWeekClose, flWeekPublish } from "@/lib/fanLeagueEngine";

const box = "rounded-2xl border border-border bg-card p-4";
const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";

// ======================= BANTA MODERATION =======================
export function BantaModeration({ league }) {
  const [view, setView] = useState("moderation");
  const { data = [], refetch, isLoading } = useQuery({ queryKey: ["fl", "mod", league.id, view], queryFn: () => flFeed(league.id, { sort: view === "moderation" ? "moderation" : "latest" }), refetchInterval: 30000 });
  const act = async (p, action) => {
    let reason = null;
    if (action === "remove") { reason = window.prompt("Reason for removing this post (saved in the audit log; its points are reversed):"); if (!reason) return; }
    try { await flModerate(p.id, action, reason); toast.success("Done"); refetch(); } catch (e) { toast.error(e.message); }
  };
  const rows = view === "moderation" ? data : data;
  return (
    <section className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-black">Banta moderation</p>
        <div className="flex gap-1 rounded-xl bg-secondary/50 p-1 text-xs font-bold">{[["moderation", "Reported, hidden & removed"], ["latest", "All published"]].map(([k, l]) => <button key={k} type="button" onClick={() => setView(k)} className={`min-h-9 rounded-lg px-3 ${view === k ? "bg-background" : ""}`}>{l}</button>)}</div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Posts publish automatically. Three reports hide a post until you review it. Removing a post reverses its points. Featured posts appear first in the feed.</p>
      <div className="mt-3 space-y-2">
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">{view === "moderation" ? "Nothing to review." : "No posts yet."}</p> : rows.map((p) => (
          <div key={p.id} className="flex gap-3 rounded-xl border border-border p-3">
            {p.thumb_url || p.photo_url ? <img src={p.thumb_url || p.photo_url} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" /> : null}
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-bold">{p.author}<span className="ml-2 text-xs font-normal text-muted-foreground">{p.kind}{p.team ? ` · ${p.team}` : ""}</span></p>
              {p.body && <p className="line-clamp-2 text-muted-foreground">{p.body}</p>}
              {p.video_url && <a href={p.video_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary"><ExternalLink className="h-3 w-3" />{p.platform}</a>}
              <p className="text-[11px] text-muted-foreground">{p.status}{p.reports ? ` · ${p.reports} report(s)` : ""} · {p.likes} likes · {p.comments} comments</p>
            </div>
            <div className="flex shrink-0 flex-col gap-1">
              {p.status !== "removed" && <button type="button" onClick={() => act(p, "remove")} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-bold text-red-500"><Trash2 className="h-3 w-3" />Remove</button>}
              {p.status !== "published" && <button type="button" onClick={() => act(p, "restore")} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-bold"><Undo2 className="h-3 w-3" />Restore</button>}
              {p.status === "published" && <button type="button" onClick={() => act(p, p.featured ? "unfeature" : "feature")} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-bold"><Star className="h-3 w-3" />{p.featured ? "Unfeature" : "Feature"}</button>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ======================= WEEKLY AWARDS =======================
const monday = (d = new Date()) => { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return x.toISOString().slice(0, 10); };
const STATUS = ["pending", "provisional", "announced", "contacted", "claimed", "redeemed", "unclaimed"];

export function AwardsManager({ league }) {
  const qc = useQueryClient();
  const [week, setWeek] = useState(monday());
  const { data, isLoading, refetch } = useQuery({ queryKey: ["fl", "cand", league.id, week], queryFn: () => flAwardCandidates(league.id, week) });
  const enabled = new Set(Array.isArray(league.awards) ? league.awards : AWARDS.map(([k]) => k));
  const shift = (n) => { const d = new Date(`${week}T12:00:00`); d.setDate(d.getDate() + n * 7); setWeek(d.toISOString().slice(0, 10)); };
  const [runBusy, setRunBusy] = useState("");
  const saved = data?.saved || [];
  const provisional = saved.filter((a) => a.status === "provisional").length;
  const closeWeek = async () => {
    if (data?.pending_checkins && !window.confirm(`${data.pending_checkins} check-in(s) from this week are still waiting for approval and don't count yet. Close the week anyway?`)) return;
    setRunBusy("close");
    try { const r = await flWeekClose(league.id, data.week_start); toast.success(`${r.provisional} provisional winner(s) picked. Review them, then publish.`); refetch(); } catch (e) { toast.error(e.message); } finally { setRunBusy(""); }
  };
  const publishWeek = async () => {
    if (!window.confirm("Publish all provisional winners? Once announced, winners can't be changed.")) return;
    setRunBusy("pub");
    try { const r = await flWeekPublish(league.id, data.week_start); toast.success(`${r.announced} winner(s) announced`); refetch(); qc.invalidateQueries({ queryKey: ["fl", "awards"] }); } catch (e) { toast.error(e.message); } finally { setRunBusy(""); }
  };
  return (
    <section className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-black"><Award className="h-4 w-4 text-primary" />Weekly awards</p>
        <div className="flex items-center gap-1 text-sm"><Button size="sm" variant="outline" onClick={() => shift(-1)}>‹</Button><span className="px-2 font-bold">{data?.week_start ? `${data.week_start} → ${data.week_end}` : week}</span><Button size="sm" variant="outline" onClick={() => shift(1)}>›</Button></div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">After Sunday: <b>Close the week</b> to pick provisional winners by the published rules (points, then exact predictions, then attendance, then who got there first). Provisional winners are private: check them, change one if needed, then <b>Publish</b>. Announced winners are locked. Then track the prize: contacted → claimed → redeemed.</p>
      {data && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <Button size="sm" disabled={!!runBusy || !data.closed} onClick={closeWeek}>{runBusy === "close" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Close week"}</Button>
        <Button size="sm" variant="outline" disabled={!!runBusy || !provisional} onClick={publishWeek}>{runBusy === "pub" ? <Loader2 className="h-4 w-4 animate-spin" /> : `Publish ${provisional || ""} winner${provisional === 1 ? "" : "s"}`}</Button>
        {!data.closed && <span className="text-muted-foreground">This week is still running.</span>}
        {data.pending_checkins > 0 && <span className="font-bold text-amber-500">{data.pending_checkins} check-in(s) waiting for approval</span>}
        {data.held_matches > 0 && <span className="font-bold text-amber-500">{data.held_matches} result(s) under review: prediction points held</span>}
      </div>}
      {isLoading ? <Loader2 className="mt-3 h-5 w-5 animate-spin" /> : (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {AWARDS.filter(([k]) => enabled.has(k)).map(([k, label, desc]) => <AwardCard key={k} league={league} week={data.week_start} cat={k} label={label} desc={desc} candidates={data[k] || []} saved={(data.saved || []).find((a) => a.category === k)} onSaved={() => { refetch(); qc.invalidateQueries({ queryKey: ["fl", "awards"] }); }} />)}
        </div>
      )}
    </section>
  );
}

function AwardCard({ league, week, cat, label, desc, candidates, saved, onSaved }) {
  const isTeam = cat === "best_group";
  const [winner, setWinner] = useState(saved ? (isTeam ? saved.winner_team_id : saved.winner_user_id) || "" : "");
  const [prize, setPrize] = useState(saved?.prize || "");
  const [sponsor, setSponsor] = useState(saved?.sponsor_name || "");
  const [deadline, setDeadline] = useState(saved?.claim_deadline || "");
  const [notes, setNotes] = useState(saved?.notes || "");
  const [busy, setBusy] = useState(false);
  const save = async (status) => {
    setBusy(true);
    try {
      await flAwardSave(league.id, { week_start: week, category: cat, status, prize, sponsor_name: sponsor, claim_deadline: deadline || null, notes, ...(isTeam ? { winner_team_id: winner } : { winner_user_id: winner }) });
      toast.success(status === "announced" ? `${label} announced` : "Saved"); onSaved();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const st = saved?.status || "pending";
  const locked = !["pending", "provisional"].includes(st);
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex items-start justify-between gap-2"><div><p className="font-black">{label}</p><p className="text-[11px] text-muted-foreground">{desc}</p></div><span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-black uppercase">{st}</span></div>
      <div className="mt-2 space-y-1">
        {candidates.length === 0 && <p className="text-xs text-muted-foreground">No qualifying activity this week yet.</p>}
        {candidates.map((c, i) => { const id = isTeam ? c.team_id : c.user_id; return (
          <label key={id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${locked ? "" : "cursor-pointer"} ${winner === id ? "bg-primary/15" : ""}`}><input type="radio" name={`${cat}-${week}`} disabled={locked} checked={winner === id} onChange={() => setWinner(id)} /><b className="w-4 text-muted-foreground">{i + 1}</b><span className="min-w-0 flex-1 truncate">{c.label}{c.team ? <span className="text-muted-foreground"> · {c.team}</span> : null}</span><span className="text-xs text-muted-foreground">{c.detail}</span></label>); })}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <input value={prize} onChange={(e) => setPrize(e.target.value)} placeholder="Prize (e.g. ₦5,000 airtime)" className="min-h-10 rounded-lg border border-border bg-background px-2 text-xs" />
        <input value={sponsor} onChange={(e) => setSponsor(e.target.value)} placeholder="Sponsor (optional)" className="min-h-10 rounded-lg border border-border bg-background px-2 text-xs" />
        <label className="text-[11px] text-muted-foreground">Claim by<input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-0.5 min-h-9 w-full rounded-lg border border-border bg-background px-2 text-xs" /></label>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes / proof of redemption link" className="mt-auto min-h-9 rounded-lg border border-border bg-background px-2 text-xs" />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {!locked ? (<><Button size="sm" variant="outline" disabled={busy} onClick={() => save(st)}>Save</Button><Button size="sm" disabled={busy || !winner} onClick={() => save("announced")}>Announce winner</Button></>)
          : STATUS.slice(3).map((s) => <Button key={s} size="sm" variant={s === st ? "default" : "outline"} disabled={busy} onClick={() => save(s)} className="capitalize">{s}</Button>)}
      </div>
      {st === "provisional" && <p className="mt-1 text-[10px] font-bold text-amber-500">Provisional: only you can see this until you publish.</p>}
      {locked && <p className="mt-1 text-[10px] text-muted-foreground">Announced: the winner is locked.</p>}
      {cat === "creator_of_week" && <p className="mt-1 text-[10px] text-muted-foreground">Announcing gives the winner {league.points?.creator_week ?? 25} Fan League points.</p>}
    </div>
  );
}

// ======================= CHALLENGES =======================
export function ChallengesManager({ league }) {
  const [creating, setCreating] = useState(false);
  const [judging, setJudging] = useState(null);
  const { data = [], refetch } = useQuery({ queryKey: ["fl", "org-ch", league.id], queryFn: () => flChallenges(league.id) });
  const close = async (c, status) => { try { await flChallengeSave(league.id, { id: c.id, status }); toast.success(status === "published" ? "Results published" : "Challenge closed"); refetch(); } catch (e) { toast.error(e.message); } };
  return (
    <section className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-black">Challenges & voting</p><Button size="sm" onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />New challenge</Button></div>
      {creating && <ChallengeForm league={league} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); refetch(); }} />}
      <div className="mt-3 divide-y divide-border/60">
        {data.length === 0 && <p className="py-3 text-sm text-muted-foreground">No challenges yet. Try a half-time quiz, a Player of the Week vote or a matchday photo challenge.</p>}
        {data.map((c) => (
          <div key={c.id} className="py-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1"><b>{c.title}</b><span className="ml-2 text-xs text-muted-foreground">{c.kind} · {c.entries} entries · ends {new Date(c.ends_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></span>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-black uppercase">{c.open ? "open" : c.status}</span>
              {c.status === "open" && <Button size="sm" variant="outline" onClick={() => close(c, "closed")}>Close now</Button>}
              {c.status !== "published" && ["vote", "poll", "quiz"].includes(c.kind) && <Button size="sm" variant="outline" onClick={() => close(c, "published")}>Publish results</Button>}
              {["photo", "video"].includes(c.kind) && <Button size="sm" variant="outline" onClick={() => setJudging(judging === c.id ? null : c.id)}>{c.winner ? `Winner: ${c.winner}` : "Pick winner"}</Button>}
            </div>
            {c.results && Object.keys(c.results).length > 0 && <p className="mt-1 text-xs text-muted-foreground">{Object.entries(c.results).map(([k, v]) => `${(c.config?.candidates || []).find((x) => x.id === k)?.name || k}: ${v}`).join(" · ")}</p>}
            {judging === c.id && <Judge league={league} c={c} onDone={() => { setJudging(null); refetch(); }} />}
          </div>
        ))}
      </div>
    </section>
  );
}

function Judge({ league, c, onDone }) {
  const { data = [], isLoading } = useQuery({ queryKey: ["fl", "entries", c.id], queryFn: () => flChallengeEntries(c.id) });
  const pick = async (e) => { if (!window.confirm(`Make ${e.fan} the winner? They get ${league.points?.challenge_win ?? 15} points.`)) return; try { await flChallengeWinner(c.id, e.user_id); toast.success("Winner published"); onDone(); } catch (err) { toast.error(err.message); } };
  if (isLoading) return <Loader2 className="mt-2 h-4 w-4 animate-spin" />;
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-3">
      {data.length === 0 && <p className="text-xs text-muted-foreground">No entries yet.</p>}
      {data.map((e) => (
        <div key={e.user_id} className="rounded-xl border border-border p-2 text-xs">
          {e.post?.thumb_url || e.post?.photo_url ? <img src={e.post.thumb_url || e.post.photo_url} alt="" className="mb-1 h-28 w-full rounded-lg object-cover" /> : e.post?.video_url ? <a href={e.post.video_url} target="_blank" rel="noopener noreferrer" className="mb-1 block text-primary">Watch on {e.post.platform}</a> : null}
          <p className="font-bold">{e.fan}</p><p className="text-muted-foreground">{e.post?.likes ?? 0} likes</p>
          <Button size="sm" className="mt-1 w-full" onClick={() => pick(e)}>Choose winner</Button>
        </div>
      ))}
    </div>
  );
}

function ChallengeForm({ league, onClose, onSaved }) {
  const [kind, setKind] = useState("quiz");
  const [f, setF] = useState({ title: "", description: "", points: league.points?.quiz ?? 5, ends_at: "", sponsor_name: "", results_hidden: true });
  const [questions, setQuestions] = useState([{ q: "", options: ["", ""], answer: 0 }]);
  const [options, setOptions] = useState(["", ""]);
  const [candidates, setCandidates] = useState([]);
  const [q, setQ] = useState("");
  const { data: players = [] } = useQuery({ queryKey: ["fl", "players", league.id, q], queryFn: () => flPlayers(league.id, q || null), enabled: kind === "vote" });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const config = kind === "quiz" ? { questions: questions.map((x) => ({ q: x.q.trim(), options: x.options.map((o) => o.trim()).filter(Boolean), answer: Number(x.answer) })) }
        : kind === "vote" ? { candidates } : kind === "poll" ? { options: options.map((o) => o.trim()).filter(Boolean) } : {};
      if (kind === "quiz" && config.questions.some((x) => !x.q || x.options.length < 2 || x.answer >= x.options.length)) throw new Error("Each question needs text, at least two options and a correct answer");
      await flChallengeSave(league.id, { kind, ...f, ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : "", config });
      toast.success("Challenge created"); onSaved();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 space-y-3 rounded-xl border border-primary/30 bg-primary/[.03] p-3">
      <div className="flex items-center justify-between"><p className="text-sm font-black">New challenge</p><button type="button" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button></div>
      <div className="flex flex-wrap gap-1">{[["quiz", "Quiz"], ["vote", "Player vote"], ["poll", "Poll"], ["photo", "Photo challenge"], ["video", "Video challenge"]].map(([k, l]) => <button key={k} type="button" onClick={() => { setKind(k); setF((x) => ({ ...x, points: k === "quiz" ? league.points?.quiz ?? 5 : x.points })); }} className={`min-h-9 rounded-lg px-3 text-xs font-bold ${kind === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{l}</button>)}</div>
      <label className="block text-xs font-bold">Title<input className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={kind === "vote" ? "Player of the Week" : kind === "quiz" ? "Half-time quiz" : "Best matchday photo"} /></label>
      <label className="block text-xs font-bold">Description<textarea rows={2} className={`${input} py-2`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-bold">Ends<input type="datetime-local" className={input} value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></label>
        <label className="text-xs font-bold">{kind === "quiz" ? "Points per correct answer" : "Points for taking part"}<input type="number" min={0} max={100} className={input} value={f.points} onChange={(e) => setF({ ...f, points: Number(e.target.value) || 0 })} /></label>
        <label className="text-xs font-bold">Sponsor (optional)<input className={input} value={f.sponsor_name} onChange={(e) => setF({ ...f, sponsor_name: e.target.value })} /></label>
        {["vote", "poll"].includes(kind) && <label className="flex items-center gap-2 pt-5 text-xs"><input type="checkbox" checked={f.results_hidden} onChange={(e) => setF({ ...f, results_hidden: e.target.checked })} />Hide results until you publish them</label>}
      </div>
      {kind === "quiz" && questions.map((x, i) => (
        <div key={i} className="rounded-lg border border-border p-2">
          <input className={input} value={x.q} placeholder={`Question ${i + 1}`} onChange={(e) => setQuestions((qs) => qs.map((y, j) => (j === i ? { ...y, q: e.target.value } : y)))} />
          {x.options.map((o, k) => <div key={k} className="mt-1 flex items-center gap-2"><input type="radio" name={`ans-${i}`} checked={x.answer === k} onChange={() => setQuestions((qs) => qs.map((y, j) => (j === i ? { ...y, answer: k } : y)))} aria-label="Correct answer" /><input className="min-h-9 flex-1 rounded-lg border border-border bg-background px-2 text-sm" value={o} placeholder={`Option ${k + 1}`} onChange={(e) => setQuestions((qs) => qs.map((y, j) => (j === i ? { ...y, options: y.options.map((z, m) => (m === k ? e.target.value : z)) } : y)))} /></div>)}
          <div className="mt-1 flex gap-2 text-xs"><button type="button" onClick={() => setQuestions((qs) => qs.map((y, j) => (j === i ? { ...y, options: [...y.options, ""] } : y)))} className="text-primary">+ option</button>{questions.length > 1 && <button type="button" onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))} className="text-red-500">remove question</button>}</div>
          <p className="mt-1 text-[10px] text-muted-foreground">Tick the correct answer. Answers are never shown to fans before the quiz ends.</p>
        </div>
      ))}
      {kind === "quiz" && <button type="button" onClick={() => setQuestions((qs) => [...qs, { q: "", options: ["", ""], answer: 0 }])} className="text-xs font-bold text-primary">+ Add question</button>}
      {kind === "poll" && <div className="space-y-1">{options.map((o, i) => <input key={i} className="min-h-9 w-full rounded-lg border border-border bg-background px-2 text-sm" value={o} placeholder={`Option ${i + 1}`} onChange={(e) => setOptions((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />)}<button type="button" onClick={() => setOptions((x) => [...x, ""])} className="text-xs font-bold text-primary">+ option</button></div>}
      {kind === "vote" && (
        <div>
          <p className="text-xs text-muted-foreground">Nominees come from the competition's registered players.</p>
          <div className="mt-1 flex flex-wrap gap-1">{candidates.map((c) => <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-1 text-xs">{c.name}<button type="button" onClick={() => setCandidates((x) => x.filter((y) => y.id !== c.id))} aria-label={`Remove ${c.name}`}><X className="h-3 w-3" /></button></span>)}</div>
          <input className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players" />
          <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-border">{players.filter((p) => !candidates.some((c) => c.id === p.id)).map((p) => <button key={p.id} type="button" onClick={() => setCandidates((x) => [...x, { id: p.id, name: p.name, team: p.team }])} className="flex w-full justify-between px-2 py-1.5 text-left text-xs hover:bg-secondary"><span>{p.name}</span><span className="text-muted-foreground">{p.team}</span></button>)}</div>
        </div>
      )}
      {["photo", "video"].includes(kind) && <p className="text-xs text-muted-foreground">Fans post on Banta and enter one of their {kind} posts. You pick the winner ({league.points?.challenge_win ?? 15} bonus points).</p>}
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create challenge"}</Button></div>
    </div>
  );
}
