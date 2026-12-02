import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ShieldAlert, AlertTriangle } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { myPlayerPasses, origin } from "@/lib/matchday";
import { passUrl } from "@/lib/matchdayRules";
import { QrImage } from "@/components/matchday/QrBits";
import CompetitionPassShare, { CompetitionPassDownload } from "@/components/player/CompetitionPassShare";
import PhotoGate from "@/components/player/PhotoGate";

const TONE = { ok: ["text-[#BFFE00]", BadgeCheck, "Eligible"], warn: ["text-amber-300", AlertTriangle, "Check notes"], deny: ["text-red-300", ShieldAlert, "Not eligible"] };

/** The signed-in player's match day passes (one per active competition). Shown only to the pass owner. */
export default function PlayerQRCode({ profile }) {
  const { user } = useAuth();
  const { data: passes = [] } = useQuery({ queryKey: ["my-player-passes", user?.id], queryFn: myPlayerPasses, enabled: !!user, staleTime: 60000 });
  // On a public profile, only show passes when the viewer owns that profile.
  const mine = profile?.id ? passes.filter((x) => x.profile_id === profile.id) : passes;
  const [i, setI] = useState(0);
  if (!user || mine.length === 0) return null;
  const p = mine[Math.min(i, mine.length - 1)];
  const [tone, Icon, label] = TONE[p.eligibility?.verdict] || TONE.deny;
  return (
    <div className="rounded-2xl border border-border/50 bg-card p-4 text-center">
      <p className="text-[11px] font-black uppercase tracking-widest text-primary">Match day pass</p>
      {mine.length > 1 && <select aria-label="Competition" value={i} onChange={(e) => setI(Number(e.target.value))} className="mt-2 min-h-9 w-full rounded-lg border border-border bg-background px-2 text-sm">{mine.map((x, n) => <option key={x.id} value={n}>{x.competition}</option>)}</select>}
      <div className="mt-3 flex justify-center"><QrImage value={passUrl(origin(), p.pass_code)} size={176} alt="Your match day pass QR" /></div>
      <p className="mt-2 text-sm font-black">{p.jersey != null ? `#${p.jersey} · ` : ""}{p.name}</p>
      <p className="text-xs text-muted-foreground">{p.team} · {p.competition}</p>
      <p className={`mt-1 inline-flex items-center gap-1 text-xs font-bold ${tone}`}><Icon className="h-3.5 w-3.5" />{label}</p>
      {p.eligibility?.reasons?.[0] && <p className="mt-1 text-[11px] text-muted-foreground">{p.eligibility.reasons[0]}</p>}
      <p className="mt-2 font-mono text-[11px] tracking-wider text-muted-foreground">{p.pass_code}</p>
      <p className="mt-4 text-[11px] font-black uppercase tracking-widest text-primary">Competition card</p>
      <PhotoGate hasPhoto={!!p.photo_url} canUpload label="Get my competition card" className="mt-2 w-full bg-primary text-black">
        {(photo) => {
          const card = photo ? { ...p, photo_url: photo } : p;
          return (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <CompetitionPassShare pass={card} label="Share" className="w-full !border-0 !bg-primary !text-black !font-black" />
              <CompetitionPassDownload pass={card} label="Download" className="min-h-10 w-full justify-center rounded-xl border border-border text-xs font-bold" />
            </div>
          );
        }}
      </PhotoGate>
      <p className="mt-1 text-[10px] text-muted-foreground">Show this at the gate. Officials scan it to confirm you are registered and eligible.</p>
    </div>
  );
}
