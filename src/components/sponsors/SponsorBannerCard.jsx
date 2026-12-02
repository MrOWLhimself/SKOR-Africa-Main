import React, { useRef } from "react";
import { trackSponsorClick, useSponsorImpression } from "@/lib/sponsorTracking";
import { ExternalLink, MessageCircle } from "lucide-react";

export default function SponsorBannerCard({ sponsor, placement = "overview_banner" }) {
  const ref = useRef(null);
  useSponsorImpression(ref, sponsor, placement);
  if (!sponsor) return null;

  const tierLabel = {
    official_partner: "OFFICIAL PARTNER",
    official_sponsor: "OFFICIAL SPONSOR",
    title: "TITLE SPONSOR",
  }[sponsor.tier] || "SPONSOR";

  return (
    <div ref={ref} className="rounded-2xl overflow-hidden mb-6"
      style={{ background: "linear-gradient(135deg, #161B22 0%, #1a2332 100%)", border: "1px solid rgba(191,254,0,0.2)" }}>
      <div className="flex items-center gap-4 p-4">
        {/* Logo */}
        <div className="w-16 h-16 rounded-xl overflow-hidden bg-white flex items-center justify-center shrink-0 shadow-lg">
          {sponsor.logo_url ? (
            <img src={sponsor.logo_url} alt={sponsor.company_name} className="w-full h-full object-contain p-1.5" />
          ) : (
            <span className="font-heading text-2xl text-black">{sponsor.company_name?.[0]}</span>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] mb-0.5" style={{ color: "#BFFE00" }}>
            {tierLabel}
          </p>
          <p className="font-heading text-xl text-white truncate">{sponsor.company_name}</p>
          {sponsor.tagline && (
            <p className="text-xs mt-0.5 truncate" style={{ color: "rgba(255,255,255,0.5)" }}>{sponsor.tagline}</p>
          )}
        </div>
      </div>

      {/* Actions */}
      {(sponsor.website_url || sponsor.whatsapp) && (
        <div className="flex border-t" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
          {sponsor.website_url && (
            <a href={sponsor.website_url} target="_blank" rel="noopener noreferrer" onClick={() => trackSponsorClick(sponsor, placement, /wa\.me|whatsapp\.com/i.test(sponsor.website_url) ? "whatsapp" : "website")}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold transition-colors hover:bg-white/5"
              style={{ color: "rgba(255,255,255,0.6)" }}>
              {/wa\.me|whatsapp\.com/i.test(sponsor.website_url) ? <><MessageCircle className="w-3.5 h-3.5" /> Chat on WhatsApp</> : <><ExternalLink className="w-3.5 h-3.5" /> Visit Website</>}
            </a>
          )}
          {sponsor.website_url && sponsor.whatsapp && (
            <div style={{ width: 1, background: "rgba(255,255,255,0.06)" }} />
          )}
          {sponsor.whatsapp && (
            <a href={`https://wa.me/${sponsor.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" onClick={() => trackSponsorClick(sponsor, placement, "whatsapp")}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold"
              style={{ color: "#25D366" }}>
              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
            </a>
          )}
        </div>
      )}
    </div>
  );
}