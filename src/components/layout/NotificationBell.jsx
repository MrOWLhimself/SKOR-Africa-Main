import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { countUnreadNotifications } from "@/lib/notificationsV51";
import { supabase } from "@/lib/supabase";
import { healPush } from "@/lib/webPush";
import { setAppBadgeCount, shareUnreadWithServiceWorker, clearAppBadge } from "@/lib/appBadge";

// Browsers only allow sound after the person has interacted with the page, so the audio engine is unlocked on the
// first tap/click anywhere and reused for every chime after that.
let audioCtx = null;
// iPhone Safari only unlocks audio inside touchend/click (not pointerdown), and needs a sound to actually play during
// that tap, so a silent one-sample buffer is played. Note: the iPhone ring/silent switch still mutes web sound.
const unlockAudio = () => {
  try {
    if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
    if (!audioCtx) return;
    if (audioCtx.state !== "running") audioCtx.resume?.();
    const src = audioCtx.createBufferSource();
    src.buffer = audioCtx.createBuffer(1, 1, 22050);
    src.connect(audioCtx.destination); src.start(0);
  } catch { /* sound unavailable */ }
};
const UNLOCK_EVENTS = ["touchend", "click", "keydown", "pointerdown"];
const SOUND_KEY = "skor-notification-sound";
const soundOn = () => { try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } };

/** Chime + vibration (vibration works on Android; iPhone browsers do not allow it). `strong` is for workflow alerts. */
export function alertNewNotification(strong = false) {
  try { if (navigator.vibrate) navigator.vibrate(strong ? [220, 90, 220, 90, 320] : [140, 70, 140]); } catch { /* not supported */ }
  if (!soundOn() || !audioCtx) return;
  if (audioCtx.state !== "running") { try { audioCtx.resume?.(); } catch { /* blocked */ } if (audioCtx.state !== "running") return; }
  const now = audioCtx.currentTime;
  (strong ? [[784, 0], [1047, 0.16], [1568, 0.32]] : [[880, 0], [1320, 0.14]]).forEach(([freq, at]) => {
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = "sine"; osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(strong ? 0.45 : 0.3, now + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.32);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now + at); osc.stop(now + at + 0.35);
  });
}

// Header bell: opens the notification centre, shows how many alerts are unread, and rings/vibrates when new ones arrive.
export default function NotificationBell({ className = "" }) {
  const { user } = useAuth();
  const previous = useRef(null);
  const navigate = useNavigate();
  const [ring, setRing] = useState(false);
  const { data: unread = 0 } = useQuery({
    queryKey: ["notification-unread", user?.id],
    enabled: !!user?.id,
    queryFn: () => countUnreadNotifications(user.id),
    staleTime: 15_000,
    refetchInterval: (query) => query.state.error ? 120_000 : 60_000,
    refetchIntervalInBackground: false,
    retry: false,
  });

  // Repair this device's phone-alert subscription if it was made with an old key (runs once per sign-in, silently).
  useEffect(() => { if (user?.id) { const t = setTimeout(() => healPush(user.id), 4000); return () => clearTimeout(t); } return undefined; }, [user?.id]);

  // Red count on the installed app icon follows the bell; cleared when signed out.
  useEffect(() => {
    if (!user?.id) { clearAppBadge(); return; }
    setAppBadgeCount(unread);
    shareUnreadWithServiceWorker(unread);
  }, [unread, user?.id]);

  useEffect(() => {
    const opts = { passive: true };
    UNLOCK_EVENTS.forEach((e) => window.addEventListener(e, unlockAudio, opts));
    return () => UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlockAudio));
  }, []);

  useEffect(() => {
    if (previous.current !== null && unread > previous.current) {
      // Show what arrived as a pop-up, not just a number on the bell. Lineup, squad and registration alerts get the
      // stronger chime and stay on screen until tapped.
      supabase.from("app_notifications").select("id,type,title,body,action_url").eq("user_id", user.id).is("read_at", null)
        .order("created_at", { ascending: false }).limit(1).maybeSingle()
        .then(({ data }) => {
          const strong = /^(lineup_|squad_|team_registered|discipline_|transfer|club_role|club_claim|match_desk)/.test(data?.type || "");
          alertNewNotification(strong);
          if (!data?.title) return;
          // Player pages stay clear of pop-ups; the bell still rings and keeps the count.
          if (/^\/(athlete|players)\//.test(window.location.pathname)) return;
          const open = data.action_url ? { label: "Open", onClick: () => { supabase.from("app_notifications").update({ read_at: new Date().toISOString() }).eq("id", data.id).then(() => {}); navigate(data.action_url); } } : undefined;
          toast(data.title, { id: `notification-${data.id}`, description: data.body || undefined, action: open, duration: strong ? Infinity : 8000, closeButton: true });
        }, () => alertNewNotification());
      setRing(true);
      const t = setTimeout(() => setRing(false), 1200);
      previous.current = unread;
      return () => clearTimeout(t);
    }
    previous.current = unread;
    return undefined;
  }, [unread]);

  if (!user?.id) return null;
  const label = unread ? `Notifications, ${unread > 99 ? "more than 99" : unread} unread` : "Notifications";
  return (
    <Link to="/notifications" aria-label={label} title={label} className={`relative inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground ${className}`}>
      <Bell className={`h-5 w-5 ${ring ? "animate-[skor-ring_0.9s_ease-in-out] text-primary" : ""}`} />
      <style>{"@keyframes skor-ring{0%,100%{transform:rotate(0)}15%{transform:rotate(18deg)}30%{transform:rotate(-16deg)}45%{transform:rotate(12deg)}60%{transform:rotate(-8deg)}75%{transform:rotate(4deg)}}"}</style>
      {unread > 0 && (
        <span aria-hidden="true" className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-[#FF3B30] px-1 text-center text-[10px] font-black leading-[18px] text-white shadow-[0_0_0_2px_hsl(var(--background))]">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
      <span className="sr-only" aria-live="polite">{ring ? "New notification" : ""}</span>
    </Link>
  );
}
