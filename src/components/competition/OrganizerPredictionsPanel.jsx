import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, Copy, Eye, Loader2, MousePointerClick, Share2, Target, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { getPredictionAnalytics, getPredictionWinners, setPredictionsEnabled } from "@/lib/predictions";
import { getFeatureSponsor } from "@/lib/engagement";
import { renderFanPredictionsCard, renderLeadersCard, renderPredictorsCard } from "@/lib/shareCards";
import { ShareImageButton } from "@/components/engagement/EngagementBits";

const SHARE_BTN = "!border-border !text-foreground hover:!border-primary";
const dateLabel = (d) => { if (!d) return ""; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }); };

const n = (v) => Number(v || 0).toLocaleString();
const pctOf = (a, b) => (b ? Math.round((100 * a) / b) : 0);

/** Organiser view of fan predictions for one tournament: reach, engagement, accuracy, per-match split, top predictors. */
// Who called a finished match: exact scores first, then correct results. Names are the public "First L." form.
function MatchWinners({ matchId, tournamentName, sponsor, link }) {
  const { data, isLoading, error } = useQuery({ queryKey: ["prediction-winners", matchId], queryFn: () => getPredictionWinners(matchId), retry: false, staleTime: 60000 });
  if (isLoading) return <p className="flex items-center gap-2 rounded-xl bg-muted/40 p-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading winners</p>;
  if (error) return <p className="rounded-xl bg-muted/40 p-3 text-sm text-destructive">{error.message || "Could not load winners"}</p>;
  const mt = data?.match || {};
  const scoreLine = `${mt.home} ${mt.home_score ?? "-"}-${mt.away_score ?? "-"} ${mt.away}`;
  const exact = data?.exact || [], correct = data?.correct || [], top = data?.top || [];
  const winnersImage = () => {
    if (!top.length) throw new Error("Nobody scored points on this match");
    return renderLeadersCard({ competition: `${tournamentName || ""} · ${scoreLine}`, title: "Prediction winners", unit: "pts", rows: top.map((w) => ({ name: w.name, team: `Picked ${w.pick}`, value: w.points })), sponsor });
  };
  const copyText = async () => {
    const lines = [`Prediction winners: ${scoreLine}`];
    if (exact.length) lines.push("", `Exact score (${exact.length}):`, ...exact.map((w) => `${w.name} (${w.pick}) +${w.points}`));
    if (correct.length) lines.push("", `Correct result (${correct.length}):`, ...correct.slice(0, 30).map((w) => `${w.name} (${w.pick}) +${w.points}`));
    if (!exact.length && !correct.length) lines.push("Nobody called it this time.");
    lines.push("", `Predict the next match: ${link}`);
    try { await navigator.clipboard.writeText(lines.join("\n")); toast.success("Winners list copied"); } catch { toast.error("Could not copy"); }
  };
  const List = ({ title, rows, empty }) => (
    <div>
      <p className="mb-1 text-xs font-black uppercase tracking-wide text-muted-foreground">{title} · {rows.length}</p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : (
        <ol className="max-h-64 space-y-1 overflow-y-auto pr-1">
          {rows.map((w, i) => <li key={`${w.name}-${i}`} className="flex items-center justify-between gap-3 rounded-lg bg-background px-3 py-1.5 text-sm"><span className="min-w-0 truncate"><b>{w.name}</b> <span className="text-muted-foreground">picked {w.pick}</span></span><b className="shrink-0 text-primary">+{w.points}</b></li>)}
        </ol>
      )}
    </div>
  );
  return (
    <div className="rounded-xl border border-border bg-muted/30 p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm"><b>{scoreLine}</b> <span className="text-muted-foreground">· {n(data?.settled)} of {n(data?.total)} picks scored</span></p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copyText} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-bold"><Copy className="h-3.5 w-3.5" />Copy list</button>
          {top.length > 0 && <ShareImageButton label="Share winners" render={winnersImage} title={`Prediction winners: ${scoreLine}`} url={link} filename="prediction-winners.png" className={SHARE_BTN} />}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <List title="Exact score" rows={exact} empty="Nobody got the exact score." />
        <List title="Correct result" rows={correct} empty="Nobody else called the result." />
      </div>
    </div>
  );
}

