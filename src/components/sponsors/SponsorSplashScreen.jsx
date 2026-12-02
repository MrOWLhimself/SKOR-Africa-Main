import React, { useState, useEffect, useRef } from "react";
import { useSponsorImpression } from "@/lib/sponsorTracking";

export default function SponsorSplashScreen({ sponsor, tournamentId, onDismiss }) {
  const [visible, setVisible] = useState(true);
  const [countdown, setCountdown] = useState(3);
  const ref = useRef(null);
  useSponsorImpression(ref, sponsor, "splash");

  const dismiss = () => {
    setVisible(false);
    onDismiss?.();
  };

  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) {
          clearInterval(timer);
          dismiss();
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  if (!visible) return null;

  return (
    <div
      ref={ref}
      className="fixed inset-0 z-[999] flex flex-col items-center justify-center"
      style={{ background: "#0A0A0A" }}
    >
      {/* Background subtle pattern */}
      <div className="absolute inset-0 opacity-5" style={{
        backgroundImage: `repeating-linear-gradient(45deg, #BFFE00 0, #BFFE00 1px, transparent 0, transparent 50%)`,
        backgroundSize: "30px 30px"
      }} />

      <div className="relative flex flex-col items-center gap-8 px-8 text-center max-w-sm">
        {/* Sponsor logo */}
        <div className="w-40 h-40 rounded-3xl overflow-hidden bg-white flex items-center justify-center shadow-2xl shadow-black/50">
          {sponsor.logo_url ? (
            <img src={sponsor.logo_url} alt={sponsor.company_name} className="w-full h-full object-contain p-4" />
          ) : (
            <span className="font-heading text-3xl text-black">{sponsor.company_name?.[0]}</span>
          )}
        </div>

        {/* Title sponsor label */}
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.3em] mb-1" style={{ color: "#BFFE00" }}>
            TITLE SPONSOR
          </p>
          <p className="font-heading text-3xl text-white">{sponsor.company_name}</p>
          {sponsor.tagline && (
            <p className="text-sm mt-2" style={{ color: "rgba(255,255,255,0.5)" }}>{sponsor.tagline}</p>
          )}
        </div>

        {/* Powered by */}
        <p className="text-xs" style={{ color: "rgba(255,255,255,0.3)" }}>
          Presented on <span style={{ color: "#BFFE00" }}>Skôr Africa</span>
        </p>
      </div>

      {/* Skip / countdown */}
      <button
        onClick={dismiss}
        className="absolute bottom-10 right-6 flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-full"
        style={{ background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", border: "1px solid rgba(255,255,255,0.15)" }}
      >
        Skip {countdown > 0 && <span className="font-heading text-base text-white">{countdown}</span>}
      </button>
    </div>
  );
}