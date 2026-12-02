import React from "react";

export default function SponsorFooterBar({ sponsors }) {
  if (!sponsors?.length) return null;

  return (
    <div className="mt-8 pt-6" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
      <p className="text-center text-[10px] font-extrabold uppercase tracking-[0.25em] mb-4"
        style={{ color: "rgba(255,255,255,0.25)" }}>
        TOURNAMENT PARTNERS
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        {sponsors.map(s => (
          <a key={s.id}
            href={s.website_url || undefined}
            target={s.website_url ? "_blank" : undefined}
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-3 py-2 rounded-xl transition-all hover:opacity-80"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
            {s.logo_url ? (
              <img src={s.logo_url} alt={s.company_name} className="h-7 w-auto max-w-[80px] object-contain" style={{ filter: "brightness(0) invert(1)" }} />
            ) : (
              <span className="text-xs font-bold text-white/60">{s.company_name}</span>
            )}
          </a>
        ))}
      </div>
    </div>
  );
}