export default function OrganizerPredictionsPanel({ tournamentId, tournamentName }) {
  const [winnersFor, setWinnersFor] = useState(null);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const key = ["prediction-analytics", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getPredictionAnalytics(tournamentId), enabled: !!tournamentId, refetchInterval: 60000 });
  const { data: sponsorRow } = useQuery({ queryKey: ["feature-sponsor", tournamentId, "predict"], queryFn: () => getFeatureSponsor(tournamentId, "predict"), enabled: !!tournamentId, retry: false, staleTime: 300000 });
  if (!tournamentId) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Choose a season with a tournament to see predictions.</p>;
  if (isLoading) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-primary" />;
  if (error) return <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">{error.message}</p>;
  const t = data?.totals || {};
  const enabled = data?.enabled !== false;
  const link = `${window.location.origin}/predict`;
  const toggle = async () => {
    setBusy(true);
    try { await setPredictionsEnabled(tournamentId, !enabled); toast.success(enabled ? "Predictions turned off" : "Predictions turned on"); qc.invalidateQueries({ queryKey: key }); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const sponsor = sponsorRow?.name ? { name: sponsorRow.name } : null;
  const matchImage = (m) => () => renderFanPredictionsCard({ competition: tournamentName, home: m.home, away: m.away, date: dateLabel(m.date), homePct: Number(m.home_pct || 0), drawPct: Number(m.draw_pct || 0), awayPct: Number(m.away_pct || 0), topScore: m.top_score, picks: m.predictions, result: m.score, sponsor });
  const topImage = () => { if (!(data?.top || []).length) throw new Error("Rankings appear once matches are scored"); return renderPredictorsCard({ competition: tournamentName, rows: data.top, sponsor }); };
  const daily = data?.daily || [];
  const maxDay = Math.max(1, ...daily.map((d) => d.predictions));
  const conf = data?.confidence || {};
  const confTotal = Object.values(conf).reduce((s, v) => s + Number(v), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="font-heading text-2xl">Fan predictions</h2><p className="text-sm text-muted-foreground">Fans pick scores for {tournamentName || "your fixtures"} before kickoff. Points are scored from your official results.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Link copied"), () => toast.error("Could not copy"))} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-bold"><Copy className="h-4 w-4" />Copy predict link</button>
          <button type="button" disabled={busy} onClick={toggle} aria-pressed={enabled} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-black ${enabled ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground"}`}>{enabled ? "Predictions on" : "Predictions off"}</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Predictions", t.predictions, Target], ["Fans predicting", t.predictors, Users], ["People reached", t.reach, Eye], ["Shares", t.shares, Share2],
          ["Share clicks", t.share_clicks, MousePointerClick], ["New fans from shares", t.conversions, Users], ["Correct result", `${pctOf(t.correct, t.settled)}%`, CheckCircle], ["Exact scores", t.exact, Trophy]].map(([label, v, Icon]) => (
          <div key={label} className="rounded-2xl border border-border bg-card p-4"><Icon className="h-4 w-4 text-primary" /><p className="mt-2 text-2xl font-black tabular-nums">{typeof v === "string" ? v : n(v)}</p><p className="text-xs text-muted-foreground">{label}</p></div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-border bg-card p-4">
          <p className="mb-3 text-sm font-black">Predictions per day</p>
          {daily.length === 0 ? <p className="text-sm text-muted-foreground">No predictions yet. Share the predict link with your fans.</p> : (
            <div className="flex items-end gap-1" style={{ height: 96 }}>{daily.slice(-30).map((d) => <div key={d.day} title={`${d.day}: ${d.predictions}`} className="flex-1 rounded-t bg-primary/70" style={{ height: `${Math.max(6, (100 * d.predictions) / maxDay)}%` }} />)}</div>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-muted/40 p-2"><p className="text-lg font-black">{n(t.views)}</p><p className="text-muted-foreground">Fixture views</p></div>
            <div className="rounded-xl bg-muted/40 p-2"><p className="text-lg font-black">{pctOf(t.predictions, t.views)}%</p><p className="text-muted-foreground">View → pick</p></div>
            <div className="rounded-xl bg-muted/40 p-2"><p className="text-lg font-black">{n(t.side_pick_rate)}%</p><p className="text-muted-foreground">Add side picks</p></div>
          </div>
          {confTotal > 0 && <p className="mt-3 text-xs text-muted-foreground">Confidence: {["normal", "high", "max"].map((k) => `${k} ${pctOf(conf[k] || 0, confTotal)}%`).join(" · ")}{t.leagues ? ` · ${t.leagues} private league${t.leagues === 1 ? "" : "s"}` : ""}</p>}
        </section>
        <section className="rounded-2xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between gap-2"><p className="text-sm font-black">Top predictors</p>{(data?.top || []).length > 0 && <ShareImageButton label="Share" render={topImage} title={`${tournamentName || ""} top predictors`} url={link} filename="top-predictors.png" className={SHARE_BTN} />}</div>
          {(data?.top || []).length === 0 ? <p className="text-sm text-muted-foreground">Rankings appear once matches are scored.</p> : (
            <ol className="space-y-2">{data.top.map((r, i) => <li key={`${r.name}-${i}`} className="flex items-center justify-between gap-3 text-sm"><span className="flex min-w-0 items-center gap-2"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[11px] font-black text-primary">{i + 1}</span><span className="truncate">{r.name}</span></span><span className="shrink-0 font-black tabular-nums">{n(r.points)} <span className="text-[10px] font-normal text-muted-foreground">pts · {r.picks} picks</span></span></li>)}</ol>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-border bg-card">
        <div className="border-b border-border p-4"><p className="text-sm font-black">By match</p><p className="text-xs text-muted-foreground">Share what your fans predict to your Status, Instagram or X before kickoff, and the result after.</p></div>
        {(data?.matches || []).length === 0 ? <p className="p-4 text-sm text-muted-foreground">No match has predictions yet.</p> : (
          <ul className="divide-y divide-border">
            {data.matches.map((m) => (
              <li key={m.id} className="grid gap-3 p-4 sm:grid-cols-[1.3fr_1fr_auto_auto] sm:items-center">
                <div className="min-w-0"><p className="truncate text-sm font-bold">{m.home} vs {m.away}</p><p className="text-xs text-muted-foreground">{[m.date, m.status, m.score && `Final ${m.score}`].filter(Boolean).join(" · ")}</p></div>
                <div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-muted">{[[m.home_pct, "bg-primary"], [m.draw_pct, "bg-muted-foreground/50"], [m.away_pct, "bg-sky-500"]].map(([v, c], i) => v > 0 && <span key={i} className={c} style={{ width: `${v}%` }} />)}</div>
                  <p className="mt-1 text-[11px] text-muted-foreground">Home {m.home_pct || 0}% · Draw {m.draw_pct || 0}% · Away {m.away_pct || 0}%{m.top_score ? ` · Most picked ${m.top_score}` : ""}</p>
                </div>
                <div className="flex gap-3 text-xs sm:justify-end">
                  <span><b className="text-sm">{n(m.predictions)}</b> picks</span>
                  <span><b className="text-sm">{n(m.views)}</b> views</span>
                  {m.correct_pct != null && <span><b className="text-sm">{m.correct_pct}%</b> right · {m.exact} exact</span>}
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  {Number(m.predictions) > 0 && <ShareImageButton label="Share" render={matchImage(m)} title={`Fans predict ${m.home} vs ${m.away}`} url={link} filename="fan-predictions.png" className={SHARE_BTN} />}
                  {Number(m.predictions) > 0 && m.score && <button type="button" onClick={() => setWinnersFor(winnersFor === m.id ? null : m.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-primary/40 px-3 text-xs font-black text-primary"><Trophy className="h-3.5 w-3.5" />{winnersFor === m.id ? "Hide winners" : "Winners"}</button>}
                </div>
                {winnersFor === m.id && <div className="sm:col-span-4"><MatchWinners matchId={m.id} tournamentName={tournamentName} sponsor={sponsor} link={link} /></div>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
