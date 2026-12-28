import React, { useEffect, useState } from "react";
import { BellRing, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { disablePush, enablePush, getPushState } from "@/lib/webPush";

// Turns lock-screen alerts on or off for this device (standard web push, no Firebase).
export default function PushAlertsButton({ className = "", compact = false, onChange }) {
  const { user } = useAuth();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => getPushState().then(setState).catch(() => setState({ supported: false, reason: "unsupported" }));
  useEffect(() => { refresh(); }, []);
  if (!user?.id || !state) return null;

  const note = "text-xs leading-5 text-white/55";
  if (!state.supported) {
    return <p className={`${note} ${className}`}>{state.reason === "ios-home-screen" ? "Phone alerts on iPhone: add SKOR to your Home Screen (Share, then Add to Home Screen), then turn them on from the app." : "This browser does not support phone alerts."}</p>;
  }
  if (state.permission === "denied") {
    return <p className={`${note} ${className}`}>Phone alerts are blocked for SKOR. Allow notifications for skor.africa in your browser settings to turn them on.</p>;
  }
  const turnOn = async () => {
    setBusy(true);
    try { await enablePush(user.id); toast.success("Phone alerts are on. Goals, kick-off and results will reach your lock screen."); }
    catch (e) { toast.error(e?.message || "Phone alerts could not be turned on."); }
    finally { setBusy(false); refresh(); onChange?.(); }
  };
  const turnOff = async () => {
    setBusy(true);
    try { await disablePush(); toast.success("Phone alerts are off for this device."); }
    catch (e) { toast.error(e?.message || "Phone alerts could not be turned off."); }
    finally { setBusy(false); refresh(); onChange?.(); }
  };
  if (state.subscribed) {
    return (
      <div className={`flex flex-wrap items-center gap-3 ${className}`}>
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#BFFE00]"><Check className="h-4 w-4" /> Phone alerts on for this device</span>
        <button type="button" onClick={turnOff} disabled={busy} className="min-h-11 rounded-xl border border-white/15 px-3 text-xs font-bold text-white/70 disabled:opacity-50">Turn off</button>
      </div>
    );
  }
  return (
    <button type="button" onClick={turnOn} disabled={busy} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black disabled:opacity-50 ${className}`}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
      {compact ? "Phone alerts" : "Turn on phone alerts"}
    </button>
  );
}
