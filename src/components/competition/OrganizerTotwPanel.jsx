import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, ExternalLink, Loader2, Star, Trophy } from "lucide-react";
import { toast } from "sonner";
import { generateTotw, getTotwAdmin, getTotwRound, publishTotw, setTotwAuto, totwUrl, updateTotw } from "@/lib/teamOfWeek";
import { SLOT_NAMES, formationLabel, formationSlots, formationsFor, statLine } from "@/lib/teamOfWeekRules";
import { supabase } from "@/lib/supabase";
import { playsWithoutKeeper, useFormatRules } from "@/lib/footballFormats";

const STATUS = { draft: "Draft", voting: "Fan vote open", published: "Published" };
const chip = (on, label, tone = "bg-primary/15 text-primary") => on ? <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${tone}`}>{label}</span> : null;

function RoundDetail({ roundId, tournamentId, onBack }) {
  const qc = useQueryClient();
  const key = ["totw-round", roundId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getTotwRound(roundId), refetchInterval: 30000 });
  const [final, setFinal] = useState([]);
  const [potw, setPotw] = useState(null);
  const [note, setNote] = useState("");
  const [weight, setWeight] = useState(60);
  const [busy, setBusy] = useState(false);
  const r = data?.round;
  const nominees = useMemo(() => data?.board?.nominees || [], [data]);
  useEffect(() => {
    if (!data) return;
    setWeight(data.round.stats_weight);
    setNote(data.round.note || "");
    if (data.round.final) { setFinal(data.round.final.map((f) => f.player_id)); setPotw(data.round.potw_player_id); }
    else { setFinal(nominees.filter((n) => n.suggested).map((n) => n.id)); setPotw(data.board.suggested_potw); }
  }, [data, nominees]);
  const refresh = (next) => { if (next) qc.setQueryData(key, next); qc.invalidateQueries({ queryKey: ["totw-admin", tournamentId] }); };
  const run = async (fn, ok) => { setBusy(true); try { const next = await fn(); refresh(next); toast.success(ok); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };

  if (isLoading) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-primary" />;
  if (error) return <p className="text-sm text-muted-foreground">{error.message}</p>;
  const slots = formationSlots(r.formation);
  const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  final.forEach((id) => { const n = nominees.find((x) => x.id === id); if (n) counts[n.slot] += 1; });
  const fits = ["GK", "DEF", "MID", "FWD"].every((s) => counts[s] <= slots[s]);
  const full = final.length === 11;
  const toggle = (n) => setFinal((f) => (f.includes(n.id) ? f.filter((x) => x !== n.id) : counts[n.slot] >= slots[n.slot] ? f : [...f, n.id]));
  const open = r.status === "voting" && new Date(r.voting_closes_at) > new Date();
  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-1.5 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" />All rounds</button>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h3 className="font-heading text-2xl">{r.label} · Team of the Week</h3><p className="text-sm text-muted-foreground">{STATUS[r.status]}{open ? ` until ${new Date(r.voting_closes_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : ""} · {formationLabel(r.formation)} · {data.board.total_votes} fan vote{data.board.total_votes === 1 ? "" : "s"}{Object.keys(data.channels || {}).length ? ` (${Object.entries(data.channels).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""}</p></div>
        <div className="flex flex-wrap gap-2">
          <a href={totwUrl(tournamentId, r.round_no)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-bold"><ExternalLink className="h-4 w-4" />Public page</a>
          <button type="button" onClick={() => navigator.clipboard.writeText(totwUrl(tournamentId, r.round_no, "link")).then(() => toast.success("Link copied"), () => {})} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-bold"><Copy className="h-4 w-4" />Copy link</button>
        </div>
      </div>

      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <div>
          <p className="text-sm font-black">Stats vs fans</p>
          <p className="text-xs text-muted-foreground">How much the fan vote counts in the suggested team.</p>
          <div className="mt-2 flex items-center gap-3"><input type="range" min="0" max="100" step="10" value={weight} onChange={(e) => setWeight(Number(e.target.value))} aria-label="Stats weight" className="flex-1 accent-[hsl(var(--primary))]" /><span className="w-28 text-right text-xs font-bold tabular-nums">{weight}% stats · {100 - weight}% fans</span></div>
          {weight !== r.stats_weight && <button type="button" disabled={busy} onClick={() => run(() => updateTotw(r.id, { statsWeight: weight }), "Weight saved")} className="mt-2 min-h-9 rounded-lg bg-primary px-3 text-xs font-black text-primary-foreground">Save weight and recalculate</button>}
        </div>
        <div>
          <p className="text-sm font-black">Fan vote</p>
          {r.status === "published" ? <p className="text-xs text-muted-foreground">Published {new Date(r.published_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}. You can still edit and republish.</p> : (
            <div className="mt-2 flex flex-wrap gap-2">
              {[24, 48, 72].map((h) => <button key={h} type="button" disabled={busy} onClick={() => run(() => updateTotw(r.id, { openHours: h }), `Voting open for ${h} hours`)} className="min-h-9 rounded-lg border border-border px-3 text-xs font-bold">{open ? "Extend" : "Open"} {h}h</button>)}
              {open && <button type="button" disabled={busy} onClick={() => run(() => updateTotw(r.id, { close: true }), "Voting closed")} className="min-h-9 rounded-lg border border-border px-3 text-xs font-bold">Close now</button>}
            </div>
          )}
        </div>
      </div>

      {["GK", "DEF", "MID", "FWD"].filter((s) => slots[s] > 0).map((s) => (
        <section key={s} className="rounded-2xl border border-border bg-card">
          <p className="flex items-center justify-between border-b border-border px-4 py-3 text-sm font-black"><span>{SLOT_NAMES[s]}</span><span className={counts[s] === slots[s] ? "text-primary" : "text-muted-foreground"}>{counts[s]}/{slots[s]} in team</span></p>
          <ul className="divide-y divide-border">
            {nominees.filter((n) => n.slot === s).map((n) => { const on = final.includes(n.id); return (
              <li key={n.id} className="flex items-center gap-3 px-4 py-2.5">
                <button type="button" aria-pressed={on} aria-label={`${on ? "Remove" : "Add"} ${n.name}`} onClick={() => toggle(n)} className={`grid h-7 w-7 shrink-0 place-items-center rounded-md border ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{on && <Check className="h-4 w-4" />}</button>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold"><span className="truncate">{n.name}</span>{chip(n.in_stats_xi, "Stats XI")}{chip(n.in_fans_xi, "Fans XI", "bg-sky-500/15 text-sky-500")}{chip(n.suggested, "Suggested", "bg-amber-500/15 text-amber-600")}{chip(n.detail?.position_assumed, "Position assumed", "bg-muted text-muted-foreground")}</p>
                  <p className="truncate text-xs text-muted-foreground">{n.team} · {statLine(n.detail)}{n.detail?.line ? ` · ${n.detail.line}` : ""}</p>
                </div>
                <div className="shrink-0 text-right text-[11px] tabular-nums text-muted-foreground"><p><b className="text-foreground">{Number(n.stats_score).toFixed(1)}</b> stats</p><p><b className="text-foreground">{n.votes}</b> votes</p></div>
              </li>); })}
            {nominees.filter((n) => n.slot === s).length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">No players found for this position. Add positions to player registrations.</li>}
          </ul>
        </section>
      ))}

      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <p className="flex items-center gap-2 text-sm font-black"><Star className="h-4 w-4 text-primary" />Player of the Week</p>
        <select value={potw || ""} onChange={(e) => setPotw(e.target.value)} className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm">
          <option value="">Choose from the team</option>
          {final.map((id) => nominees.find((n) => n.id === id)).filter(Boolean).map((n) => <option key={n.id} value={n.id}>{n.name} · {n.team}{n.potw_votes ? ` · ${n.potw_votes} fan votes` : ""}</option>)}
        </select>
        <label className="block text-sm font-bold">Note for fans (optional)<textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 280))} rows={2} placeholder="e.g. Replaced the stats pick at left back after the late red card review." className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal" /></label>
        {!full && <p className="text-xs text-amber-600">The team has {final.length} of 11 players.{fits ? "" : " Too many in one position."}</p>}
        <button type="button" disabled={busy || !fits || final.length === 0 || !potw || !final.includes(potw)} onClick={() => { if (!full && !window.confirm(`Publish with ${final.length} players?`)) return; run(() => publishTotw(r.id, final, potw, note), r.status === "published" ? "Team of the Week updated" : "Team of the Week published"); }}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-black text-primary-foreground disabled:opacity-40"><Trophy className="h-5 w-5" />{r.status === "published" ? "Republish" : "Publish Team of the Week"}</button>
      </section>
    </div>
  );
}

