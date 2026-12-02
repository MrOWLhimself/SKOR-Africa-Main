import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, CheckCircle2, Loader2, Shield, Trophy, X, XCircle } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";
import { confirmAnswer, confirmView, fmtDate, roleLabel } from "@/lib/refereeService";

/** /confirm-official/:token: public, no account. The organiser confirms (or not) that an official worked their match. */
export default function ConfirmOfficial() {
  const { token } = useParams();
  usePageMeta({ title: "Confirm a match official | SKOR Africa", description: "Confirm a match official's appointment.", robots: "noindex, nofollow" });
  const { data, isLoading, error } = useQuery({ queryKey: ["confirm-official", token], queryFn: () => confirmView(token), retry: false });
  const [step, setStep] = useState("ask"), [note, setNote] = useState(""), [optOut, setOptOut] = useState(false), [interested, setInterested] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [result, setResult] = useState(null);
  if (isLoading) return <div className="grid min-h-[60vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error || !data) return <div className="mx-auto max-w-md p-10 text-center"><XCircle className="mx-auto h-10 w-10 text-muted-foreground" /><p className="mt-3 font-bold">This link is no longer valid.</p><p className="mt-1 text-sm text-muted-foreground">The official may have sent a newer email. Use the link in the latest one.</p></div>;
  const answer = async (confirm) => {
    if (!confirm && note.trim().length < 3) { setErr("Tell the official briefly what is wrong."); return; }
    setBusy(true); setErr("");
    try { setResult(await confirmAnswer(token, confirm, { note, optOut, interested })); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const done = result || (["confirmed", "rejected"].includes(data.status) ? { status: data.status, already: true } : null);
  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-10">
      <p className="text-center text-xs font-black uppercase tracking-[.2em] text-primary">SKOR Africa · Official confirmation</p>
      <article className="rounded-3xl border border-border bg-card p-6 text-center">
        {data.photo_url ? <img src={data.photo_url} alt="" className="mx-auto h-20 w-20 rounded-2xl object-cover" /> : <span className="mx-auto grid h-20 w-20 place-items-center rounded-2xl bg-primary/15"><Shield className="h-8 w-8 text-primary" /></span>}
        <h1 className="mt-3 font-heading text-3xl">{data.referee}</h1>
        <p className="text-sm text-muted-foreground">{[data.badge_level, data.association].filter(Boolean).join(" · ")}</p>
        <div className="mt-5 rounded-2xl border border-border/70 bg-background/50 p-4">
          <p className="text-[11px] font-black uppercase tracking-widest text-primary">{roleLabel(data.role)}</p>
          <p className="mt-1 text-xl font-black">{data.home_team} {data.home_score != null ? `${data.home_score}–${data.away_score ?? 0}` : "vs"} {data.away_team}</p>
          <p className="text-sm text-muted-foreground">{data.competition_name}{data.round ? ` · ${data.round}` : ""}</p>
          <p className="text-xs text-muted-foreground">{fmtDate(data.match_date)}{data.venue ? ` · ${data.venue}` : ""}</p>
        </div>
        {done ? (
          <div className="mt-5">
            {done.status === "confirmed" ? <CheckCircle2 className="mx-auto h-10 w-10 text-primary" /> : <XCircle className="mx-auto h-10 w-10 text-red-300" />}
            <p className="mt-2 font-black">{done.already ? "Already answered." : "Thank you."} {done.status === "confirmed" ? "This match is confirmed on the official's record." : "We told the official this was not confirmed."}</p>
          </div>
        ) : step === "ask" ? (
          <div className="mt-5 space-y-3">
            <p className="font-bold">Did {data.referee.split(" ")[0]} officiate this match as {roleLabel(data.role).toLowerCase()}?</p>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" disabled={busy} onClick={() => answer(true)} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-primary text-lg font-black text-black">{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}Yes, confirm</button>
              <button type="button" onClick={() => setStep("no")} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-border text-lg font-bold"><X className="h-5 w-5" />No / not sure</button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-3 text-left">
            <label className="block text-sm font-bold">What is wrong?<textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Wrong date, they were the assistant, I don't recognise this match…" className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm" /></label>
            <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => answer(false)} className="min-h-12 flex-1 rounded-xl bg-white/10 font-black">{busy ? "Sending…" : "Send"}</button><button type="button" onClick={() => setStep("ask")} className="min-h-12 rounded-xl border border-border px-4 font-bold">Back</button></div>
          </div>
        )}
        {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
        {!done && (
          <div className="mt-5 space-y-2 border-t border-border/60 pt-4 text-left text-xs text-muted-foreground">
            <label className="flex items-start gap-2"><input type="checkbox" checked={interested} onChange={(e) => setInterested(e.target.checked)} className="mt-0.5 h-4 w-4" />I'd like to hear how SKOR Africa can run {data.competition_name} for free.</label>
            <label className="flex items-start gap-2"><input type="checkbox" checked={optOut} onChange={(e) => setOptOut(e.target.checked)} className="mt-0.5 h-4 w-4" />Don't email me again about officials or SKOR.</label>
          </div>
        )}
      </article>
      <section className="rounded-3xl border border-primary/30 bg-primary/[.05] p-6">
        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[.18em] text-primary"><Trophy className="h-4 w-4" />Run {data.competition_name} on SKOR</p>
        <p className="mt-2 text-sm">Free fixtures and tables, live scores, player and team registration, referee crews with match reports, and ready-to-post graphics for every result.</p>
        <div className="mt-4 flex flex-wrap gap-2"><Link to="/register?redirect=%2Fcreate%2Fcompetition" className="rounded-xl bg-primary px-4 py-2 text-sm font-black text-black">Start free</Link><Link to="/demo" className="rounded-xl border border-border px-4 py-2 text-sm font-bold">See a demo</Link></div>
      </section>
      <p className="text-center text-[11px] text-muted-foreground">You received this because a match official listed you as the organiser and said you agreed to be contacted. We keep your details private and never show them publicly.</p>
    </div>
  );
}
