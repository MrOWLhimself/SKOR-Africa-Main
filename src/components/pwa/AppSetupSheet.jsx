import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bell, Check, Download, Loader2, Share, X } from "lucide-react";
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
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-[2px]" onClick={close}>
      <div role="dialog" aria-modal="true" aria-labelledby="app-setup-title" className="relative w-full max-w-md rounded-t-[28px] border-t border-[#BFFE00]/30 bg-[#101812] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-white/20" />
        <button type="button" onClick={close} aria-label="Close" className="absolute right-4 top-3 grid h-9 w-9 place-items-center rounded-full text-white/50"><X className="h-5 w-5" /></button>
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#BFFE00] text-black"><Bell className="h-7 w-7" /></span>
        <h2 id="app-setup-title" className="mt-3 text-center text-xl font-black">Never miss a goal</h2>
        <p className="mt-1 text-center text-sm text-white/60">Get SKOR on your phone with a sound for your team's goals, lineups, results and prediction points.</p>

        <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 px-4">
          <Step n={1} done={!needInstall} title="Add SKOR to your Home Screen">
            {needInstall && (platform === "android" && canInstallAndroid
              ? <button type="button" onClick={install} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/10 px-3 text-xs font-black"><Download className="h-4 w-4" />Install app</button>
              : platform === "ios"
                ? <p className="mt-1 text-xs text-white/60">Tap <Share className="inline h-3.5 w-3.5 -translate-y-0.5" /> Share at the bottom of Safari, then <b>Add to Home Screen</b>. Open SKOR from the new icon.</p>
                : <p className="mt-1 text-xs text-white/60">Open the browser menu (⋮) and tap <b>Install app</b> or <b>Add to Home screen</b>.</p>)}
          </Step>
          {user?.id && (
            <Step n={2} done={!!push?.subscribed} title="Turn on alerts">
              {!push?.subscribed && (iosNeedsInstall
                ? <p className="mt-1 text-xs text-white/60">On iPhone this works after step 1: open SKOR from your Home Screen, then turn alerts on.</p>
                : <button type="button" onClick={alertsOn} disabled={busy} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#BFFE00] px-4 text-xs font-black text-black disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}Turn on alerts</button>)}
            </Step>
          )}
        </div>
        <button type="button" onClick={close} className="mt-3 min-h-11 w-full text-sm font-bold text-white/55">Not now</button>
      </div>
    </div>
  );
}
