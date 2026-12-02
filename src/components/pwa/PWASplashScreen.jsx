import React, { useEffect, useState } from "react";

export default function PWASplashScreen() {
  const [visible, setVisible] = useState(() => { try { return sessionStorage.getItem("skor_pwa_splash_seen") !== "1"; } catch { return false; } });

  useEffect(() => {
    // Only show in standalone PWA mode
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;

    if (!isStandalone) {
      setVisible(false);
      return;
    }

    if (!visible) return;

    // Show the branded launch screen once per tab session only. If React
    // remounts while the user switches apps/tabs, do not replay the preload.
    try { sessionStorage.setItem("skor_pwa_splash_seen", "1"); } catch { setVisible(false); return; }
    const timer = setTimeout(() => setVisible(false), 1500);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center"
      style={{ background: "#0A0A0A" }}
    >
      <div className="text-center">
        <div
          className="font-heading text-7xl tracking-widest mb-2"
          style={{ color: "#BFFE00" }}
        >
          SKÔR
        </div>
        <div
          className="font-heading text-xl tracking-[0.5em]"
          style={{ color: "rgba(255,255,255,0.35)" }}
        >
          AFRICA
        </div>
      </div>
    </div>
  );
}