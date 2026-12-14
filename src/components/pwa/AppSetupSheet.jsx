import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bell, Check, Download, FileText, Loader2, Radio, Share, WifiOff, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { enablePush, getPushState } from "@/lib/webPush";

// One-time phone setup: 1) add SKOR to the Home Screen, 2) turn on alerts. Shown on phones only, after a short
// delay, and again at most once a week after "Not now". Each step disappears when it is already done.
const KEY = "skor-app-setup-dismissed";
const dismissedRecently = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < 7 * 864e5; } catch { return true; } };
const HIDDEN = /^\/(admin|match-desk|gate|login|register|squad|organizer\/print|print|embed|club-embed)/;

export default function AppSetupSheet() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { platform, isInstalled, isStandalone, installAndroid, canInstallAndroid } = usePWAInstall();
  const [push, setPush] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const mobile = platform === "ios" || platform === "android";
  const installed = isInstalled || isStandalone;

  useEffect(() => { getPushState().then(setPush, () => setPush(null)); }, [user?.id, installed]);
  useEffect(() => {
    if (!mobile || dismissedRecently()) return undefined;
    let visits = 0; try { visits = Number(localStorage.getItem("skor_visit_count") || 0); } catch { /* storage blocked */ }
    const t = setTimeout(() => setOpen(true), visits >= 2 ? 6000 : 25000);
    return () => clearTimeout(t);
  }, [mobile]);

  const needInstall = !installed;
  const iosNeedsInstall = platform === "ios" && !installed;
  const needAlerts = !!user?.id && push && !push.subscribed && push.permission !== "denied" && (push.supported || iosNeedsInstall);
  if (!open || HIDDEN.test(pathname) || (!needInstall && !needAlerts)) return null;

  const close = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ } setOpen(false); };
  const install = async () => {
    const r = await installAndroid();
    if (r === "accepted") toast.success("SKOR is on your Home Screen");
  };
  const alertsOn = async () => {
    setBusy(true);
    try { await enablePush(user.id); toast.success("Alerts are on. You'll hear goals, lineups and results."); setPush(await getPushState()); if (!needInstall) close(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const Step = ({ n, done, title, children }) => (
    <div className="flex gap-3 border-b border-white/[.06] py-3 last:border-0">
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black ${done ? "bg-[#BFFE00] text-black" : "bg-white/10 text-white"}`}>{done ? <Check className="h-4 w-4" /> : n}</span>
      <div className="min-w-0 flex-1"><p className="text-sm font-black">{title}</p>{children}</div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/65 backdrop-blur-sm" onClick={close}>
      <div role="dialog" aria-modal="true" aria-labelledby="app-setup-title" className="skor-sheet relative w-full max-w-md overflow-hidden rounded-t-[30px] border-t border-white/10 bg-[#0C130F] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 text-white shadow-[0_-30px_80px_-20px_rgba(0,0,0,.8)]" onClick={(e) => e.stopPropagation()}>
        <style>{`.skor-sheet{animation:skorSheet .38s cubic-bezier(.2,.9,.3,1) both}@keyframes skorSheet{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}@media (prefers-reduced-motion:reduce){.skor-sheet{animation:none}}`}</style>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(80%_100%_at_50%_0%,rgba(191,254,0,.16),transparent)]" />
        <div className="relative mx-auto mb-4 h-1.5 w-11 rounded-full bg-white/20" />
        <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-white/50 hover:bg-white/5"><X className="h-5 w-5" /></button>
        <div className="relative flex items-center gap-4">
          <img src="/icon-192.png" alt="" width="64" height="64" className="h-16 w-16 rounded-[18px] shadow-[0_14px_40px_-12px_rgba(191,254,0,.55)]" />
          <div className="min-w-0">
            <h2 id="app-setup-title" className="font-heading text-[30px] leading-none tracking-wide">SKÔR AFRICA</h2>
            <p className="mt-1 text-xs text-white/50">Free app · Live scores, stats and reports</p>
          </div>
        </div>
        <ul className="relative mt-5 grid grid-cols-3 gap-2 text-center">
          {[[Radio, "Live scores", "Goals as they happen"], [FileText, "Reports", "Read and download"], [WifiOff, "Works offline", "Recent pages saved"]].map(([Icon, t, d]) => (
            <li key={t} className="rounded-2xl border border-white/[.07] bg-white/[.03] px-2 py-3">
              <Icon className="mx-auto h-5 w-5 text-[#BFFE00]" />
              <p className="mt-1.5 text-[12px] font-black leading-tight">{t}</p>
              <p className="mt-0.5 text-[10px] leading-tight text-white/45">{d}</p>
            </li>
          ))}
        </ul>

        <div className="relative mt-4 rounded-2xl border border-white/10 bg-black/25 px-4">
          <Step n={1} done={!needInstall} title="Add SKOR to your Home Screen">
            {needInstall && (platform === "android" && canInstallAndroid
              ? <button type="button" onClick={install} className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black shadow-[0_10px_30px_-10px_rgba(191,254,0,.7)]"><Download className="h-4 w-4" />Install the app</button>
              : platform === "ios"
                ? <p className="mt-1 text-xs leading-relaxed text-white/60">Tap <Share className="inline h-3.5 w-3.5 -translate-y-0.5 text-[#BFFE00]" /> <b className="text-white">Share</b> at the bottom of Safari, then <b className="text-white">Add to Home Screen</b>. Open SKOR from the new icon.</p>
                : <p className="mt-1 text-xs text-white/60">Open the browser menu (⋮) and tap <b className="text-white">Install app</b> or <b className="text-white">Add to Home screen</b>.</p>)}
          </Step>
          {user?.id && (
            <Step n={2} done={!!push?.subscribed} title="Turn on goal alerts">
              {!push?.subscribed && (iosNeedsInstall
                ? <p className="mt-1 text-xs text-white/60">On iPhone this works after step 1: open SKOR from your Home Screen, then turn alerts on.</p>
                : <button type="button" onClick={alertsOn} disabled={busy} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 text-xs font-black disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4 text-[#BFFE00]" />}Turn on alerts</button>)}
            </Step>
          )}
        </div>
        <button type="button" onClick={close} className="relative mt-2 min-h-11 w-full text-sm font-bold text-white/50">Not now</button>
      </div>
    </div>
  );
}
