import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { listenForPWAUpdate } from "@/lib/pwaManager";
import { isStandaloneApp } from "@/lib/installPrompt";

// Small things that make SKOR feel like a native app. None of them change any page:
// 1. "New version ready" prompt: the installed app picks up each upload with one tap, instead of waiting until
//    every SKOR window is closed.
// 2. Pull to refresh (installed app only, where the browser's own pull-to-refresh is switched off): refetches the
//    data on screen without reloading the page.
// 3. A soft fade when the page changes (opacity only, so fixed bars are not affected).
// 4. A light tap feel on the bottom bar on Android.
const NO_PULL = /^\/(match-desk|match-day|match-operator|referee|analyst\/matches|cast|organizer\/print|print|gate)/;

export default function AppFeel() {
  const { pathname } = useLocation();
  const qc = useQueryClient();
  const standalone = useRef(isStandaloneApp());

  // 1. Update prompt.
  useEffect(() => listenForPWAUpdate((detail) => {
    if (!detail?.activate) return;
    toast("A new version of SKOR is ready", {
      id: "skor-update",
      description: detail.criticalRoute ? "Update when this match is finished." : "Tap update to get the latest features and fixes.",
      duration: Infinity,
      closeButton: true,
      action: { label: "Update", onClick: () => detail.activate() },
    });
  }), []);

  // 3. Page fade.
  useEffect(() => {
    const main = document.querySelector("main");
    if (!main || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    main.classList.remove("skor-page-in"); void main.offsetWidth; main.classList.add("skor-page-in");
    const t = setTimeout(() => main.classList.remove("skor-page-in"), 300);
    return () => clearTimeout(t);
  }, [pathname]);

  // 4. Tap feel on the bottom bar (Android vibrates; iPhone ignores it).
  useEffect(() => {
    if (!standalone.current || !navigator.vibrate) return undefined;
    const onTap = (e) => { if (e.target.closest?.("[data-haptic] a, [data-haptic] button")) { try { navigator.vibrate(8); } catch { /* not allowed */ } } };
    document.addEventListener("click", onTap, true);
    return () => document.removeEventListener("click", onTap, true);
  }, []);

  // 2. Pull to refresh.
  useEffect(() => {
    if (!standalone.current || NO_PULL.test(pathname)) return undefined;
    const pill = document.createElement("div");
    pill.className = "skor-ptr"; pill.setAttribute("aria-hidden", "true");
    pill.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>';
    document.body.appendChild(pill);
    let startY = null, dy = 0, busy = false;
    const max = 110, trigger = 72;
    const set = (d) => { pill.style.transform = `translate(-50%, ${Math.min(d, max) - 56}px) rotate(${d * 3}deg)`; pill.style.opacity = String(Math.min(1, d / trigger)); };
    const reset = () => { pill.style.transition = "transform .25s ease, opacity .25s ease"; set(0); setTimeout(() => { pill.style.transition = ""; }, 260); };
    const onStart = (e) => {
      if (busy || window.scrollY > 0 || e.touches.length !== 1) { startY = null; return; }
      const el = e.target; if (el.closest?.("input, textarea, select, [role=dialog], [data-no-ptr], .overflow-y-auto, .overflow-auto")) { startY = null; return; }
      startY = e.touches[0].clientY; dy = 0;
    };
    const onMove = (e) => {
      if (startY == null) return;
      dy = (e.touches[0].clientY - startY) * 0.5;
      if (dy <= 0 || window.scrollY > 0) { dy = 0; set(0); return; }
      set(dy);
    };
    const onEnd = async () => {
      if (startY == null) return;
      startY = null;
      if (dy < trigger) { reset(); return; }
      busy = true; pill.classList.add("spin"); set(trigger);
      try { navigator.vibrate?.(10); } catch { /* ignore */ }
      try { await Promise.race([qc.refetchQueries({ type: "active" }), new Promise((r) => setTimeout(r, 6000))]); } catch { /* offline: keep what is shown */ }
      pill.classList.remove("spin"); busy = false; dy = 0; reset();
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart); window.removeEventListener("touchmove", onMove); window.removeEventListener("touchend", onEnd);
      pill.remove();
    };
  }, [pathname, qc]);

  return null;
}
