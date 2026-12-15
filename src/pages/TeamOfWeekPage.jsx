import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Clock, Copy, Download, Loader2, Share2, Star, Trophy, Users, Vote } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { getTotw, renderTotwImage, shareTotwImage, totwUrl, voteTotw } from "@/lib/teamOfWeek";
import { SLOT_NAMES, closesLabel, formationLabel, pitchRows, statLine, togglePick, voteProblems } from "@/lib/teamOfWeekRules";
import AlertsNudge from "@/components/notifications/AlertsNudge";
import { SponsorStrip } from "@/components/engagement/EngagementBits";

const short = (n) => { const p = String(n || "").trim().split(/\s+/); return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(" ")}` : p[0]; };

function Avatar({ p, size = "h-12 w-12", ring = "border-white/80" }) {
  return p.photo_url
    ? <img src={p.photo_url} alt="" className={`${size} rounded-full border-2 ${ring} object-cover`} loading="lazy" />
    : <span className={`${size} grid place-items-center rounded-full border-2 ${ring} text-sm font-black text-black`} style={{ background: p.team_color || "#BFFE00" }}>{p.jersey ?? String(p.name || "?")[0]}</span>;
}

function Pitch({ players, formation, potwId }) {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[repeating-linear-gradient(180deg,#0d5a35_0,#0d5a35_48px,#0f6a3e_48px,#0f6a3e_96px)] px-2 py-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-3 rounded-2xl border-2 border-white/20"><div className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/20" /><div className="absolute inset-x-0 top-1/2 border-t-2 border-white/20" /></div>
      {pitchRows(players, formation).map((row) => (
        <div key={row.slot} className="relative mb-5 flex justify-center gap-1 last:mb-0 sm:gap-4">
          {row.players.map((p) => (
            <Link key={p.id} to={p.profile_id ? `/player?id=${encodeURIComponent(p.profile_id)}` : "#"} className="flex w-[4.4rem] flex-col items-center gap-1 sm:w-24">
              <span className="relative"><Avatar p={p} ring={p.id === potwId ? "border-[#BFFE00]" : "border-white/80"} />{p.id === potwId && <Star className="absolute -right-1.5 -top-1.5 h-5 w-5 fill-[#BFFE00] text-[#BFFE00]" />}</span>
              <span className="w-full truncate rounded bg-black/70 px-1 py-0.5 text-center text-[10px] font-bold text-white">{short(p.name)}</span>
              <span className="w-full truncate text-center text-[9px] font-bold text-white/75">{p.team_short || p.team}</span>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}

function VoteBoard({ data, onVoted }) {
  const r = data.round;
  const [picks, setPicks] = useState(() => data.my_vote || {});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data.my_vote) setPicks(data.my_vote); }, [data.my_vote]);
  const bySlot = useMemo(() => ["GK", "DEF", "MID", "FWD"].map((s) => ({ s, list: (data.nominees || []).filter((n) => n.slot === s) })), [data.nominees]);
  const problems = voteProblems(picks, r.formation);
  const chosen = ["GK", "DEF", "MID", "FWD"].flatMap((s) => (picks[s] || []).map((id) => (data.nominees || []).find((n) => n.id === id))).filter(Boolean);
  const showCounts = !!data.my_vote;
  const submit = async () => {
    if (problems.length) { toast.error(problems[0]); return; }
    setBusy(true);
    try { const next = await voteTotw(r.id, picks); onVoted(next); toast.success(data.my_vote ? "Vote updated" : "Vote counted. Share your XI!"); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.07] p-4 text-sm">
        <p className="font-black text-[#D9FF74]">Pick your {formationLabel(r.formation)} from this round's top performers</p>
        <p className="mt-1 text-white/65">The final team blends the stats ({r.stats_weight}%) with the fan vote ({100 - r.stats_weight}%). {closesLabel(r.closes_at)}.</p>
      </div>
      {bySlot.filter(({ s }) => (r.slots?.[s] ?? 1) > 0).map(({ s, list }) => (
        <section key={s}>
          <p className="mb-2 flex items-center justify-between text-xs font-black uppercase tracking-widest text-white/50"><span>{SLOT_NAMES[s]}</span><span>{(picks[s] || []).length}/{r.slots[s]}</span></p>
          <div className="grid gap-2 sm:grid-cols-2">
            {list.map((n) => { const on = (picks[s] || []).includes(n.id); const max = Math.max(1, ...list.map((x) => x.votes || 0)); return (
              <button key={n.id} type="button" aria-pressed={on} onClick={() => setPicks((p) => togglePick(p, s, n.id, r.formation))}
                className={`relative flex items-center gap-3 overflow-hidden rounded-2xl border p-3 text-left transition ${on ? "border-[#BFFE00] bg-[#BFFE00]/10" : "border-white/10 bg-white/[.03] hover:border-white/25"}`}>
                {showCounts && <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-white/[.05]" style={{ width: `${(100 * (n.votes || 0)) / max}%` }} />}
                <span className="relative"><Avatar p={n} size="h-11 w-11" ring={on ? "border-[#BFFE00]" : "border-white/30"} /></span>
                <span className="relative min-w-0 flex-1"><span className="block truncate text-sm font-black">{n.name}</span><span className="block truncate text-[11px] text-white/55">{n.team} · {statLine(n.detail)}</span>{n.detail?.line && <span className="block truncate text-[10px] text-white/35">{n.detail.line}</span>}</span>
                <span className="relative text-right">{showCounts ? <span className="text-xs font-black tabular-nums">{n.votes || 0}</span> : <span className="text-[10px] font-bold text-white/45">{Number(n.stats_score).toFixed(1)}</span>}{on && <Check className="ml-auto mt-1 h-4 w-4 text-[#BFFE00]" />}</span>
              </button>); })}
            {list.length === 0 && <p className="text-sm text-white/45">No nominees for this position.</p>}
          </div>
        </section>
      ))}
      {data.my_vote && <AlertsNudge reason="Get an alert when the Team of the Week is published." />}
      {chosen.length > 0 && (
        <section>
          <p className="mb-2 text-xs font-black uppercase tracking-widest text-white/50">Your Player of the Week</p>
          <div className="flex flex-wrap gap-2">{chosen.map((n) => <button key={n.id} type="button" aria-pressed={picks.POTW === n.id} onClick={() => setPicks((p) => ({ ...p, POTW: n.id }))} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${picks.POTW === n.id ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/15 text-white/70"}`}>{picks.POTW === n.id && <Star className="h-3.5 w-3.5" />}{short(n.name)}</button>)}</div>
        </section>
      )}
      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 rounded-2xl border border-white/10 bg-[#0D1310]/95 p-3 backdrop-blur md:bottom-3">
        <div className="flex items-center gap-3"><p className="min-w-0 flex-1 truncate text-xs text-white/60">{problems[0] || (data.my_vote ? "You can change your vote until voting closes" : "Your XI is ready")}</p>
          <button type="button" disabled={busy || problems.length > 0} onClick={submit} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Vote className="h-4 w-4" />}{data.my_vote ? "Update vote" : "Submit vote"}</button></div>
      </div>
    </div>
  );
}

