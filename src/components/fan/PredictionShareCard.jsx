import React, { useEffect, useState } from "react";
import { Zap, Share2 } from "lucide-react";

const FORMAT = {
  story: "aspect-[9/16] w-[320px] sm:w-[360px]",
  square: "aspect-square w-[320px] sm:w-[420px]",
  landscape: "aspect-[16/9] w-[420px] sm:w-[620px]",
};

// Team names shrink to fit instead of splitting a word across lines.
function nameSize(name) {
  const longest = Math.max(0, ...String(name || "").split(/\s+/).map((w) => w.length));
  if (longest > 12) return "text-[9px] sm:text-[11px]";
  if (longest > 9 || String(name).length > 18) return "text-[10px] sm:text-xs";
  if (String(name).length > 12) return "text-[11px] sm:text-sm";
  return "text-[12px] sm:text-base";
}

export default function PredictionShareCard({ card, match, prediction, userName, homeLogo, awayLogo, shareUrl, format="story", animated=false }) {
  const payload = card?.payload || {};
  const home = match?.home_team_name || payload.home_team || "HOME";
  const away = match?.away_team_name || payload.away_team || "AWAY";
  const hs = prediction?.predicted_home_score ?? payload.home_score ?? 0;
  const as = prediction?.predicted_away_score ?? payload.away_score ?? 0;
  const extras = prediction?.extras || {};
  const tournament = payload.tournament_name || "SKOR AFRICA";
  const sponsor = card?.sponsor_name;
  const accent = card?.template_key === 'competition-accent' ? (payload.accent_color || '#BFFE00') : '#BFFE00';
  // QR drawn on the device so the saved image never waits on (or loses) an outside QR service.
  const [qr, setQr] = useState(null);
  useEffect(() => { let live = true; if (!shareUrl) { setQr(null); return undefined; } import("qrcode").then(({ default: QR }) => QR.toDataURL(shareUrl, { width: 220, margin: 1, color: { dark: "#BFFE00", light: "#080A0C" } })).then((u) => { if (live) setQr(u); }).catch(() => {}); return () => { live = false; }; }, [shareUrl]);
  const chips = [
    extras.btts ? `BTTS: ${extras.btts}` : null,
    extras.over_under ? `O/U 2.5: ${extras.over_under}` : null,
    extras.first_scorer ? `1st scorer: ${extras.first_scorer}` : null,
    extras.motm ? `MOTM: ${extras.motm}` : null,
    prediction?.confidence_level && prediction.confidence_level !== "normal" ? `${prediction.confidence_level.toUpperCase()} CONFIDENCE` : null,
  ].filter(Boolean).slice(0, format === "landscape" ? 3 : 5);

  return <div
    className={`${FORMAT[format] || FORMAT.story} relative overflow-hidden rounded-[28px] border border-[#bffe0038] bg-[#060807] text-white shadow-2xl ${animated ? "prediction-card-motion" : ""}`}
    style={{fontFamily:"Inter,system-ui,sans-serif", borderColor:`${accent}38`}}
  >
    <div className="absolute inset-0 opacity-90" style={{background:`radial-gradient(circle at 72% 18%, ${accent}2e, transparent 24%), radial-gradient(circle at 10% 92%, ${accent}1c, transparent 32%), linear-gradient(145deg,#030504 0%,#0a0d0b 56%,#050605 100%)`}} />
    <div className="absolute -right-16 top-20 h-52 w-52 rounded-full border border-[#bffe0026]" />
    <div className="absolute -right-5 top-31 h-32 w-32 rounded-full border border-[#bffe0019]" />
    <div className="relative z-10 flex h-full flex-col p-[7%]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[10px] sm:text-xs font-black tracking-[.26em] text-[#bffe00]">SKOR PREDICTION</div>
          <div className="mt-1 text-[10px] sm:text-xs text-white/55 uppercase tracking-[.14em]">{tournament}</div>
        </div>
        <img src="/icon-192.png" alt="SKOR" className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl object-contain bg-white/95 p-1" />
      </div>

      <div className={`flex-1 flex flex-col justify-center ${format === "landscape" ? "py-2" : "py-5"}`}>
        <div className="text-center text-[11px] sm:text-sm uppercase tracking-[.2em] text-white/50">{card?.mode === "challenge" ? `${userName || "A SKOR fan"} challenges you` : `${userName || "A SKOR fan"} predicts`}</div>
        <div className={`mt-4 grid grid-cols-[1fr_auto_1fr] items-center ${format === "landscape" ? "gap-4" : "gap-2"}`}>
          <div className="text-center min-w-0">
            <div className="mx-auto mb-2 h-14 w-14 sm:h-20 sm:w-20 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-center overflow-hidden">
              <img src={homeLogo || "/icon-192.png"} onError={e=>{e.currentTarget.src='/icon-192.png'}} className="h-full w-full object-contain p-1" />
            </div>
            <div className={`font-black uppercase leading-tight ${nameSize(home)}`}>{home}</div>
          </div>
          <div className="text-center px-1">
            <div className="font-heading text-[58px] sm:text-[82px] leading-none tracking-tight whitespace-nowrap">{hs}<span className="text-[#bffe00] mx-2">:</span>{as}</div>
            <div className="mt-2 whitespace-nowrap text-[9px] sm:text-[11px] uppercase tracking-[.2em] text-white/45">FULL-TIME PICK</div>
          </div>
          <div className="text-center min-w-0">
            <div className="mx-auto mb-2 h-14 w-14 sm:h-20 sm:w-20 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-center overflow-hidden">
              <img src={awayLogo || "/icon-192.png"} onError={e=>{e.currentTarget.src='/icon-192.png'}} className="h-full w-full object-contain p-1" />
            </div>
            <div className={`font-black uppercase leading-tight ${nameSize(away)}`}>{away}</div>
          </div>
        </div>

        {chips.length > 0 && <div className="mt-5 flex flex-wrap justify-center gap-2">
          {chips.map(chip => <span key={chip} className="inline-flex items-center rounded-full border border-[#bffe0030] bg-[#bffe0010] px-3 py-1.5 text-[9px] sm:text-[11px] font-bold uppercase leading-none tracking-wider text-[#dfff78]">{chip}</span>)}
        </div>}
      </div>

      <div className="border-t border-white/10 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[#bffe00]"><Zap className="h-4 w-4"/><span className="text-[10px] sm:text-xs font-bold uppercase tracking-[.16em]">Can you beat this?</span></div>
            <div className="mt-1 text-[10px] sm:text-xs text-white/65">Tap the shared link and drop your own prediction.</div>
            {sponsor && <div className="mt-2 text-[9px] sm:text-[10px] uppercase tracking-[.15em] text-white/40">Prediction card powered with {sponsor}</div>}
          </div>
          {qr && <div className="shrink-0 rounded-xl border border-[#bffe0040] bg-[#080a0c] p-1.5">
            <img src={qr} alt="Prediction QR" className="h-14 w-14 sm:h-16 sm:w-16" />
          </div>}
        </div>
        <div className="mt-3 flex items-center justify-between text-[9px] sm:text-[10px] uppercase tracking-[.18em] text-white/35">
          <span>SKOR.AFRICA</span><span className="flex items-center gap-1"><Share2 className="h-3 w-3"/> SHARE • CHALLENGE • WIN</span>
        </div>
      </div>
    </div>
  </div>;
}