/** Organiser Team of the Week: rounds, building the shortlist, fan vote, blend, override and publish. */
export default function OrganizerTotwPanel({ tournamentId }) {
  const qc = useQueryClient();
  const key = ["totw-admin", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getTotwAdmin(tournamentId), enabled: !!tournamentId, refetchInterval: 60000 });
  const [roundId, setRoundId] = useState(null);
  const { data: side } = useQuery({ queryKey: ["tournament-side-totw", tournamentId], enabled: !!tournamentId, staleTime: 300000,
    queryFn: async () => { const { data: t } = await supabase.from("tournaments").select("players_on_field, totw_formation").eq("id", tournamentId).maybeSingle(); return { n: Number(t?.players_on_field) || 11, saved: t?.totw_formation || null }; } });
  const { data: fmtRules } = useFormatRules(tournamentId);
  const formations = formationsFor(fmtRules?.players_on_field || side?.n || 11, fmtRules?.formations, !playsWithoutKeeper(fmtRules));
  const [picked, setFormation] = useState(null);
  // Default to the formation saved in Match data settings.
  const formation = picked && formations.includes(picked) ? picked : (side?.saved && formations.includes(side.saved) ? side.saved : formations[0]);
  const [busy, setBusy] = useState(null);
  if (!tournamentId) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Choose a season with a tournament to run Team of the Week.</p>;
  if (roundId) return <RoundDetail roundId={roundId} tournamentId={tournamentId} onBack={() => setRoundId(null)} />;
  if (isLoading) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-primary" />;
  if (error) return <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">{error.message}</p>;
  const build = async (rn, openVoting) => {
    setBusy(rn);
    try { const res = await generateTotw(tournamentId, rn, formation, openVoting, 48); toast.success(openVoting ? "Shortlist ready and fan vote open" : "Shortlist ready"); qc.invalidateQueries({ queryKey: key }); setRoundId(res.round.id); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  const toggleAuto = async () => { try { await setTotwAuto(tournamentId, !data.auto); qc.invalidateQueries({ queryKey: key }); toast.success(data.auto ? "Automatic mode off" : "Automatic mode on"); } catch (e) { toast.error(e.message); } };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl"><h2 className="font-heading text-2xl">Team of the Week</h2><p className="text-sm text-muted-foreground">SKOR shortlists the round's best performers from match records. Fans vote, the team blends stats and votes, and you approve or swap players before publishing.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={totwUrl(tournamentId)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-4 text-sm font-bold"><ExternalLink className="h-4 w-4" />Public page</a>
          <button type="button" onClick={toggleAuto} aria-pressed={data.auto} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-black ${data.auto ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground"}`}>Automatic {data.auto ? "on" : "off"}</button>
        </div>
      </div>
      <p className="rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">{data.auto ? "Automatic: 20 minutes after the last match of a round, the shortlist is built and fans vote for 48 hours. When voting closes the blended team is published. You can step in at any time." : "Manual: build each round's shortlist yourself, open the fan vote if you want one, then publish."}</p>
      <label className="flex items-center gap-2 text-sm font-bold">Formation for new rounds<select value={formation} onChange={(e) => setFormation(e.target.value)} className="min-h-10 rounded-xl border border-border bg-background px-3">{formations.map((f) => <option key={f} value={f}>{formationLabel(f)}</option>)}</select></label>
      {data.rounds.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">No finished rounds yet.</p> : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {data.rounds.map((x) => (
            <li key={x.round_no} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1"><p className="font-bold">{x.label}</p><p className="text-xs text-muted-foreground">{x.finished}/{x.matches} matches finished{x.last_date ? ` · ${x.last_date}` : ""}{x.totw ? ` · ${STATUS[x.totw.status]} · ${x.totw.votes} votes` : ""}</p></div>
              {x.totw ? <button type="button" onClick={() => setRoundId(x.totw.id)} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground">{x.totw.status === "published" ? "View / edit" : "Review"}</button> : (
                <div className="flex gap-2">
                  <button type="button" disabled={busy != null} onClick={() => build(x.round_no, true)} className="min-h-10 rounded-xl bg-primary px-3 text-sm font-black text-primary-foreground disabled:opacity-40">{busy === x.round_no ? "Building…" : "Build + open vote"}</button>
                  <button type="button" disabled={busy != null} onClick={() => build(x.round_no, false)} className="min-h-10 rounded-xl border border-border px-3 text-sm font-bold disabled:opacity-40">Build only</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
