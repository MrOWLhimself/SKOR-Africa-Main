import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, Camera, CheckCircle2, Clock, ExternalLink, Flag, Heart, ImagePlus, Link2, Loader2, MessageCircle, Send, Share2, Star, Type, Vote } from "lucide-react";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import { renderAwardCard, renderBantaCard } from "@/lib/shareCards";
import { AWARDS, flChallengeEnter, flChallenges, flComment, flComments, flFeed, flFixtures, flPostCreate, flReact, flReport, flAwards, processAndUploadPhoto } from "@/lib/fanLeagueEngine";

const card = "rounded-3xl border border-white/10 bg-[#0D1310] p-4";
const ago = (t) => { const s = (Date.now() - new Date(t).getTime()) / 1000; return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };
const KINDS = [["text", "Update", Type], ["photo", "Photo", Camera], ["video", "Video link", Link2], ["report", "Fan report", MessageCircle]];

// ======================= BANTA =======================
export function BantaTab({ league, me, groups }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState({ kind: null, team: null, sort: "latest" });
  const { data: feed = [], isLoading } = useQuery({ queryKey: ["fl", "feed", league.id, filter], queryFn: () => flFeed(league.id, filter), refetchInterval: 30000 });
  const pts = league.points || {};
  return (
    <div className="space-y-3">
      {me && me.status === "active" ? <Composer league={league} onPosted={() => qc.invalidateQueries({ queryKey: ["fl"] })} /> : <p className={`${card} text-sm text-white/55`}>Join the Fan League to post on Banta.</p>}
      <p className="text-[11px] text-white/45">Points: photo {pts.photo ?? 3} · social video {pts.video ?? 10} · fan report {pts.report ?? 10} (daily caps apply). Posts go live straight away; spam or abuse is removed and its points reversed.</p>
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {[["latest", "Latest"], ["popular", "Popular"]].map(([k, l]) => <button key={k} type="button" onClick={() => setFilter((f) => ({ ...f, sort: k }))} className={`min-h-9 shrink-0 rounded-xl px-3 text-xs font-black ${filter.sort === k ? "bg-white text-black" : "bg-white/[.07] text-white/70"}`}>{l}</button>)}
        {[[null, "All"], ["photo", "Photos"], ["video", "Videos"], ["report", "Reports"], ["text", "Updates"]].map(([k, l]) => <button key={String(k)} type="button" onClick={() => setFilter((f) => ({ ...f, kind: k }))} className={`min-h-9 shrink-0 rounded-xl px-3 text-xs font-black ${filter.kind === k ? "bg-[#BFFE00] text-black" : "bg-white/[.07] text-white/70"}`}>{l}</button>)}
        <select aria-label="Filter by team" value={filter.team || ""} onChange={(e) => setFilter((f) => ({ ...f, team: e.target.value || null }))} className="min-h-9 shrink-0 rounded-xl bg-white/[.07] px-2 text-xs font-bold text-white"><option value="">All teams</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      </div>
      {isLoading ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#BFFE00]" /> : feed.length === 0 ? <p className={`${card} text-center text-sm text-white/50`}>No posts yet. Be the first to share a matchday moment.</p>
        : feed.map((p) => <PostCard key={p.id} post={p} me={me} league={league} />)}
    </div>
  );
}