export default function TeamOfWeekPage() {
  const { tournamentId } = useParams();
  const [params, setParams] = useSearchParams();
  const roundNo = params.get("round") ? Number(params.get("round")) : null;
  const qc = useQueryClient();
  const key = ["totw", tournamentId, roundNo];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getTotw(tournamentId, roundNo), enabled: !!tournamentId, refetchInterval: 60000 });
  const [making, setMaking] = useState(false);
  const r = data?.round;
  usePageMeta(data?.tournament ? { title: `Team of the Week · ${data.tournament.name}${r ? ` · ${r.label}` : ""} | SKOR Africa`, description: r?.status === "published" ? `The ${r.label} Team of the Week for ${data.tournament.name}. See the XI and Player of the Week.` : `Vote for the ${data.tournament.name} Team of the Week on SKOR Africa.`, image: data.tournament.logo_url || undefined } : {});

  const share = async () => {
    setMaking(true);
    try {
      const blob = await renderTotwImage({ competition: data.tournament.name, label: r.label, formation: r.formation, players: data.final, potw: data.potw });
      const how = await shareTotwImage(blob, { title: `${data.tournament.name} Team of the Week · ${r.label}`, url: totwUrl(tournamentId, r.round_no, "share") });
      if (how === "downloaded") toast.success("Image saved. Post it on your Status!");
    } catch (e) { toast.error(e.message || "Could not create the image"); } finally { setMaking(false); }
  };
  const copy = () => navigator.clipboard.writeText(totwUrl(tournamentId, r?.round_no, "link")).then(() => toast.success("Link copied"), () => toast.error("Could not copy"));
  const wa = r && `https://wa.me/?text=${encodeURIComponent(`${r.status === "published" ? "Team of the Week is out" : "Vote for the Team of the Week"} · ${data.tournament.name} ${r.label}\n${totwUrl(tournamentId, r.round_no, "whatsapp")}`)}`;

  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#070B08]"><Loader2 className="h-6 w-6 animate-spin text-[#BFFE00]" /></div>;
  if (error || !data) return <div className="min-h-screen bg-[#070B08] px-4 py-16 text-center text-white"><p className="text-xl font-black">Team of the Week is not available</p><p className="mt-2 text-sm text-white/55">{error?.message}</p></div>;
  const t = data.tournament;
  return (
    <div className="min-h-screen bg-[#070B08] pb-32 text-white">
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
        <Link to={t.slug ? `/competition/${t.slug}` : "/"} className="mb-4 inline-flex min-h-10 items-center gap-1.5 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />{t.name}</Link>
        <section className="mb-5 rounded-[2rem] border border-white/10 bg-[linear-gradient(135deg,#0B2C1D,#087A55)] p-5 sm:p-6">
          <p className="inline-flex items-center gap-2 rounded-full bg-black/25 px-3 py-1 text-xs font-black text-[#D9FF74]"><Trophy className="h-4 w-4" />Team of the Week</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{r ? r.label : "Coming soon"}</h1>
          {r && <p className="mt-1 flex items-center gap-1.5 text-sm text-white/70">{r.status === "published" ? <><Check className="h-4 w-4" />Published · {formationLabel(r.formation)}</> : <><Clock className="h-4 w-4" />{closesLabel(r.closes_at)} · {Number(data.total_votes || 0).toLocaleString()} votes</>}</p>}
          <SponsorStrip tournamentId={t.id} feature="totw" className="mt-4" />
          {data.rounds?.length > 1 && (
            <label className="mt-4 block text-xs font-bold text-white/60">Round
              <select value={r?.round_no ?? ""} onChange={(e) => { const next = new URLSearchParams(params); next.set("round", e.target.value); setParams(next, { replace: true }); }} className="mt-1 block min-h-10 w-full rounded-xl border border-white/15 bg-black/30 px-3 text-sm text-white sm:w-auto">
                {data.rounds.map((x) => <option key={x.round_no} value={x.round_no}>{x.label}{x.status === "voting" ? " · voting" : ""}</option>)}
              </select>
            </label>
          )}
        </section>

        {!r && <p className="rounded-2xl border border-white/10 bg-[#0D1310] p-6 text-center text-sm text-white/60">The first Team of the Week appears after a round is played.</p>}

        {r?.status === "published" && data.final && (
          <>
            <Pitch players={data.final} formation={r.formation} potwId={data.potw?.id} />
            {data.potw && (
              <div className="mt-4 flex items-center gap-4 rounded-3xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.07] p-4">
                <Avatar p={data.potw} size="h-16 w-16" ring="border-[#BFFE00]" />
                <div className="min-w-0"><p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#BFFE00]"><Star className="h-3.5 w-3.5 fill-current" />Player of the Week</p><p className="truncate text-xl font-black">{data.potw.name}</p><p className="truncate text-sm text-white/60">{data.potw.team} · {statLine(data.final.find((p) => p.id === data.potw.id)?.detail)}</p></div>
              </div>
            )}
            {r.note && <p className="mt-3 rounded-2xl border border-white/10 p-3 text-sm text-white/70">Organiser's note: {r.note}</p>}
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button type="button" onClick={share} disabled={making} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-50">{making ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Image</button>
              <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-bold"><Share2 className="h-4 w-4" />WhatsApp</a>
              <button type="button" onClick={copy} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-bold"><Copy className="h-4 w-4" />Link</button>
            </div>
            <ul className="mt-5 divide-y divide-white/5 rounded-3xl border border-white/10 bg-[#0D1310] px-4">
              {data.final.map((p) => <li key={p.id} className="flex items-center gap-3 py-2.5"><span className="w-9 text-[10px] font-black text-white/45">{p.slot}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{p.name}</span><span className="block truncate text-[11px] text-white/50">{p.team} · {statLine(p.detail)}</span></span></li>)}
            </ul>
          </>
        )}

        {r?.status === "voting" && r.open && <VoteBoard data={data} onVoted={(next) => qc.setQueryData(key, next)} />}
        {r?.status === "voting" && !r.open && <p className="rounded-2xl border border-white/10 bg-[#0D1310] p-6 text-center text-sm text-white/60">Voting has closed. The team will be published shortly.</p>}

        {r?.status === "voting" && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-bold"><Share2 className="h-4 w-4" />Invite on WhatsApp</a>
            <button type="button" onClick={copy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-bold"><Copy className="h-4 w-4" />Copy link</button>
          </div>
        )}

        {data.most_selected?.length > 0 && (
          <section className="mt-6 rounded-3xl border border-white/10 bg-[#0D1310] p-4 sm:p-5">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-black"><Users className="h-5 w-5 text-[#BFFE00]" />Most selected this season</h2>
            <ol className="space-y-2">{data.most_selected.map((p, i) => <li key={p.id} className="flex items-center gap-3"><span className="w-5 text-center text-xs font-black text-white/45">{i + 1}</span><Avatar p={p} size="h-9 w-9" ring="border-white/20" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{p.name}</span><span className="block truncate text-[11px] text-white/45">{p.team}</span></span><span className="text-sm font-black tabular-nums">{p.selections}×</span></li>)}</ol>
          </section>
        )}
      </div>
    </div>
  );
}
