import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Download, Lightbulb, Loader2 } from "lucide-react";
import { opponentReport, scoutInsights } from "@/lib/coach";

const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const resCls = { W: "bg-emerald-500 text-black", D: "bg-amber-400 text-black", L: "bg-red-500 text-white" };

function Card({ title, children }) { return <section className="break-inside-avoid rounded-2xl border border-border bg-card p-4"><h2 className="text-xs font-black uppercase tracking-[.18em] text-primary">{title}</h2><div className="mt-2">{children}</div></section>; }
function Num({ v, l }) { return <div className="rounded-xl bg-secondary/60 p-2 text-center"><p className="text-xl font-black">{v}</p><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{l}</p></div>; }
function Split({ label, a, b, aLabel, bLabel }) {
  const total = a + b;
  return (
    <div className="text-sm"><p className="font-bold">{label}</p>
      {total === 0 ? <p className="text-xs text-muted-foreground">No goals with a recorded minute.</p> : <>
        <div className="mt-1 flex h-3 overflow-hidden rounded-full bg-secondary"><div className="bg-primary" style={{ width: `${(100 * a) / total}%` }} /><div className="bg-primary/35" style={{ width: `${(100 * b) / total}%` }} /></div>
        <p className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{aLabel}: <b className="text-foreground">{a}</b></span><span>{bLabel}: <b className="text-foreground">{b}</b></span></p>
      </>}
    </div>
  );
}

/** Opponent scout report for one fixture, for the coach / manager of the team in ?team=. */
export default function OpponentReport() {
  const [params] = useSearchParams();
  const match = params.get("match"), team = params.get("team");
  const { data: r, isLoading, error } = useQuery({ queryKey: ["opponent-report", match, team], queryFn: () => opponentReport(match, team), enabled: !!match && !!team, retry: false });
  if (isLoading) return <Shell><Loader2 className="h-6 w-6 animate-spin text-primary" /></Shell>;
  if (error) return <Shell><p className="text-sm text-red-400">{error.message}</p></Shell>;
  if (!r?.opponent) return <Shell><p className="text-sm text-muted-foreground">{r?.note || "No report available."}</p></Shell>;
  const o = r.opponent, rec = r.record || {}, t = r.goal_timing || {}, insights = scoutInsights(r);
  return (
    <Shell>
      <div className="flex items-center gap-2 print:hidden">
        <Link to="/coach" className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border px-3 text-xs font-bold"><ChevronLeft className="h-4 w-4" />Coach</Link>
        <button type="button" onClick={() => window.print()} className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-bold"><Download className="h-4 w-4" />Save as PDF</button>
      </div>
      <header>
        <p className="text-xs font-black uppercase tracking-[.2em] text-primary">Scout report</p>
        <h1 className="font-heading text-3xl">{o.name}</h1>
        <p className="text-sm text-muted-foreground">{[r.match.round, `${day(r.match.date)}${r.match.time ? ` · ${r.match.time}` : ""}`, r.match.venue, o.position && `${o.position}th in the table`].filter(Boolean).join(" · ")}</p>
      </header>
      {insights.length > 0 && <Card title="What to know"><ul className="space-y-2 text-sm">{insights.map((x, i) => <li key={i} className="flex gap-2"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{x}</span></li>)}</ul></Card>}
      <Card title="Record this competition">
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          <Num v={rec.p} l="Played" /><Num v={rec.w} l="Won" /><Num v={rec.d} l="Drawn" /><Num v={rec.l} l="Lost" /><Num v={rec.gf} l="Scored" /><Num v={rec.ga} l="Conceded" /><Num v={rec.clean_sheets} l="Clean sheets" /><Num v={rec.failed_to_score} l="No goal" />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">{(r.form || []).map((f, i) => <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-xs"><b className={`grid h-5 w-5 place-items-center rounded ${resCls[f.res]}`}>{f.res}</b>{f.gf}-{f.ga} vs {f.vs}</span>)}</div>
      </Card>
      <Card title="When they score and concede">
        <div className="grid gap-4 sm:grid-cols-2">
          <Split label="Goals scored" a={+t.scored_first_half || 0} b={+t.scored_second_half || 0} aLabel="1st half" bLabel="2nd half" />
          <Split label="Goals conceded" a={+t.conceded_first_half || 0} b={+t.conceded_second_half || 0} aLabel="1st half" bLabel="2nd half" />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Last 10 minutes: scored {t.scored_late || 0}, conceded {t.conceded_late || 0}. Based on {t.with_minute || 0} goals with a recorded minute.</p>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card title="Danger men">{(r.scorers || []).length === 0 ? <p className="text-sm text-muted-foreground">No scorers recorded.</p> :
          <ul className="space-y-1 text-sm">{r.scorers.map((s, i) => <li key={i} className="flex justify-between gap-2"><span><b>{s.number ? `#${s.number} ` : ""}{s.name}</b> <span className="text-xs text-muted-foreground">{s.position}</span></span><span className="shrink-0">{s.goals}G {s.assists}A</span></li>)}</ul>}</Card>
        <Card title="Usual starters">{(r.usual_starters || []).length === 0 ? <p className="text-sm text-muted-foreground">No lineups recorded.</p> :
          <ul className="space-y-1 text-sm">{r.usual_starters.map((s, i) => <li key={i} className="flex justify-between gap-2"><span>{s.number ? `#${s.number} ` : ""}{s.name} <span className="text-xs text-muted-foreground">{s.position}</span></span><span className="shrink-0 text-xs text-muted-foreground">{s.starts} starts</span></li>)}</ul>}</Card>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card title="Discipline"><p className="text-sm">{r.discipline?.yellow || 0} yellow, {r.discipline?.red || 0} red cards.</p>
          <p className="mt-1 text-sm">{(r.discipline?.suspended || []).length ? <>Suspended for this match: <b>{r.discipline.suspended.join(", ")}</b></> : "No one suspended."}</p></Card>
        <Card title="Head to head">{(r.head_to_head || []).length === 0 ? <p className="text-sm text-muted-foreground">You have not met before.</p> :
          <ul className="space-y-1 text-sm">{r.head_to_head.map((h, i) => <li key={i}>{day(h.date)}: {h.home} <b>{h.score}</b> {h.away}</li>)}</ul>}</Card>
      </div>
      <p className="text-[11px] text-muted-foreground">Built from SKOR match records. Only recorded goals, lineups and cards are counted.</p>
    </Shell>
  );
}

function Shell({ children }) { return <main className="mx-auto max-w-3xl space-y-3 px-4 py-6 pb-28">{children}</main>; }