function Composer({ league, onPosted }) {
  const [kind, setKind] = useState("text");
  const [body, setBody] = useState("");
  const [video, setVideo] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [match, setMatch] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: fx } = useQuery({ queryKey: ["fl", "fixtures", league.id], queryFn: () => flFixtures(league.id), staleTime: 60000 });
  const matches = [...(fx?.recent || []), ...(fx?.upcoming || []).slice(0, 6)];
  const reset = () => { setBody(""); setVideo(""); setFile(null); setPreview(null); };
  const submit = async () => {
    setBusy(true);
    try {
      let photo = null, thumb = null;
      if (kind === "photo") { if (!file) throw new Error("Choose a photo"); ({ photo, thumb } = await processAndUploadPhoto(file)); }
      const r = await flPostCreate(league.id, { kind, body: body || null, photo, thumb, video: kind === "video" ? video : null, match: match || null });
      toast.success(r.points ? `Posted · +${r.points} points` : "Posted");
      reset(); onPosted();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className={card}>
      <div className="grid grid-cols-4 gap-1">{KINDS.map(([k, l, Icon]) => <button key={k} type="button" onClick={() => setKind(k)} className={`inline-flex min-h-10 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-black ${kind === k ? "bg-[#BFFE00] text-black" : "bg-white/[.05] text-white/60"}`}><Icon className="h-4 w-4" />{l}</button>)}</div>
      {kind === "photo" && (
        <label className="mt-3 grid min-h-28 cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-white/15 text-sm text-white/50">
          {preview ? <img src={preview} alt="Selected" className="max-h-64 w-full object-cover" /> : <span className="flex flex-col items-center gap-1"><ImagePlus className="h-6 w-6" />Choose a matchday photo (JPEG, PNG, WebP · max 10 MB)</span>}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setPreview(URL.createObjectURL(f)); } }} />
        </label>
      )}
      {kind === "video" && <input value={video} onChange={(e) => setVideo(e.target.value)} placeholder="Paste a public TikTok, Instagram, Facebook, X or YouTube link" className="mt-3 min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white" />}
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={kind === "report" ? 5 : 2} maxLength={2000} placeholder={kind === "report" ? "Write your match report (at least 200 characters)…" : kind === "text" ? "What's happening at the ground?" : "Add a caption (optional)"} className="mt-3 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white" />
      {kind === "report" && <p className="text-right text-[10px] text-white/40">{body.trim().length}/200</p>}
      <div className="mt-2 flex gap-2">
        <select aria-label="Match" value={match} onChange={(e) => setMatch(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-2 text-xs text-white"><option value="">No match</option>{matches.map((m) => <option key={m.id} value={m.id}>{m.home} vs {m.away}</option>)}</select>
        <button type="button" disabled={busy} onClick={submit} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Post</button>
      </div>
    </div>
  );
}

