import React from "react";
import { BadgeCheck, Crown, Star } from "lucide-react";

// SKOR Ballers levels: open (Ballers), stars (Ballers Stars), elite (Ballers Elite).
export const BALLERS = "SKOR Ballers";
export const TIERS = {
  open: { name: "Ballers", short: "Ballers", cls: "bg-white/10 text-white/80" },
  stars: { name: "Ballers Stars", short: "Stars", cls: "bg-amber-300 text-black" },
  elite: { name: "Ballers Elite", short: "Elite", cls: "bg-[#BFFE00] text-black" },
};

export function TierBadge({ tier, verified, className = "" }) {
  if (!tier || tier === "open") return verified ? <span className={`inline-flex items-center gap-1 rounded-full bg-sky-400/15 px-2 py-0.5 text-[10px] font-black uppercase text-sky-300 ${className}`}><BadgeCheck className="h-3 w-3" />Verified</span> : null;
  const t = TIERS[tier];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${t.cls} ${className}`}>{tier === "stars" ? <Star className="h-3 w-3" /> : <Crown className="h-3 w-3" />}{t.short}{verified ? <BadgeCheck className="h-3 w-3" /> : null}</span>;
}

