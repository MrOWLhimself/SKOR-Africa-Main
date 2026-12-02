import React from "react";

// Shown between team scores on live match for Title Sponsor
export default function SponsorLiveBadge({ sponsor }) {
  if (!sponsor) return null;

  return (
    <div className="flex flex-col items-center gap-0.5 py-1 px-2 rounded-lg"
      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
      {sponsor.logo_url ? (
        <img src={sponsor.logo_url} alt={sponsor.company_name}
          className="h-5 w-auto max-w-[56px] object-contain"
          style={{ filter: "brightness(0) invert(1)", opacity: 0.7 }} />
      ) : (
        <span className="text-[9px] font-bold" style={{ color: "rgba(255,255,255,0.4)" }}>
          {sponsor.company_name}
        </span>
      )}
      <span className="text-[8px] uppercase tracking-wider" style={{ color: "rgba(255,255,255,0.25)" }}>
        presents
      </span>
    </div>
  );
}