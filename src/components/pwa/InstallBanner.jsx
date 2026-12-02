import React, { useState, useEffect } from "react";
import { X, Download } from "lucide-react";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import InstallPrompt from "./InstallPrompt";

const BANNER_DISMISSED_KEY = "skor_pwa_banner_dismissed";

export default function InstallBanner() {
  const {
    showPrompt,
    setShowPrompt,
    platform,
    isInstalled,
    isStandalone,
    dismiss,
    installAndroid,
    canInstallAndroid,
  } = usePWAInstall();

  const [showBanner, setShowBanner] = useState(false);

  // Show persistent bottom banner after 10s on mobile if not installed
  useEffect(() => {
    if (isInstalled || isStandalone || platform === "desktop" || platform === "unknown") return;
    let dismissed;
    try { dismissed = localStorage.getItem(BANNER_DISMISSED_KEY); } catch { /* Storage may be blocked. */ }
    if (dismissed) return;

    const timer = setTimeout(() => setShowBanner(true), 10_000);
    return () => clearTimeout(timer);
  }, [isInstalled, isStandalone, platform]);

  const dismissBanner = () => {
    setShowBanner(false);
    try { localStorage.setItem(BANNER_DISMISSED_KEY, "1"); } catch { /* Storage may be blocked. */ }
  };

  if (isInstalled || isStandalone) return null;

  return (
    <>
      {/* Persistent bottom banner */}
      {showBanner && !showPrompt && (
        <div
          data-pwa-banner="true" className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-4 right-4 z-40 flex items-center justify-between gap-3 px-4 py-3 rounded-2xl"
          style={{
            background: "rgba(17,17,17,0.97)",
            border: "1px solid rgba(191,254,0,0.25)",
            boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-[#BFFE00]/10"><Download className="h-4 w-4" style={{ color: "#BFFE00" }} /></span>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">Install Skôr Africa App</p>
              <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
                Quick access to your sports
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => { setShowBanner(false); setShowPrompt(true); }}
              className="flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-xl font-heading text-sm tracking-wide"
              style={{ background: "#BFFE00", color: "#0A0A0A" }}
            >
              <Download className="w-3.5 h-3.5" />
              Install
            </button>
            <button onClick={dismissBanner}
              aria-label="Dismiss install banner" className="w-11 h-11 flex items-center justify-center rounded-full"
              style={{ background: "rgba(255,255,255,0.07)" }}>
              <X className="w-3.5 h-3.5" style={{ color: "rgba(255,255,255,0.4)" }} />
            </button>
          </div>
        </div>
      )}

      {/* Full install prompt modal */}
      {showPrompt && (
        <InstallPrompt
          platform={platform}
          canInstallAndroid={canInstallAndroid}
          onInstall={async()=>{const outcome=await installAndroid();if(outcome === "unavailable") setShowPrompt(true);}}
          onDismiss={dismiss}
        />
      )}
    </>
  );
}