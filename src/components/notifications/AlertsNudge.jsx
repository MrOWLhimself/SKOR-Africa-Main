import React, { useEffect, useState } from "react";
import { BellRing, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { enablePush, getPushState, isIos, isStandalone } from "@/lib/webPush";

const KEY = "skor-alerts-nudge-dismissed";
const dismissedRecently = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < 7 * 864e5; } catch { return false; } };

/**
 * A one-line "get alerts" prompt shown right after a fan does something that will have a follow-up
 * (prediction scored, Fan MOTM result, Team of the Week, fantasy deadline). Hidden once alerts are on,
 * when the browser cannot do push, or for a week after "Not now".
 */
export default function AlertsNudge({ reason = "Get an alert when the result is in.", className = "" }) {
  const { user } = useAuth();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(dismissedRecently);
  useEffect(() => { getPushState().then(setState, () => setState(null)); }, []);
  if (!user?.id || hidden || !state) return null;
  const iosNeedsInstall = !state.supported && state.reason === "ios-home-screen";
  if (state.subscribed || state.permission === "denied" || (!state.supported && !iosNeedsInstall)) return null;
  const close = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* preference only */ } setHidden(true); };
  const on = async () => {
    setBusy(true);
    try { await enablePush(user.id); toast.success("Alerts are on for this phone"); setHidden(true); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.07] p-3 text-left text-white ${className}`}>
      <BellRing className="h-5 w-5 shrink-0 text-[#BFFE00]" />
      <p className="min-w-0 flex-1 text-xs leading-5 text-white/75">{iosNeedsInstall && isIos() && !isStandalone() ? "On iPhone: tap Share, then Add to Home Screen, to get SKOR alerts." : reason}</p>
      {!iosNeedsInstall && <button type="button" onClick={on} disabled={busy} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-3 text-xs font-black text-black disabled:opacity-50">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}Turn on</button>}
      <button type="button" aria-label="Not now" onClick={close} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/45 hover:text-white"><X className="h-4 w-4" /></button>
    </div>
  );
}