function PostCard({ post, me, league }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState({ liked: post.liked, likes: post.likes });
  const { data: comments = [], refetch } = useQuery({ queryKey: ["fl", "comments", post.id], queryFn: () => flComments(post.id), enabled: open });
  const like = async () => { if (!me) { toast("Join the Fan League to react"); return; } try { setState(await flReact(post.id)); } catch (e) { toast.error(e.message); } };
  const send = async () => { if (!text.trim()) return; try { await flComment(post.id, text); setText(""); refetch(); qc.invalidateQueries({ queryKey: ["fl", "feed"] }); } catch (e) { toast.error(e.message); } };
  const report = async () => { const reason = window.prompt("Why are you reporting this post?"); if (reason === null) return; try { await flReport(post.id, reason); toast.success("Reported. A moderator will review it."); } catch (e) { toast.error(e.message); } };
  const share = async () => { const url = `${window.location.origin}/fan-league/${league.slug}?tab=banta`; try { if (navigator.share) await navigator.share({ title: league.name, text: post.body || "Banta on SKOR Africa", url }); else { await navigator.clipboard.writeText(url); toast.success("Link copied"); } } catch { /* cancelled */ } };
  return (
    <article className={`${card} ${post.featured ? "border-[#BFFE00]/50" : ""}`}>
      <div className="flex items-start gap-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-black">{String(post.author || "?").slice(0, 2).toUpperCase()}</span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-black">{post.author}{post.featured && <Star className="ml-1 inline h-3.5 w-3.5 fill-[#BFFE00] text-[#BFFE00]" />}</p><p className="truncate text-[11px] text-white/45">{[post.team, post.match, ago(post.at)].filter(Boolean).join(" · ")}</p></div>
        <span className="shrink-0 rounded-lg bg-white/[.06] px-2 py-0.5 text-[10px] font-black uppercase text-white/50">{post.kind === "video" ? post.platform : post.kind === "report" ? "Fan report" : post.kind === "photo" ? "Photo" : "Update"}</span>
      </div>
      {post.body && <p className="mt-2 whitespace-pre-wrap text-sm text-white/85">{post.body}</p>}
      {post.photo_url && <img src={post.thumb_url || post.photo_url} data-full={post.photo_url} alt={post.body ? post.body.slice(0, 80) : `Photo by ${post.author}`} loading="lazy" onClick={(e) => { e.currentTarget.src = post.photo_url; }} className="mt-3 max-h-[420px] w-full cursor-zoom-in rounded-2xl object-cover" />}
      {post.video_url && <a href={post.video_url} target="_blank" rel="noopener noreferrer" className="mt-3 flex items-center gap-3 rounded-2xl border border-white/10 bg-black/30 p-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#BFFE00] text-black"><ExternalLink className="h-5 w-5" /></span><span className="min-w-0"><span className="block text-sm font-black">Watch on {post.platform}</span><span className="block truncate text-[11px] text-white/45">{post.video_url}</span></span></a>}
      <div className="mt-3 flex items-center gap-1 text-xs font-bold text-white/60">
        <button type="button" onClick={like} className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2 ${state.liked ? "text-[#BFFE00]" : ""}`}><Heart className={`h-4 w-4 ${state.liked ? "fill-[#BFFE00]" : ""}`} />{state.likes}</button>
        <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2"><MessageCircle className="h-4 w-4" />{post.comments}</button>
        <button type="button" onClick={share} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2"><Share2 className="h-4 w-4" />Link</button>
        <ShareImageButton render={() => renderBantaCard({ league: league.name, logo: league.logo_url, author: post.author, team: post.team, kind: post.kind, body: post.body, photo: post.photo_url, platform: post.platform, match: post.match, likes: state.likes, comments: post.comments })} title={`Banta · ${league.name}`} url={`${window.location.origin}/fan-league/${league.slug}?tab=banta`} filename={`banta-${post.id.slice(0, 8)}.png`} label="Card" className="!min-h-9 !border-0 !px-2 !text-xs !font-bold !text-white/60" />
        {!post.mine && <button type="button" onClick={report} className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-white/40"><Flag className="h-3.5 w-3.5" />Report</button>}
      </div>
      {open && (
        <div className="mt-2 space-y-2 border-t border-white/[.06] pt-2">
          {comments.map((c) => <p key={c.id} className="text-sm"><b>{c.author}</b> <span className="text-white/75">{c.body}</span> <span className="text-[10px] text-white/35">{ago(c.at)}</span></p>)}
          {me && <div className="flex gap-2"><input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Add a comment" className="min-h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white" /><button type="button" onClick={send} className="rounded-xl bg-white/10 px-3 text-xs font-black">Send</button></div>}
        </div>
      )}
    </article>
  );
}

// ======================= CHALLENGES =======================
export function ChallengesTab({ league, me }) {
  const { data = [], isLoading, refetch } = useQuery({ queryKey: ["fl", "challenges", league.id, me?.display_name], queryFn: () => flChallenges(league.id), refetchInterval: 60000 });
  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#BFFE00]" />;
  if (!data.length) return <p className={`${card} text-center text-sm text-white/50`}>No challenges yet. Quizzes, player votes and photo challenges will appear here.</p>;
  return <div className="space-y-3">{data.map((c) => <ChallengeCard key={c.id} c={c} me={me} league={league} onDone={refetch} />)}</div>;
}

function ChallengeCard({ c, me, league, onDone }) {
  const qc = useQueryClient();
  const [answers, setAnswers] = useState([]);
  const [choice, setChoice] = useState("");
  const [postId, setPostId] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: myPosts = [] } = useQuery({ queryKey: ["fl", "myposts", league.id, c.kind], queryFn: () => flFeed(league.id, { kind: c.kind }).then((r) => r.filter((p) => p.mine)), enabled: !!me && c.open && !c.mine && ["photo", "video"].includes(c.kind) });
  const enter = async () => {
    setBusy(true);
    try {
      const r = await flChallengeEnter(c.id, c.kind === "quiz" ? { answers } : ["vote", "poll"].includes(c.kind) ? { choice } : { post_id: postId });
      toast.success(c.kind === "quiz" ? `${r.correct}/${r.total} correct · +${r.points} points` : r.points ? `Entered · +${r.points} points` : "Entered");
      onDone(); qc.invalidateQueries({ queryKey: ["fl", "get"] });
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const Icon = c.kind === "quiz" ? CheckCircle2 : c.kind === "vote" || c.kind === "poll" ? Vote : c.kind === "photo" ? Camera : Link2;
  const total = c.results ? Object.values(c.results).reduce((a, b) => a + Number(b), 0) : 0;
  const optionsList = c.kind === "vote" ? (c.config?.candidates || []).map((x) => [x.id, `${x.name}${x.team ? ` · ${x.team}` : ""}`]) : (c.config?.options || []).map((x) => [x, x]);
  return (
    <section className={card}>
      <div className="flex items-start gap-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#BFFE00]/15 text-[#BFFE00]"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1"><p className="font-black">{c.title}</p><p className="text-[11px] text-white/45">{{ quiz: "Quiz", vote: "Player vote", poll: "Poll", photo: "Photo challenge", video: "Video challenge" }[c.kind]} · {c.points ? (c.kind === "quiz" ? `${c.points} pts per correct answer` : `${c.points} pts for taking part`) : "No entry points"}{c.sponsor ? ` · by ${c.sponsor}` : ""}</p></div>
        <span className={`shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-black ${c.open ? "bg-[#BFFE00] text-black" : "bg-white/10 text-white/50"}`}>{c.open ? "OPEN" : c.status === "published" ? "RESULTS" : "CLOSED"}</span>
      </div>
      {c.description && <p className="mt-2 text-sm text-white/70">{c.description}</p>}
      <p className="mt-1 flex items-center gap-1 text-[11px] text-white/40"><Clock className="h-3 w-3" />{c.open ? "Closes" : "Closed"} {new Date(c.ends_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {c.entries} entries</p>
      {c.winner && <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-[#BFFE00]/10 px-3 py-2 text-sm font-bold text-[#D9FF74]"><Award className="h-4 w-4" />Winner: {c.winner}</p>}

      {c.mine ? <p className="mt-3 flex items-center gap-1.5 text-sm font-bold text-[#D9FF74]"><CheckCircle2 className="h-4 w-4" />You took part{c.kind === "quiz" ? ` · ${c.mine.correct} correct` : ""}{c.mine.points ? ` · +${c.mine.points}` : ""}</p>
        : c.open && me ? (
          <div className="mt-3 space-y-3">
            {c.kind === "quiz" && (c.config?.questions || []).map((q, i) => (
              <div key={i}><p className="text-sm font-bold">{i + 1}. {q.q}</p><div className="mt-1 grid gap-1">{(q.options || []).map((o, j) => <button key={j} type="button" onClick={() => setAnswers((a) => { const n = [...a]; n[i] = j; return n; })} className={`min-h-10 rounded-xl px-3 text-left text-sm ${answers[i] === j ? "bg-[#BFFE00] font-black text-black" : "bg-white/[.05]"}`}>{o}</button>)}</div></div>
            ))}
            {["vote", "poll"].includes(c.kind) && <div className="grid gap-1">{optionsList.map(([v, l]) => <button key={v} type="button" onClick={() => setChoice(v)} className={`min-h-10 rounded-xl px-3 text-left text-sm ${choice === v ? "bg-[#BFFE00] font-black text-black" : "bg-white/[.05]"}`}>{l}</button>)}</div>}
            {["photo", "video"].includes(c.kind) && (myPosts.length ? <select value={postId} onChange={(e) => setPostId(e.target.value)} className="min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-2 text-sm text-white"><option value="">Choose one of your {c.kind} posts</option>{myPosts.map((p) => <option key={p.id} value={p.id}>{(p.body || p.platform || "Post").slice(0, 60)} · {ago(p.at)}</option>)}</select>
              : <p className="text-sm text-white/55">Post a {c.kind === "photo" ? "photo" : "video link"} on Banta first, then come back to enter it.</p>)}
            <button type="button" disabled={busy || (c.kind === "quiz" ? answers.filter((a) => a !== undefined).length !== (c.config?.questions || []).length : ["vote", "poll"].includes(c.kind) ? !choice : !postId)} onClick={enter} className="min-h-11 w-full rounded-xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-40">{c.kind === "vote" ? "Cast my vote" : c.kind === "poll" ? "Vote" : c.kind === "quiz" ? "Submit answers" : "Enter challenge"}</button>
            <p className="text-[10px] text-white/40">One entry per fan. {["vote", "poll"].includes(c.kind) ? "Votes can't be changed." : ""}</p>
          </div>
        ) : !me && c.open ? <p className="mt-3 text-sm text-white/50">Join the Fan League to take part.</p> : null}

      {c.results && total > 0 && (
        <div className="mt-3 space-y-1.5">{optionsList.map(([v, l]) => { const n = Number(c.results[v] || 0); const pct = Math.round((n / total) * 100); return (
          <div key={v}><div className="flex justify-between text-xs"><span className="truncate">{l}</span><b>{pct}%</b></div><div className="mt-0.5 h-2 rounded-full bg-white/10"><div className="h-2 rounded-full bg-[#BFFE00]" style={{ width: `${pct}%` }} /></div></div>); })}</div>
      )}
      {c.answers && c.kind === "quiz" && <p className="mt-2 text-[11px] text-white/45">Answers: {c.answers.map((a, i) => `${i + 1}. ${c.config?.questions?.[i]?.options?.[a] ?? "-"}`).join(" · ")}</p>}
    </section>
  );
}

// ======================= WEEKLY AWARDS =======================
export function AwardsTab({ league }) {
  const { data = [], isLoading } = useQuery({ queryKey: ["fl", "awards", league.id], queryFn: () => flAwards(league.id) });
  const label = Object.fromEntries(AWARDS.map(([k, l]) => [k, l]));
  const weeks = data.reduce((acc, a) => { (acc[a.week_start] ||= []).push(a); return acc; }, {});
  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#BFFE00]" />;
  return (
    <div className="space-y-3">
      <p className="text-xs text-white/50">Weekly awards run Monday to Sunday: {AWARDS.map(([, l]) => l).join(", ")}.</p>
      {Object.keys(weeks).length === 0 ? <p className={`${card} text-center text-sm text-white/50`}>The first winners will be announced at the end of the week.</p>
        : Object.entries(weeks).map(([wk, list]) => (
          <section key={wk} className={card}>
            <p className="text-xs font-black uppercase tracking-widest text-[#BFFE00]">Week of {new Date(`${wk}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>
            <div className="mt-2 divide-y divide-white/[.06]">{list.map((a) => (
              <div key={a.category} className={`flex items-center gap-3 py-2.5 ${a.mine ? "rounded-xl bg-[#BFFE00]/10 px-2" : ""}`}>
                <Award className="h-5 w-5 shrink-0 text-[#BFFE00]" />
                <span className="min-w-0 flex-1"><span className="block text-[11px] text-white/45">{label[a.category]}</span><span className="block truncate font-black">{a.winner}{a.mine ? " (you!)" : ""}</span>{a.prize && <span className="block truncate text-[11px] text-white/55">{a.prize}{a.sponsor ? ` · by ${a.sponsor}` : ""}</span>}</span>
                {a.mine && a.status === "announced" && <span className="shrink-0 text-[10px] text-white/50">The organiser will contact you{a.claim_deadline ? ` · claim by ${a.claim_deadline}` : ""}</span>}
                <ShareImageButton render={() => renderAwardCard({ competition: league.name, award: label[a.category], name: a.winner, team: a.team, line: `Week of ${new Date(`${wk}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`, sponsor: a.sponsor })} title={`${label[a.category]}: ${a.winner}`} url={`${window.location.origin}/fan-league/${league.slug}?tab=awards`} filename={`${a.category}-${wk}.png`} label="Card" className="!min-h-8 shrink-0 !rounded-lg !border-white/15 !px-2 !text-[10px]" />
              </div>
            ))}</div>
          </section>
        ))}
    </div>
  );
}
