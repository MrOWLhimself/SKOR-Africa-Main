import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, ExternalLink, Eye, EyeOff, Goal, Loader2, Pause, Play, QrCode, RefreshCw, RotateCcw, Tv, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

const LIME = "#BFFE00";
const PERIODS = [["1H", "1st half"], ["HT", "Half-time"], ["2H", "2nd half"], ["FT", "Full-time"], ["ET1", "ET 1"], ["ET2", "ET 2"], ["PENS", "Pens"]];
const CARDS = [["none", "Clear"], ["lineup_home", "Home lineup"], ["lineup_away", "Away lineup"], ["stats", "Stats"], ["scorers", "Goals"], ["standings", "Standings"], ["motm", "Player of match"], ["halftime", "Half-time"], ["fulltime", "Full-time"], ["upcoming", "Up next"], ["sponsor", "Sponsor"]];
// Basketball has its own console clock and score, so only the cards that do not need football data.
const BBX_CARDS = new Set(["none", "lineup_home", "lineup_away", "standings", "motm", "upcoming", "sponsor"]);

async function call(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

// Skor Cast controls for the match desk: OBS link (+ QR), overlay clock, quick goal,
// cards, stream link. Basketball uses its own console clock, so that section is hidden.
export default function BroadcastPanel({ match, onClose, onQuickGoal, sport = "football" }) {
  const basketball = /basketball/i.test(sport);
  const [qr, setQr] = useState("");
  const [link, setLink] = useState(null);
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [watch, setWatch] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const l = await call("cast_get_link", { p_match_id: match.id });
        if (off) return;
        setLink(l); setWatch(l.watch_url || "");
        const { data } = await supabase.from("match_overlay_state").select("*").eq("match_id", match.id).maybeSingle();
        if (!off) setState(data);
      } catch (e) { if (!off) setErr(e.message); }
    })();
    return () => { off = true; };
  }, [match.id]);

  const url = link ? `${window.location.origin}/cast/${encodeURIComponent(match.id)}?k=${link.key}` : "";

  const patch = useCallback(async (p) => {
    setBusy(true);
    try { setState(await call("cast_set_state", { p_match_id: match.id, p_patch: p })); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  }, [match.id]);

  const showQr = async () => {
    if (qr) { setQr(""); return; }
    try {
      const QR = (await import("qrcode")).default;
      setQr(await QR.toDataURL(url, { margin: 1, width: 360, errorCorrectionLevel: "M" }));
    } catch { toast.error("Could not make the QR code. Copy the link instead."); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success("Overlay link copied. Paste it into an OBS Browser source."); }
    catch { window.prompt("Copy this link into OBS:", url); }
  };
  const rotate = async () => {
    if (!window.confirm("Make a new link? The old link stops working in OBS straight away.")) return;
    setBusy(true);
    try { setLink(await call("cast_rotate_key", { p_match_id: match.id })); toast.success("New link ready. Update it in OBS."); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const saveStream = async (live) => {
    setBusy(true);
    try { const l = await call("cast_set_stream", { p_match_id: match.id, p_watch_url: watch, p_is_live: live }); setLink(l); toast.success(live ? "Match page now shows LIVE with your stream." : "Stream link saved."); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const s = state || {};
  const elapsedMin = Math.floor(((s.paused_elapsed_ms || 0) + (s.clock_running && s.period_started_at ? Date.now() - new Date(s.period_started_at).getTime() : 0)) / 60000);

  return (
    <div className="fixed inset-0 z-[80] grid place-items-end bg-black/70 sm:place-items-center" role="dialog" aria-modal="true" aria-label="Skor Cast">
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-white/10 bg-[#0d1410] p-4 text-white sm:max-w-lg sm:rounded-2xl">
        <div className="mb-3 flex items-center gap-2">
          <Tv className="h-5 w-5" style={{ color: LIME }} /><h2 className="text-lg font-black">Skor Cast</h2>
          <Link to="/help/skor-cast" target="_blank" className="ml-2 text-xs text-white/60 underline">How to set up OBS</Link>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid h-10 w-10 place-items-center rounded-xl border border-white/10"><X className="h-4 w-4" /></button>
        </div>
        {err && <p className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{err}</p>}
        {!link && !err && <p className="flex items-center gap-2 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" />Getting the overlay link…</p>}
        {link && <>
          <section className="rounded-xl border border-white/10 p-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-white/50">1. Overlay link for OBS</h3>
            <p className="mt-1 break-all rounded-lg bg-black/40 p-2 font-mono text-[11px] text-white/70">{url}</p>
            <div className="mt-2 grid grid-cols-4 gap-2">
              <button type="button" onClick={copy} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-black text-black" style={{ background: LIME }}><Copy className="h-4 w-4" />Copy</button>
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 text-sm font-bold"><ExternalLink className="h-4 w-4" />Open</a>
              <button type="button" onClick={rotate} disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 text-sm font-bold disabled:opacity-40"><RefreshCw className="h-4 w-4" />New link</button>
              <button type="button" onClick={showQr} aria-pressed={!!qr} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 text-sm font-bold"><QrCode className="h-4 w-4" />QR</button>
            </div>
            {qr && <div className="mt-2 grid justify-items-center gap-1 rounded-xl bg-white p-3 text-center text-[11px] font-semibold text-black"><img src={qr} alt="QR code for the overlay link" width="180" height="180" />Scan on the streaming computer or phone to open the overlay.</div>}
            <p className="mt-2 text-[11px] text-white/50">OBS: Browser source, width 1920, height 1080. Keep the link private: anyone with it can show your overlay. Options: add <code>&amp;layout=top-center</code> (or bottom, top-right…), <code>&amp;theme=light</code>{basketball ? null : <>, <code>&amp;template=basketball</code></>}.</p>
          </section>

          {basketball ? <p className="mt-3 rounded-xl border border-white/10 p-3 text-xs text-white/60">The overlay follows the basketball console: score, quarter, game clock and team fouls update by themselves every few seconds.</p> : <section className="mt-3 rounded-xl border border-white/10 p-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-white/50">2. Clock</h3>
              <span className="ml-auto text-xs text-white/60">{s.period && s.period !== "PRE" ? `${s.period} · ${elapsedMin}' in period${s.clock_running ? " · running" : " · paused"}` : "Following the match desk clock"}</span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <button type="button" disabled={busy || s.clock_running} onClick={() => patch({ action: "start" })} className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl text-sm font-black text-black disabled:opacity-40" style={{ background: LIME }}><Play className="h-4 w-4" />Start</button>
              <button type="button" disabled={busy || !s.clock_running} onClick={() => patch({ action: "pause" })} className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-white/15 text-sm font-bold disabled:opacity-40"><Pause className="h-4 w-4" />Pause</button>
              <button type="button" disabled={busy} onClick={() => patch({ action: "reset" })} className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-white/15 text-sm font-bold disabled:opacity-40"><RotateCcw className="h-4 w-4" />Reset</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">{PERIODS.map(([p, label]) => <button key={p} type="button" disabled={busy} aria-pressed={s.period === p} onClick={() => patch({ action: "set_period", period: p })} className={`min-h-9 rounded-full border px-3 text-xs font-bold ${s.period === p ? "border-transparent text-black" : "border-white/15 text-white/70"}`} style={s.period === p ? { background: LIME } : undefined}>{label}</button>)}</div>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <span className="text-white/60">Added time</span>
              <button type="button" disabled={busy || !s.stoppage_minutes} onClick={() => patch({ stoppage_minutes: Math.max(0, (s.stoppage_minutes || 0) - 1) })} className="h-9 w-9 rounded-lg border border-white/15 font-black disabled:opacity-40">−</button>
              <b className="w-8 text-center">+{s.stoppage_minutes || 0}</b>
              <button type="button" disabled={busy || (s.stoppage_minutes || 0) >= 30} onClick={() => patch({ stoppage_minutes: (s.stoppage_minutes || 0) + 1 })} className="h-9 w-9 rounded-lg border border-white/15 font-black disabled:opacity-40">+</button>
              <button type="button" disabled={busy} onClick={() => { const v = window.prompt("Minutes played in this period (to fix the clock):", String(elapsedMin)); if (v != null && /^\d{1,3}$/.test(v.trim())) patch({ elapsed_seconds: Number(v) * 60 }); }} className="ml-auto min-h-9 rounded-lg border border-white/15 px-3 text-xs font-bold">Fix time</button>
            </div>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <span className="text-white/60">Nudge clock</span>
              <button type="button" disabled={busy || !s.period || s.period === "PRE"} onClick={() => patch({ adjust_seconds: -10 })} className="min-h-9 rounded-lg border border-white/15 px-3 text-xs font-black disabled:opacity-40">−10s</button>
              <button type="button" disabled={busy || !s.period || s.period === "PRE"} onClick={() => patch({ adjust_seconds: 10 })} className="min-h-9 rounded-lg border border-white/15 px-3 text-xs font-black disabled:opacity-40">+10s</button>
            </div>
            {onQuickGoal && <div className="mt-3 border-t border-white/10 pt-3">
              <p className="text-xs font-black uppercase tracking-wider text-white/50">Quick goal</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {[["home", match.home_team_id, match.home_team_name], ["away", match.away_team_id, match.away_team_name]].map(([side, id, name]) => (
                  <button key={side} type="button" disabled={!id} onClick={() => onQuickGoal(id)} className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[#BFFE00]/40 px-2 text-sm font-black text-[#BFFE00] disabled:opacity-40"><Goal className="h-4 w-4" /><span className="truncate">{name || (side === "home" ? "Home" : "Away")}</span></button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-white/50">Pick the scorer next. It is saved as an official goal and the banner shows on the overlay.</p>
            </div>}
          </section>}

          <section className="mt-3 rounded-xl border border-white/10 p-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-white/50">3. On screen</h3>
              <button type="button" disabled={busy} onClick={() => patch({ scorebug_visible: !(s.scorebug_visible ?? true) })} className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-bold">{s.scorebug_visible === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}Scorebug {s.scorebug_visible === false ? "hidden" : "on"}</button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">{CARDS.filter(([c]) => !basketball || BBX_CARDS.has(c)).map(([c, label]) => <button key={c} type="button" disabled={busy} aria-pressed={(s.active_card || "none") === c} onClick={() => patch({ active_card: c })} className={`min-h-11 rounded-xl border px-2 text-xs font-bold ${(s.active_card || "none") === c ? "border-transparent text-black" : "border-white/15 text-white/80"}`} style={(s.active_card || "none") === c ? { background: LIME } : undefined}>{label}</button>)}</div>
            <p className="mt-2 text-[11px] text-white/50">{basketball ? "The scorebug shows the score, quarter, clock and team fouls (BONUS when a team reaches the limit)." : "Goals, cards and substitutions logged on the desk pop up on the overlay by themselves."}</p>
            <button type="button" onClick={() => setPreview((v) => !v)} className="mt-2 min-h-9 w-full rounded-lg border border-white/10 text-xs font-bold text-white/70">{preview ? "Hide preview" : "Show preview (uses data)"}</button>
            {preview && <div className="relative mt-2 overflow-hidden rounded-lg border border-white/10 bg-[repeating-conic-gradient(#1b1b1b_0%_25%,#262626_0%_50%)] bg-[length:16px_16px]" style={{ aspectRatio: "16 / 9" }}>
              <iframe title="Overlay preview" src={url} className="pointer-events-none absolute left-0 top-0 origin-top-left border-0" style={{ width: 1920, height: 1080, transform: "scale(var(--s))", "--s": 0.24 }} ref={(el) => { if (el) el.style.setProperty("--s", String(el.parentElement.clientWidth / 1920)); }} />
            </div>}
          </section>

          <section className="mt-3 rounded-xl border border-white/10 p-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-white/50">4. Watch link on the match page</h3>
            <input type="url" inputMode="url" value={watch} onChange={(e) => setWatch(e.target.value)} placeholder="https://youtube.com/live/…" className="mt-2 min-h-11 w-full rounded-xl border border-white/15 bg-black/30 px-3 text-sm" />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => saveStream(!link.is_live)} className={`min-h-11 rounded-xl text-sm font-black disabled:opacity-40 ${link.is_live ? "border border-red-400 text-red-300" : "bg-red-500 text-white"}`}>{link.is_live ? "Stop LIVE" : "Go LIVE"}</button>
              <button type="button" disabled={busy} onClick={() => saveStream(link.is_live)} className="min-h-11 rounded-xl border border-white/15 text-sm font-bold disabled:opacity-40">Save link</button>
            </div>
          </section>
        </>}
      </div>
    </div>
  );
}
