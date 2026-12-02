import React from "react";
import { X, Share, Plus } from "lucide-react";

const LOGO_URL = "/icon-192.png";

export default function InstallPrompt({ platform, canInstallAndroid, onInstall, onDismiss }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(8px)" }}>
      <div className="w-full sm:max-w-sm max-h-[90dvh] rounded-t-3xl sm:rounded-3xl overflow-y-auto pb-[env(safe-area-inset-bottom)]"
        style={{ background: "#111111", border: "1px solid rgba(255,255,255,0.08)" }}>

        {/* Header */}
        <div className="flex items-center justify-between p-5 pb-0">
          <div className="flex items-center gap-3">
            <img src={LOGO_URL} alt="Skôr Africa" className="w-12 h-12 rounded-2xl" />
            <div>
              <p className="font-heading text-lg leading-none" style={{ color: "#BFFE00" }}>SKÔR AFRICA</p>
              <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.4)" }}>Sports Tournament Platform</p>
            </div>
          </div>
          <button onClick={onDismiss}
            className="w-11 h-11 rounded-full flex items-center justify-center" aria-label="Dismiss installation instructions"
            style={{ background: "rgba(255,255,255,0.08)" }}>
            <X className="w-4 h-4" style={{ color: "rgba(255,255,255,0.5)" }} />
          </button>
        </div>

        <div className="p-5">
          <h2 className="font-heading text-3xl leading-tight mb-2">
            INSTALL SKÔR AFRICA APP
          </h2>
          <p className="text-sm mb-6" style={{ color: "rgba(255,255,255,0.55)" }}>
            Install on your home screen for live scores, match updates and tournament news, with previously visited pages available offline. Live updates need an internet connection.
          </p>

          {/* iOS instructions */}
          {platform === "ios" && (
            <div className="space-y-4 mb-5">
              <div className="rounded-2xl p-4"
                style={{ background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.15)" }}>
                <p className="font-heading text-xs tracking-widest mb-4"
                  style={{ color: "#BFFE00" }}>FOR iPHONE (iOS)</p>

                <div className="flex items-start gap-3 mb-4">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 font-heading text-sm"
                    style={{ background: "#BFFE00", color: "#0A0A0A" }}>1</div>
                  <div>
                    <p className="text-sm font-medium">Tap the Share button</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs"
                        style={{ background: "rgba(255,255,255,0.08)" }}>
                        <Share className="w-3.5 h-3.5" />
                        <span>Share</span>
                      </div>
                      <span className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
                        in Safari (open SKOR in Safari first)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 font-heading text-sm"
                    style={{ background: "#BFFE00", color: "#0A0A0A" }}>2</div>
                  <div>
                    <p className="text-sm font-medium">Scroll down and tap</p>
                    <div className="flex items-center gap-1.5 mt-1.5 px-3 py-1.5 rounded-lg w-fit text-xs"
                      style={{ background: "rgba(255,255,255,0.08)" }}>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add to Home Screen</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Android instructions */}
          {platform === "android" && (
            <div className="mb-5">
              <div className="rounded-2xl p-4 mb-4"
                style={{ background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.15)" }}>
                <p className="font-heading text-xs tracking-widest mb-3"
                  style={{ color: "#BFFE00" }}>FOR ANDROID</p>
                {canInstallAndroid ? (
                  <p className="text-sm" style={{ color: "rgba(255,255,255,0.55)" }}>
                    Tap the button below to install directly to your home screen.
                  </p>
                ) : (
                  <p className="text-sm" style={{ color: "rgba(255,255,255,0.55)" }}>
                    Open Chrome menu <span className="font-bold text-white">⋮</span> and tap{" "}
                    <span className="font-semibold text-white">"Install App"</span>
                  </p>
                )}
              </div>

              {canInstallAndroid && (
                <button onClick={onInstall}
                  className="w-full py-4 rounded-2xl font-heading text-xl tracking-wide"
                  style={{ background: "#BFFE00", color: "#0A0A0A" }}>
                  INSTALL APP
                </button>
              )}
            </div>
          )}

          {/* Dismiss */}
          <button onClick={onDismiss}
            className="w-full py-3 text-sm"
            style={{ color: "rgba(255,255,255,0.35)" }}>
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
}