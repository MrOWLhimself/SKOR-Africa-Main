import React, { useCallback, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, BadgeCheck, Check, Loader2, Printer, QrCode, ScanLine, Search, ShieldAlert, Users, X } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { gateBoard, gateMark, gateScan, origin } from "@/lib/matchday";
import { VERDICT, fanCheckinFrom, fanCheckinUrl, gateCounts } from "@/lib/matchdayRules";
import { QrImage, QrScanner } from "@/components/matchday/QrBits";

const TONE = { ok: "border-[#BFFE00] bg-[#BFFE00]/10", warn: "border-amber-300 bg-amber-300/10", deny: "border-red-400 bg-red-500/10" };
const ICON = { ok: BadgeCheck, warn: AlertTriangle, deny: ShieldAlert };
const ENTRY = { entered: "bg-[#BFFE00] text-black", denied: "bg-red-500 text-white", absent: "bg-white/15 text-white/70", pending: "bg-white/10 text-white/60" };

function ScanResult({ r, onOverride, onClose }) {
  const Icon = ICON[r.verdict] || ShieldAlert;
  const p = r.player;
  return (
    <div className={`rounded-3xl border-2 p-4 ${TONE[r.verdict] || TONE.deny}`} role="status" aria-live="assertive">
      <div className="flex items-start gap-4">
        {p?.photo_url ? <img src={p.photo_url} alt="" className="h-24 w-24 shrink-0 rounded-2xl object-cover" /> : <span className="grid h-24 w-24 shrink-0 place-items-center rounded-2xl bg-white/10 text-3xl font-black">{p?.jersey ?? "?"}</span>}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-black"><Icon className="h-5 w-5" />{VERDICT[r.verdict]?.label || "Not allowed"}{r.recorded === "entered" ? " · entry recorded" : r.recorded === "denied" ? " · denial recorded" : ""}</p>
          {p ? <><p className="mt-1 truncate text-xl font-black">{p.name}</p><p className="truncate text-sm text-white/65">{[p.jersey != null && `#${p.jersey}`, p.team, r.starting ? "Starting XI" : r.in_lineup ? "Substitute" : null].filter(Boolean).join(" · ")}</p></> : null}
          {!p?.photo_url && p && <p className="mt-1 text-xs text-amber-200">No photo on file. Check another ID.</p>}
          {r.already && <p className="mt-1 text-xs text-white/60">Already scanned: {r.already.status} at {new Date(r.already.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
        </div>
        <button type="button" aria-label="Dismiss" onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/30"><X className="h-4 w-4" /></button>
      </div>
      {[...(r.reasons || []), ...(r.warnings || [])].length > 0 && <ul className="mt-3 space-y-1 text-sm">{[...(r.reasons || []), ...(r.warnings || [])].map((x) => <li key={x}>• {x}</li>)}</ul>}
      {r.verdict === "deny" && p && <button type="button" onClick={onOverride} className="mt-3 min-h-10 rounded-xl border border-white/25 px-4 text-xs font-bold">Allow entry anyway (official override)</button>}
    </div>
  );
}

/** Match day gate for officials: scan player passes, mark squads by hand, show the fan check-in QR. */
export default function MatchGatePage() {
  const [params] = useSearchParams();
  const matchId = params.get("match");
  const qc = useQueryClient();
  const key = ["gate", matchId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => gateBoard(matchId), enabled: !!matchId, refetchInterval: 15000 });
  const [tab, setTab] = useState("scan");
  const [result, setResult] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  usePageMeta({ title: "Match day gate | SKOR Africa" });
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const scan = useCallback(async (text, override = false) => {
    if (fanCheckinFrom(text)) { toast.message("That is the fan check-in QR, not a player pass."); return; }
    setBusy(true);
    try { const r = await gateScan(matchId, text, { override }); setResult({ ...r, raw: text }); refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }, [matchId]); // eslint-disable-line react-hooks/exhaustive-deps
  const mark = async (p, status) => {
    let reason = null;
    if (status === "denied") { reason = window.prompt(`Why is ${p.name} denied entry?`, p.eligibility?.reasons?.[0] || ""); if (reason === null) return; }
    try { qc.setQueryData(key, await gateMark(matchId, p.id, status, reason)); } catch (e) { toast.error(e.message); }
  };

  const players = useMemo(() => data?.players || [], [data]);
  const counts = gateCounts(players);
  if (!matchId) return <Shell><p className="py-16 text-center text-white/60">Open the gate from a match (Match Desk or the organiser dashboard).</p></Shell>;
  if (isLoading) return <Shell><Loader2 className="mx-auto my-20 h-6 w-6 animate-spin text-[#BFFE00]" /></Shell>;
  if (error) return <Shell><p className="py-16 text-center text-white/70">{error.message}</p></Shell>;
  const m = data.match;
  const fanUrl = fanCheckinUrl(origin(), m.id, data.fan_key);
  const list = (side) => players.filter((p) => p.side === side && (!q || `${p.name} ${p.jersey ?? ""}`.toLowerCase().includes(q.toLowerCase())));

  return (
    <Shell>
      <Link to={`/matches/${encodeURIComponent(m.id)}`} className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />Match</Link>
      <header className="mb-4 rounded-3xl border border-white/10 bg-[#0D1310] p-4">
        <p className="text-[11px] font-black uppercase tracking-widest text-[#BFFE00]">Match day gate</p>
        <h1 className="mt-1 text-xl font-black sm:text-2xl">{m.home} vs {m.away}</h1>
        <p className="text-xs text-white/50">{[m.date, m.time, m.venue].filter(Boolean).join(" · ")}</p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
          {[["home", m.home], ["away", m.away]].map(([s, n]) => <div key={s} className="rounded-xl bg-white/[.05] p-2"><p className="truncate text-white/55">{n}</p><p className="text-lg font-black tabular-nums">{counts[s].entered}<span className="text-xs text-white/40">/{counts[s].total}</span></p>{counts[s].blocked > 0 && <p className="text-[10px] text-red-300">{counts[s].blocked} not eligible</p>}</div>)}
          <div className="rounded-xl bg-white/[.05] p-2"><p className="text-white/55">Fans</p><p className="text-lg font-black tabular-nums">{data.fans.total}</p></div>
        </div>
      </header>

      <div className="mb-4 flex gap-1 rounded-2xl border border-white/10 bg-[#0D1310] p-1.5">
        {[["scan", "Scan", ScanLine], ["home", m.home, Users], ["away", m.away, Users], ["fans", "Fan QR", QrCode]].map(([k, l, Icon]) => <button key={k} type="button" onClick={() => setTab(k)} className={`flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-black ${tab === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}><Icon className="h-4 w-4 shrink-0" /><span className="truncate">{l}</span></button>)}
      </div>

      {tab === "scan" && (
        <div className="space-y-3">
          {result && <ScanResult r={result} onClose={() => setResult(null)} onOverride={() => { if (window.confirm("Record this entry as an official override?")) scan(result.raw, true); }} />}
          <QrScanner onScan={(t) => scan(t)} paused={busy} />
          <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) { scan(code.trim()); setCode(""); } }} className="flex gap-2">
            <label className="sr-only" htmlFor="pass-code">Pass code</label>
            <input id="pass-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Or type the pass code" className="min-h-11 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 font-mono text-sm uppercase tracking-widest outline-none focus:border-[#BFFE00]" />
            <button disabled={busy || !code.trim()} className="min-h-11 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check"}</button>
          </form>
          <p className="text-[11px] text-white/45">SKOR checks the competition, the team, registration approval, active suspensions and the submitted lineup. Always compare the photo with the player.</p>
        </div>
      )}

      {(tab === "home" || tab === "away") && (
        <div>
          <div className="mb-2 flex gap-2">
            <label className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" /><span className="sr-only">Search squad</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or number" className="min-h-10 w-full rounded-xl border border-white/10 bg-black/30 pl-9 pr-3 text-sm outline-none" /></label>
            <Link to={`/passes?tournament=${encodeURIComponent(m.tournament_id)}&team=${encodeURIComponent(tab === "home" ? m.home_team_id : m.away_team_id)}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-bold"><Printer className="h-4 w-4" />Passes</Link>
          </div>
          <ul className="divide-y divide-white/5 rounded-3xl border border-white/10 bg-[#0D1310]">
            {list(tab).map((p) => { const v = p.eligibility?.verdict; const st = p.entry?.status; return (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                {p.photo_url ? <img src={p.photo_url} alt="" className="h-10 w-10 rounded-full object-cover" loading="lazy" /> : <span className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-xs font-black">{p.jersey ?? "?"}</span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{p.jersey != null ? `#${p.jersey} ` : ""}{p.name}</p>
                  <p className={`truncate text-[11px] ${v === "deny" ? "text-red-300" : v === "warn" ? "text-amber-200" : "text-white/45"}`}>{v === "ok" ? (p.eligibility.starting ? "Eligible · starting XI" : p.eligibility.in_lineup ? "Eligible · substitute" : "Eligible") : [...(p.eligibility?.reasons || []), ...(p.eligibility?.warnings || [])][0]}</p>
                </div>
                {st && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${ENTRY[st]}`}>{st}</span>}
                <div className="flex shrink-0 gap-1">
                  <button type="button" aria-label={`Mark ${p.name} entered`} onClick={() => mark(p, "entered")} className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 hover:border-[#BFFE00]"><Check className="h-4 w-4" /></button>
                  <button type="button" aria-label={`Deny ${p.name}`} onClick={() => mark(p, "denied")} className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 hover:border-red-400"><X className="h-4 w-4" /></button>
                </div>
              </li>); })}
            {list(tab).length === 0 && <li className="p-6 text-center text-sm text-white/50">No players.</li>}
          </ul>
        </div>
      )}

      {tab === "fans" && (
        <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-5 text-center">
          <p className="text-sm text-white/65">Show or print this at the entrance. Fans scan it to check in, and it opens Fan Man of the Match and the banter for this game.</p>
          <div className="my-5 flex justify-center"><QrImage value={fanUrl} size={240} alt="Fan check-in QR" /></div>
          <p className="text-2xl font-black">{data.fans.total} fans checked in</p>
          <p className="text-xs text-white/50">{data.fans.home} {m.home} · {data.fans.away} {m.away} · {data.fans.signed_in} signed in</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link to={`/checkin-poster/${encodeURIComponent(m.id)}?k=${encodeURIComponent(data.fan_key)}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#BFFE00] text-sm font-black text-black"><Printer className="h-4 w-4" />Print poster</Link>
            <button type="button" onClick={() => navigator.clipboard.writeText(fanUrl).then(() => toast.success("Link copied"), () => {})} className="min-h-11 rounded-xl border border-white/15 text-sm font-bold">Copy link</button>
          </div>
        </div>
      )}
    </Shell>
  );
}
function Shell({ children }) { return <div className="min-h-screen bg-[#070B08] pb-28 text-white"><div className="mx-auto max-w-2xl px-4 py-5">{children}</div></div>; }
