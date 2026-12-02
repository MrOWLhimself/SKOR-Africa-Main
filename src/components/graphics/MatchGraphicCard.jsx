import React, { useState, useRef } from "react";
import { saveImageToDevice } from "@/lib/saveImage";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Share2, X, Image } from "lucide-react";
import { toast } from "sonner";
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);

/**
 * MatchGraphicCard
 * type: "fixture" | "match_result"
 * match: Match or KnockoutSlot object
 * tournament: Tournament object (for name, accent_color)
 * slot: KnockoutSlot (optional, for penalty/ET data)
 * trigger: optional ReactNode
 */
export default function MatchGraphicCard({ type, match, tournament, slot, trigger }) {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const cardRef = useRef();

  const accent = tournament?.accent_color || "#BFFE00";
  const tournamentName = tournament?.name || "Tournament";

  // Resolve names/scores from either a Match or a KnockoutSlot
  const home = match?.home_team_name || slot?.home_team_name || "Home";
  const away = match?.away_team_name || slot?.away_team_name || "Away";
  const round = match?.round_name || slot?.round_name || match?.stage || "";
  const venue = match?.venue || "";
  const matchDate = match?.match_date || slot?.match_date || "";
  const matchTime = match?.match_time || slot?.match_time || "";
  const motm = match?.man_of_match_name || "";

  // Scores — for knockout slot, sum 90 + ET for display
  const homeScore90 = slot ? (slot.home_score_90 ?? match?.home_score ?? 0) : (match?.home_score ?? 0);
  const awayScore90 = slot ? (slot.away_score_90 ?? match?.away_score ?? 0) : (match?.away_score ?? 0);
  const homeET = slot?.home_score_et ?? 0;
  const awayET = slot?.away_score_et ?? 0;
  const homeFullTime = homeScore90 + homeET;
  const awayFullTime = awayScore90 + awayET;

  const wentToPens = slot?.went_to_pens || false;
  const wentToET = slot?.went_to_et || false;
  const homePens = slot?.home_score_pens ?? 0;
  const awayPens = slot?.away_score_pens ?? 0;

  // Winner for result card
  const winnerName = slot?.winner_team_name || (
    type === "match_result"
      ? homeFullTime > awayFullTime ? home
        : awayFullTime > homeFullTime ? away
        : null
      : null
  );
  const isDraw = type === "match_result" && !wentToPens && homeFullTime === awayFullTime;

  // Penalty winner text
  const penWinner = wentToPens
    ? (homePens > awayPens ? home : away)
    : null;

  const downloadCard = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(cardRef.current, { useCORS: true, scale: 2, backgroundColor: null });
      await saveImageToDevice(canvas, `skor-${type}-${home}-vs-${away}.png`.replace(/\s+/g, "-"));
    } catch {
      toast.error("Download failed. Try again.");
    }
    setDownloading(false);
  };

  const shareCard = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(cardRef.current, { useCORS: true, scale: 2, backgroundColor: null });
      canvas.toBlob(async (blob) => {
        if (!blob) { setDownloading(false); return; }
        const file = new File([blob], "match-graphic.png", { type: "image/png" });
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: `${home} vs ${away}` });
        } else {
          await saveImageToDevice(blob, "match-graphic.png");
        }
        setDownloading(false);
      }, "image/png");
    } catch {
      toast.error("Share failed."); setDownloading(false);
    }
  };

  return (
    <>
      <span onClick={() => setOpen(true)} className="cursor-pointer">
        {trigger || (
          <button
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full"
            style={{ background: "rgba(191,254,0,0.08)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.2)" }}
          >
            <Image className="w-3.5 h-3.5" />
            {type === "fixture" ? "Fixture Graphic" : "Result Graphic"}
          </button>
        )}
      </span>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm w-full bg-card border-border p-0 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="font-heading text-white text-lg">
              {type === "fixture" ? "Fixture Graphic" : "Result Graphic"}
            </span>
            <button onClick={() => setOpen(false)}><X className="w-5 h-5 text-muted-foreground" /></button>
          </div>

          <div className="p-4 space-y-4">
            {/* Card preview */}
            <div
              ref={cardRef}
              className="relative overflow-hidden select-none"
              style={{
                background: "linear-gradient(135deg, #0D1117 0%, #0f1a24 50%, #0D1117 100%)",
                border: `2px solid ${accent}22`,
                borderRadius: 20,
                minHeight: 320,
                fontFamily: "'DM Sans', sans-serif",
              }}
            >
              {/* Top accent bar */}
              <div style={{ height: 4, background: `linear-gradient(90deg, ${accent}, ${accent}88)` }} />

              {/* Brand */}
              <div className="absolute top-4 right-4 text-[9px] font-extrabold tracking-widest"
                style={{ color: `${accent}80` }}>SKÔR AFRICA</div>

              <div className="px-5 pt-4 pb-5">
                {/* Tournament name */}
                <p className="text-[10px] font-bold uppercase tracking-widest mb-1"
                  style={{ color: `${accent}99` }}>{tournamentName}</p>

                {/* Stage/round */}
                {round && (
                  <p className="text-[10px] uppercase tracking-wider mb-3"
                    style={{ color: "rgba(255,255,255,0.35)" }}>{round}</p>
                )}

                {type === "fixture" ? (
                  /* ── FIXTURE LAYOUT ── */
                  <>
                    {/* Teams */}
                    <div className="flex items-center justify-between gap-2 my-4">
                      <div className="flex-1 text-center">
                        <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-2 font-heading text-2xl"
                          style={{ background: `${accent}18`, border: `2px solid ${accent}40` }}>
                          {home[0]?.toUpperCase() || "?"}
                        </div>
                        <p className="font-bold text-white text-sm leading-tight">{home}</p>
                      </div>

                      <div className="flex flex-col items-center gap-1">
                        <span className="font-heading text-3xl" style={{ color: accent }}>VS</span>
                        <span className="text-[10px] uppercase tracking-widest"
                          style={{ color: "rgba(255,255,255,0.3)" }}>Fixture</span>
                      </div>

                      <div className="flex-1 text-center">
                        <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-2 font-heading text-2xl"
                          style={{ background: "rgba(255,255,255,0.06)", border: "2px solid rgba(255,255,255,0.15)" }}>
                          {away[0]?.toUpperCase() || "?"}
                        </div>
                        <p className="font-bold text-white text-sm leading-tight">{away}</p>
                      </div>
                    </div>

                    {/* Match details */}
                    <div className="grid grid-cols-3 gap-2 mt-3">
                      {matchDate && (
                        <div className="rounded-xl px-2 py-2 text-center"
                          style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
                          <p className="text-[9px] uppercase tracking-wider mb-0.5" style={{ color: "rgba(255,255,255,0.35)" }}>Date</p>
                          <p className="text-xs font-semibold text-white">{matchDate}</p>
                        </div>
                      )}
                      {matchTime && (
                        <div className="rounded-xl px-2 py-2 text-center"
                          style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
                          <p className="text-[9px] uppercase tracking-wider mb-0.5" style={{ color: "rgba(255,255,255,0.35)" }}>Time</p>
                          <p className="text-xs font-semibold text-white">{matchTime}</p>
                        </div>
                      )}
                      {venue && (
                        <div className="rounded-xl px-2 py-2 text-center col-span-1"
                          style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
                          <p className="text-[9px] uppercase tracking-wider mb-0.5" style={{ color: "rgba(255,255,255,0.35)" }}>Venue</p>
                          <p className="text-[10px] font-semibold text-white truncate">{venue}</p>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* ── RESULT LAYOUT ── */
                  <>
                    {/* Teams + Score */}
                    <div className="flex items-center justify-between gap-2 my-4">
                      <div className="flex-1 text-center">
                        <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-2 font-heading text-2xl ${winnerName === home && !isDraw ? "ring-2" : ""}`}
                          style={{
                            background: winnerName === home && !isDraw ? `${accent}25` : "rgba(255,255,255,0.06)",
                            border: winnerName === home && !isDraw ? `2px solid ${accent}` : "2px solid rgba(255,255,255,0.12)",
                          }}>
                          {home[0]?.toUpperCase() || "?"}
                        </div>
                        <p className={`font-bold text-sm leading-tight ${winnerName === home && !isDraw ? "text-white" : "text-white/60"}`}>{home}</p>
                        {winnerName === home && !isDraw && (
                          <p className="text-[9px] font-extrabold uppercase tracking-wider mt-0.5" style={{ color: accent }}>Winner</p>
                        )}
                      </div>

                      <div className="flex flex-col items-center gap-0.5">
                        <span className="font-heading text-4xl text-white leading-none">
                          {homeFullTime} — {awayFullTime}
                        </span>
                        {wentToET && !wentToPens && (
                          <span className="text-[9px] uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.4)" }}>After Extra Time</span>
                        )}
                        {wentToPens && (
                          <span className="text-[9px] uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.4)" }}>After Extra Time</span>
                        )}
                        {isDraw && (
                          <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: accent }}>Draw</span>
                        )}
                        <span className="text-[9px] uppercase tracking-widest mt-0.5" style={{ color: "rgba(255,255,255,0.3)" }}>Full Time</span>
                      </div>

                      <div className="flex-1 text-center">
                        <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-2 font-heading text-2xl`}
                          style={{
                            background: winnerName === away && !isDraw ? `${accent}25` : "rgba(255,255,255,0.06)",
                            border: winnerName === away && !isDraw ? `2px solid ${accent}` : "2px solid rgba(255,255,255,0.12)",
                          }}>
                          {away[0]?.toUpperCase() || "?"}
                        </div>
                        <p className={`font-bold text-sm leading-tight ${winnerName === away && !isDraw ? "text-white" : "text-white/60"}`}>{away}</p>
                        {winnerName === away && !isDraw && (
                          <p className="text-[9px] font-extrabold uppercase tracking-wider mt-0.5" style={{ color: accent }}>Winner</p>
                        )}
                      </div>
                    </div>

                    {/* Penalty score — clearly separate */}
                    {wentToPens && penWinner && (
                      <div className="rounded-xl px-3 py-2 text-center mt-1"
                        style={{ background: "rgba(255,165,0,0.08)", border: "1px solid rgba(255,165,0,0.2)" }}>
                        <p className="text-[9px] uppercase tracking-widest mb-0.5" style={{ color: "rgba(255,165,0,0.7)" }}>Penalty Shootout</p>
                        <p className="text-sm font-bold text-white">
                          {home} {homePens} — {awayPens} {away}
                        </p>
                        <p className="text-[11px] font-semibold mt-0.5" style={{ color: accent }}>
                          {penWinner} wins {homePens > awayPens ? homePens : awayPens}–{homePens > awayPens ? awayPens : homePens} on penalties
                        </p>
                      </div>
                    )}

                    {/* MOTM */}
                    {motm && (
                      <div className="rounded-xl px-3 py-2 text-center mt-2"
                        style={{ background: `${accent}0D`, border: `1px solid ${accent}25` }}>
                        <p className="text-[9px] uppercase tracking-widest mb-0.5" style={{ color: `${accent}80` }}>Man of the Match</p>
                        <p className="text-sm font-bold text-white">⭐ {motm}</p>
                      </div>
                    )}
                  </>
                )}

                {/* Bottom brand line */}
                <div className="mt-4 flex items-center justify-center gap-2">
                  <div className="h-px flex-1" style={{ background: `${accent}25` }} />
                  <p className="text-[9px] font-extrabold tracking-widest" style={{ color: `${accent}55` }}>skôr.africa</p>
                  <div className="h-px flex-1" style={{ background: `${accent}25` }} />
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={downloadCard} disabled={downloading} className="gap-2">
                <Download className="w-4 h-4" /> Download
              </Button>
              <Button onClick={shareCard} disabled={downloading} className="bg-primary text-primary-foreground gap-2">
                <Share2 className="w-4 h-4" /> {downloading ? "..." : "Share"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}