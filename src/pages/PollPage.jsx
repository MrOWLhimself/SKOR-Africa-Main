import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2, Share2, Trophy, Vote } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { copyPollLink, getPublicPoll, nativeSharePoll, pct, shareTargets, trackPoll, votePoll } from "@/lib/polls";

export default function PollPage() {
  const { code } = useParams();
  const qc = useQueryClient();
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const { data: poll, isLoading, error } = useQuery({ queryKey: ["public-poll", code], queryFn: () => getPublicPoll(code), refetchInterval: 20000 });
  usePageMeta(poll ? { title: `${poll.question} | SKOR Africa`, description: `Vote now: ${poll.question} · ${poll.tournament?.name || ""}`, image: poll.tournament?.logo_url || undefined, url: `https://skor.africa/poll/${code}` } : {});
  useEffect(() => { if (poll?.id) trackPoll(poll.id, "view"); }, [poll?.id]);
  useEffect(() => { if (poll?.my_vote) setPicked(poll.my_vote); }, [poll?.my_vote]);

  if (isLoading) return <Shell><Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /></Shell>;
  if (error || !poll) return <Shell><h1 className="text-2xl font-black">Poll not found</h1><p className="mt-2 text-sm text-muted-foreground">This poll may have been removed or hidden by the organiser.</p></Shell>;

  const voted = Array.isArray(poll.my_vote) && poll.my_vote.length > 0;
  const locked = voted && !poll.allow_vote_change; // organiser decides whether votes can be changed
  const canVote = poll.open && !locked;
  const total = Number(poll.total_votes || 0);
  const showResults = Array.isArray(poll.results);
  const toggle = (id) => setPicked((p) => (poll.allow_multiple ? (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]) : [id]));
  const submit = async () => {
    if (!picked.length) { toast.error("Choose an option"); return; }
    setBusy(true);
    try { const next = await votePoll(poll.id, picked); qc.setQueryData(["public-poll", code], next); toast.success(voted ? "Vote updated" : "Vote counted"); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const resultFor = (id) => poll.results?.find((r) => r.id === id)?.votes || 0;
  const leader = showResults ? Math.max(0, ...poll.results.map((r) => r.votes)) : 0;

  return (
    <Shell>
      {poll.tournament?.name && (
        <Link to={poll.tournament.slug ? `/competition/${poll.tournament.slug}` : "#"} className="mb-4 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary">
          {poll.tournament.logo_url ? <img src={poll.tournament.logo_url} alt="" className="h-6 w-6 rounded object-cover" /> : <Trophy className="h-4 w-4" />}{poll.tournament.name}
        </Link>
      )}
      <p className="text-[11px] font-black uppercase tracking-[.2em] text-muted-foreground">{poll.poll_type === "voting" ? "Player vote" : "Fan poll"} · {poll.open ? "Voting open" : "Voting closed"}</p>
      <h1 className="mt-2 text-2xl font-black leading-tight sm:text-3xl">{poll.question}</h1>
      {poll.description && <p className="mt-2 text-sm text-muted-foreground">{poll.description}</p>}

      <div className="mt-5 space-y-2">
        {poll.options.map((o) => {
          const on = picked.includes(o.id);
          const v = resultFor(o.id), share = pct(v, total);
          return (
            <button key={o.id} type="button" disabled={!canVote || busy} onClick={() => toggle(o.id)} aria-pressed={on}
              className={`relative w-full overflow-hidden rounded-2xl border p-4 text-left transition ${on ? "border-primary" : "border-border hover:border-primary/40"} disabled:cursor-default`}>
              {showResults && <span aria-hidden="true" className={`absolute inset-y-0 left-0 ${v === leader && v > 0 ? "bg-primary/25" : "bg-white/[.06]"}`} style={{ width: `${share}%` }} />}
              <span className="relative flex items-center gap-3">
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{on && <Check className="h-3.5 w-3.5" />}</span>
                <span className="min-w-0 flex-1 font-semibold">{o.text}</span>
                {showResults && <span className="font-mono text-sm font-black tabular-nums">{share}%</span>}
              </span>
            </button>
          );
        })}
      </div>

      {locked && poll.open && <p className="mt-4 rounded-xl border border-border bg-card p-3 text-center text-sm text-muted-foreground">Your vote is in. Votes cannot be changed in this poll.</p>}
      {canVote && <button type="button" onClick={submit} disabled={busy || !picked.length} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-black text-primary-foreground disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Vote className="h-4 w-4" />}{voted ? "Change my vote" : "Vote"}</button>}
      <p className="mt-3 text-center text-xs text-muted-foreground">{total.toLocaleString()} vote{total === 1 ? "" : "s"}{!showResults ? " · results show after you vote" : ""}{poll.closes_at ? ` · closes ${new Date(poll.closes_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : ""}</p>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-black"><Share2 className="h-4 w-4 text-primary" />Share this poll</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {shareTargets(poll.share_code, poll.question).map((t) => (
            <a key={t.key} href={t.href} target="_blank" rel="noopener noreferrer" onClick={() => trackPoll(poll.id, "share", t.key)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border text-sm font-bold hover:border-primary/50">{t.label}</a>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => copyPollLink(poll.id, poll.share_code).then(() => toast.success("Link copied"), () => toast.error("Could not copy"))} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-bold"><Copy className="h-4 w-4" />Copy link</button>
          <button type="button" onClick={() => nativeSharePoll(poll.id, poll.share_code, poll.question).then((ok) => { if (!ok) toast.message("Use one of the buttons above to share"); })} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-bold"><Share2 className="h-4 w-4" />More…</button>
        </div>
      </div>

      {poll.more?.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">More polls</p>
          <div className="space-y-2">{poll.more.map((m) => <Link key={m.share_code} to={`/poll/${m.share_code}`} className="block rounded-xl border border-border p-3 text-sm font-semibold hover:border-primary/40">{m.question}</Link>)}</div>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }) {
  return <div className="min-h-screen bg-background px-4 pb-24 pt-6"><div className="mx-auto max-w-xl">{children}</div></div>;
}
