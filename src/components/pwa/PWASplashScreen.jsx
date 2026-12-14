import React, { useEffect, useState } from "react";

// Branded launch screen for the installed app (standalone mode only), once per session.
// The mark draws in, the lime bar fills, then the screen fades out. Reduced motion: a short static hold.
export default function PWASplashScreen() {
  const [phase, setPhase] = useState(() => {
    try {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
      return standalone && sessionStorage.getItem("skor_pwa_splash_seen") !== "1" ? "in" : "done";
    } catch { return "done"; }
  });

  // Each phase owns its own timer. (One effect keyed on phase used to cancel the "done" timer when the
  // phase moved to "out", leaving an invisible full-screen layer that swallowed every tap.)
  useEffect(() => {
    if (phase !== "in") return undefined;
    try { sessionStorage.setItem("skor_pwa_splash_seen", "1"); } catch { /* storage blocked: still dismiss below */ }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setPhase("out"), reduced ? 500 : 1150);
    return () => clearTimeout(t);
  }, [phase]);
  useEffect(() => {
    if (phase !== "out") return undefined;
    const t = setTimeout(() => setPhase("done"), 400);
    return () => clearTimeout(t);
  }, [phase]);
  // Safety net: whatever happens, the splash is gone after 4 seconds.
  useEffect(() => { const t = setTimeout(() => setPhase("done"), 4000); return () => clearTimeout(t); }, []);

  if (phase === "done") return null;

  return (
    <div
      aria-hidden="true"
      className="skor-splash fixed inset-0 z-[9999] flex flex-col items-center justify-center"
      style={{ opacity: phase === "out" ? 0 : 1, pointerEvents: phase === "out" ? "none" : "auto", transition: "opacity .4s ease" }}
    >
      <style>{`
        .skor-splash{background:radial-gradient(110% 60% at 50% 38%,rgba(191,254,0,.14),transparent 62%),#070B08}
        .skor-splash .mk{animation:skorPop .6s cubic-bezier(.2,.9,.25,1.2) both}
        .skor-splash .wd{animation:skorUp .55s .18s ease-out both}
        .skor-splash .bar i{display:block;height:100%;border-radius:inherit;background:#BFFE00;transform-origin:left;animation:skorFill 1s .2s cubic-bezier(.6,0,.2,1) both}
        @keyframes skorPop{from{opacity:0;transform:scale(.7)}to{opacity:1;transform:none}}
        @keyframes skorUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
        @keyframes skorFill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
        @media (prefers-reduced-motion:reduce){.skor-splash *{animation:none!important}}
      `}</style>
      <img src="/icon-192.png" alt="" width="88" height="88" className="mk h-[88px] w-[88px] rounded-[26px] shadow-[0_24px_70px_-18px_rgba(191,254,0,.55)]" />
      <div className="wd mt-6 text-center">
        <div className="font-heading text-[44px] leading-none tracking-[.14em] text-white">SKÔR <span style={{ color: "#BFFE00" }}>AFRICA</span></div>
        <div className="mt-2 text-[10px] font-black uppercase tracking-[.42em] text-white/40">Every match on record</div>
      </div>
      <div className="bar mt-8 h-[3px] w-28 overflow-hidden rounded-full bg-white/10"><i /></div>
    </div>
  );
}
