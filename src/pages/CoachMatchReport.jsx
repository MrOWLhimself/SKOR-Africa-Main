import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Loader2, Lock, Star } from "lucide-react";
import { toast } from "sonner";
import { coachMatchReport, coachSquad, saveCoachMatchReport } from "@/lib/coach";

const DRAFT = (m, t) => `skor-coach-report:${m}:${t}`;

/** After the match: rate players 1-5 and keep private notes. Drafts are kept on the phone until saved. */
export default function CoachMatchReport() {
  const [params] = useSearchParams();
  const matchId = params.get("match"), teamId = params.get("team");
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["coach-match-report", matchId, teamId], queryFn: () => coachMatchReport(matchId, teamId), enabled: !!matchId && !!teamId });
  const needSquad = !!data && !(data.players || []).length;
  const { data: squad } = useQuery({ queryKey: ["coach-squad", teamId], queryFn: () => coachSquad(teamId), enabled: needSquad, staleTime: 60_000 });
  const [notes, setNotes] = useState("");
  const [ratings, setRatings] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(DRAFT(matchId, teamId)) || "null"); } catch { /* storage blocked */ }
    setNotes(draft?.notes ?? data.notes ?? "");
    setRatings(draft?.ratings ?? data.ratings ?? {});
  }, [data, matchId, teamId]);

  const keep = (n, r) => { try { localStorage.setItem(DRAFT(matchId, teamId), JSON.stringify({ notes: n, ratings: r })); } catch { /* storage blocked */ } };
  const rate = (id, value) => { const next = { ...ratings, [id]: ratings[id] === value ? undefined : value }; Object.keys(next).forEach((k) => next[k] === undefined && delete next[k]); setRatings(next); keep(notes, next); };
  const save = async () => {
    setBusy(true);
    try {
      await saveCoachMatchReport(matchId, teamId, notes, ratings);
      try { localStorage.removeItem(DRAFT(matchId, teamId)); } catch { /* storage blocked */ }
      qc.invalidateQueries({ queryKey: ["coach-match-report", matchId, teamId] });
      qc.invalidateQueries({ queryKey: ["coach-squad", teamId] });
      toast.success("Match report saved.");
    } catch (e) { toast.error(`${e.message || "Not saved"}. Your draft is kept on this phone.`); }
    finally { setBusy(false); }
  };

  if (!matchId || !teamId) return <Shell><p className="text-sm text-muted-foreground">Open this page from your coach home.</p></Shell>;
  if (isLoading) return <Shell><Loader2 className="h-6 w-6 animate-spin text-primary" /></Shell>;
  if (error) return <Shell><p className="text-sm text-red-400">{error.message}</p></Shell>;
  const m = data.match;
  const players = (data.players || []).length ? data.players : (squad?.players || []).filter((p) => !p.suspended).map((p) => ({ id: p.id, name: p.name, number: p.number }));
  const score = m.home_score != null && m.away_score != null ? `${m.home} ${m.home_score}–${m.away_score} ${m.away}` : `${m.home} v ${m.away}`;

  return (
    <Shell>
      <Link to="/coach" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground"><ChevronLeft className="h-4 w-4" />Coach home</Link>
      <header><p className="text-[11px] font-black uppercase tracking-[.18em] text-primary">{[m.round, String(m.status || "").toLowerCase() === "completed" ? "Full time" : null].filter(Boolean).join(" · ") || "Match report"}</p><h1 className="font-heading text-4xl leading-none">{score}</h1></header>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="text-[11px] font-black uppercase tracking-[.18em] text-muted-foreground">Rate your players</h2>
        {!players.length && <p className="mt-3 text-sm text-muted-foreground">No lineup was recorded for this match.</p>}
        <div className="mt-1 divide-y divide-border/60">
          {players.map((p) => (
            <div key={p.id} className="flex items-center gap-3 py-2.5">
              <span className="w-7 shrink-0 text-center font-heading text-xl text-muted-foreground">{p.number || "–"}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-bold">{p.name}{p.starting === false && <span className="ml-1.5 text-xs font-normal text-muted-foreground">sub</span>}</span>
              <span className="flex" role="radiogroup" aria-label={`Rating for ${p.name}`}>
                {[1, 2, 3, 4, 5].map((v) => <button key={v} type="button" role="radio" aria-checked={ratings[p.id] === v} aria-label={`${v} of 5`} onClick={() => rate(p.id, v)} className="grid h-9 w-8 place-items-center"><Star className={`h-5 w-5 ${(ratings[p.id] || 0) >= v ? "fill-primary text-primary" : "text-white/20"}`} /></button>)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[.18em] text-muted-foreground"><Lock className="h-3 w-3" />Match notes · only your team's staff see these</h2>
        <textarea value={notes} maxLength={4000} onChange={(e) => { setNotes(e.target.value); keep(e.target.value, ratings); }} rows={6} placeholder="What worked, what didn't, what to train this week" className="mt-2 w-full rounded-xl border border-border bg-background p-3 text-sm" />
      </section>

      <button type="button" disabled={busy || !data.can_edit} onClick={save} className="min-h-12 w-full rounded-xl bg-primary text-sm font-black text-primary-foreground disabled:opacity-60">{busy ? "Saving…" : "Save report"}</button>
      {data.updated_at && <p className="text-center text-xs text-muted-foreground">Last saved {new Date(data.updated_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}
    </Shell>
  );
}

function Shell({ children }) { return <main className="mx-auto max-w-3xl space-y-4 px-4 py-6 pb-28">{children}</main>; }
