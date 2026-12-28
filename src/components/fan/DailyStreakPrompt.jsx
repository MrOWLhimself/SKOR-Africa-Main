import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Flame, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { dailyCheckin } from "@/lib/fanLeague";

// Small pill shown once a day to signed-in fans: "Keep your streak: check in +5". Remembered per device, so it
// never calls the server until tapped. Hidden on organiser, admin and match-desk screens.
const KEY = "skor-daily-checkin-day";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
const seen = () => { try { return localStorage.getItem(KEY) === today(); } catch { return true; } };
export const markCheckedInToday = () => { try { localStorage.setItem(KEY, today()); } catch { /* private mode */ } };
const HIDDEN = /^\/(admin|organizer|organiser|competition-operations|match-desk|gate|squad|tournament-dashboard|club-manager-dashboard|login|register|fan$|athlete\/|players\/)/;

export default function DailyStreakPrompt() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const qc = useQueryClient();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user?.id || seen()) { setShow(false); return undefined; }
    const t = setTimeout(() => setShow(true), 2500);
    return () => clearTimeout(t);
  }, [user?.id]);
  if (!show || HIDDEN.test(pathname)) return null;
  const close = () => { markCheckedInToday(); setShow(false); };
  const go = async () => {
    setBusy(true);
    try {
      const r = await dailyCheckin();
      markCheckedInToday(); setShow(false);
      if (!r?.already) toast.success(r?.bonus ? `🔥 Day ${r.streak}! +${r.earned} points (streak bonus)` : `🔥 Day ${r.streak} streak. +${r.earned} points`, { action: { label: "My SKOR", onClick: () => { window.location.href = "/fan"; } } });
      qc.invalidateQueries({ queryKey: ["fan-home"] });
    } catch (e) { toast.error(e.message); setShow(false); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 md:bottom-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex w-full max-w-sm items-center gap-3 rounded-2xl border border-orange-400/40 bg-[#14100A]/95 p-2.5 pl-3 text-white shadow-2xl shadow-black/50 backdrop-blur">
        <span className="text-2xl">🔥</span>
        <p className="min-w-0 flex-1 text-xs leading-tight"><b className="block text-sm">Keep your streak alive</b><span className="text-white/60">Daily check-in · +5 points</span></p>
        <button type="button" onClick={go} disabled={busy} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-300 to-orange-500 px-3 text-xs font-black text-black disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flame className="h-4 w-4" />}Check in</button>
        <button type="button" aria-label="Not today" onClick={close} className="grid h-9 w-9 place-items-center rounded-full text-white/45 hover:text-white"><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
