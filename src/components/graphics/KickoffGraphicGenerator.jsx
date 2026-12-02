import React, { useState, useRef, useCallback } from "react";
import { saveImageToDevice } from "@/lib/saveImage";
import { Button } from "@/components/ui/button";
import {
  X, Download, Share2, RefreshCw,
  Zap, Check
} from "lucide-react";
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";

// ── Constants ──────────────────────────────────────────────────────────────────
const ASPECT_RATIOS = [
  { id: "1:1", label: "1:1 Instagram", w: 1080, h: 1080, tw: "aspect-square", maxW: 420 },
  { id: "4:5", label: "4:5 Portrait", w: 1080, h: 1350, tw: "aspect-[4/5]", maxW: 360 },
  { id: "16:9", label: "16:9 Wide", w: 1280, h: 720, tw: "aspect-video", maxW: 560 },
  { id: "9:16", label: "9:16 Story", w: 1080, h: 1920, tw: "aspect-[9/16]", maxW: 260 },
];

const BACKGROUNDS = [
  { id: "dark_gradient", label: "Dark Gradient", style: "linear-gradient(135deg, #0a0a0a 0%, #111 40%, #1a1a1a 100%)" },
  { id: "stadium", label: "Stadium Lights", style: "radial-gradient(ellipse at 50% 0%, #1a2a0a 0%, #0a1a00 40%, #050a00 100%)" },
  { id: "neon", label: "Neon Dark", style: "linear-gradient(160deg, #050505 0%, #0d1a00 50%, #020202 100%)" },
  { id: "deep_blue", label: "Deep Blue", style: "linear-gradient(135deg, #020820 0%, #040d30 50%, #010510 100%)" },
  { id: "purple", label: "Dark Purple", style: "linear-gradient(135deg, #0a0510 0%, #180a28 50%, #080410 100%)" },
];

const TEMPLATES = [
  { id: "classic", label: "Classic" },
  { id: "minimal", label: "Minimal" },
  { id: "bold", label: "Bold" },
];

function fmtDate(d) {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function fmtTime(t) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  const hr = h % 12 || 12;
  return `${hr}:${String(m).padStart(2, "0")} ${ampm}`;
}

function TeamLogo({ src, name, size = 80 }) {
  const [err, setErr] = useState(false);
  const initials = (name || "?").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  if (!src || err) {
    return (
      <div style={{ width: size, height: size }} className="rounded-full bg-white/10 border-2 border-white/20 flex items-center justify-center flex-shrink-0">
        <span style={{ fontSize: size * 0.32, fontFamily: "var(--font-heading)", color: "#BFFE00" }}>{initials}</span>
      </div>
    );
  }
  return (
    <img src={src} alt={name} onError={() => setErr(true)} loading="lazy"
      style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />
  );
}

// ── Graphic Canvas ─────────────────────────────────────────────────────────────
function KickoffCanvas({ match, competition, season, opts, ratio, template }) {
  const r = ASPECT_RATIOS.find(a => a.id === ratio) || ASPECT_RATIOS[0];
  const bg = BACKGROUNDS.find(b => b.id === opts.background) || BACKGROUNDS[0];
  const isWide = ratio === "16:9";
  const isTall = ratio === "9:16";
  const isSquare = ratio === "1:1";

  const homeTeam = match.home_team_name || "Home Team";
  const awayTeam = match.away_team_name || "Away Team";
  const homeLogo = match.home_team_logo || match.home_logo_url;
  const awayLogo = match.away_team_logo || match.away_logo_url;
  const competitionName = match.competition_name || competition?.name || "";
  const seasonName = match.season_name || season?.name || "";
  const roundName = match.round_name || (match.round_number ? `Matchday ${match.round_number}` : "");
  const venue = opts.showVenue ? (match.venue || competition?.venue_name || "") : "";
  const referee = opts.showReferee ? (match.referee_name || "") : "";
  const kickoffDate = fmtDate(match.match_date);
  const kickoffTime = fmtTime(match.match_time);

  const logoSize = isWide ? 64 : isTall ? 90 : isSquare ? 80 : 80;

  return (
    <div
      id="kickoff-canvas"
      style={{
        background: bg.style,
        width: "100%",
        height: "100%",
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        fontFamily: "var(--font-body)",
      }}
    >
      {/* Background pattern overlay */}
      <div style={{
        position: "absolute", inset: 0, opacity: 0.03,
        backgroundImage: "repeating-linear-gradient(0deg, transparent, transparent 48px, rgba(191,254,0,0.5) 48px, rgba(191,254,0,0.5) 49px), repeating-linear-gradient(90deg, transparent, transparent 48px, rgba(191,254,0,0.5) 48px, rgba(191,254,0,0.5) 49px)",
      }} />

      {/* Glow effects */}
      <div style={{ position: "absolute", top: "-20%", left: "50%", transform: "translateX(-50%)", width: "60%", height: "50%", background: "radial-gradient(ellipse, rgba(191,254,0,0.07) 0%, transparent 70%)", pointerEvents: "none" }} />
      <div style={{ position: "absolute", bottom: "-10%", left: "20%", width: "30%", height: "40%", background: "radial-gradient(ellipse, rgba(191,254,0,0.04) 0%, transparent 70%)", pointerEvents: "none" }} />
      <div style={{ position: "absolute", bottom: "-10%", right: "20%", width: "30%", height: "40%", background: "radial-gradient(ellipse, rgba(191,254,0,0.04) 0%, transparent 70%)", pointerEvents: "none" }} />

      {/* ── TOP SECTION ── */}
      <div style={{ padding: isWide ? "18px 28px 12px" : "22px 24px 14px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flexShrink: 0 }}>
        {/* Competition logo + name */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {competition?.logo_url && (
            <img src={competition.logo_url} alt={competitionName} style={{ width: 32, height: 32, objectFit: "contain" }} loading="lazy" />
          )}
          {competitionName && (
            <span style={{ fontFamily: "var(--font-heading)", fontSize: isWide ? 13 : 15, color: "#BFFE00", letterSpacing: "0.15em", textTransform: "uppercase" }}>
              {competitionName}
            </span>
          )}
        </div>
        {seasonName && (
          <span style={{ fontSize: isWide ? 9 : 10, color: "rgba(255,255,255,0.45)", letterSpacing: "0.2em", textTransform: "uppercase" }}>{seasonName}</span>
        )}
        {roundName && (
          <div style={{ marginTop: 2, padding: "3px 14px", border: "1px solid rgba(191,254,0,0.3)", borderRadius: 100, background: "rgba(191,254,0,0.06)" }}>
            <span style={{ fontSize: isWide ? 8 : 9, color: "#BFFE00", letterSpacing: "0.22em", textTransform: "uppercase", fontWeight: 700 }}>{roundName}</span>
          </div>
        )}
      </div>

      {/* Top divider line */}
      <div style={{ height: 1, background: "linear-gradient(90deg, transparent, rgba(191,254,0,0.4), transparent)", margin: "0 24px", flexShrink: 0 }} />

      {/* ── CENTER: TEAMS ── */}
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: isWide ? "8px 20px" : "12px 16px", minHeight: 0 }}>
        {isWide ? (
          // Wide: horizontal layout
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 12 }}>
            {/* Home team */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, flex: 1 }}>
              <TeamLogo src={homeLogo} name={homeTeam} size={logoSize} />
              <span style={{ fontFamily: "var(--font-heading)", fontSize: 18, color: "#fff", textAlign: "center", lineHeight: 1.15, letterSpacing: "0.05em", textTransform: "uppercase" }}>{homeTeam}</span>
            </div>
            {/* VS */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <span style={{ fontFamily: "var(--font-heading)", fontSize: 42, color: "#BFFE00", letterSpacing: "0.1em", lineHeight: 1 }}>VS</span>
              <span style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", letterSpacing: "0.2em", textTransform: "uppercase" }}>Kickoff</span>
            </div>
            {/* Away team */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, flex: 1 }}>
              <TeamLogo src={awayLogo} name={awayTeam} size={logoSize} />
              <span style={{ fontFamily: "var(--font-heading)", fontSize: 18, color: "#fff", textAlign: "center", lineHeight: 1.15, letterSpacing: "0.05em", textTransform: "uppercase" }}>{awayTeam}</span>
            </div>
          </div>
        ) : (
          // Vertical/Square: stacked layout
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: isTall ? 20 : 16, width: "100%" }}>
            {/* Home team */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <TeamLogo src={homeLogo} name={homeTeam} size={logoSize} />
              <span style={{ fontFamily: "var(--font-heading)", fontSize: isTall ? 22 : 20, color: "#fff", textAlign: "center", lineHeight: 1.15, letterSpacing: "0.06em", textTransform: "uppercase", maxWidth: "80%", wordBreak: "break-word" }}>{homeTeam}</span>
            </div>
            {/* VS divider */}
            <div style={{ display: "flex", alignItems: "center", gap: 12, width: "70%" }}>
              <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.12)" }} />
              <span style={{ fontFamily: "var(--font-heading)", fontSize: isTall ? 48 : 40, color: "#BFFE00", letterSpacing: "0.1em", lineHeight: 1 }}>VS</span>
              <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.12)" }} />
            </div>
            {/* Away team */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <span style={{ fontFamily: "var(--font-heading)", fontSize: isTall ? 22 : 20, color: "#fff", textAlign: "center", lineHeight: 1.15, letterSpacing: "0.06em", textTransform: "uppercase", maxWidth: "80%", wordBreak: "break-word" }}>{awayTeam}</span>
              <TeamLogo src={awayLogo} name={awayTeam} size={logoSize} />
            </div>
          </div>
        )}
      </div>

      {/* Bottom divider */}
      <div style={{ height: 1, background: "linear-gradient(90deg, transparent, rgba(191,254,0,0.3), transparent)", margin: "0 24px", flexShrink: 0 }} />

      {/* ── MATCH INFO SECTION ── */}
      <div style={{ padding: isWide ? "10px 28px" : "14px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flexShrink: 0 }}>
        {(kickoffDate || kickoffTime) && (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: isWide ? 11 : 13, color: "#BFFE00", fontWeight: 700, letterSpacing: "0.05em" }}>
              {kickoffDate}{kickoffTime && ` · ${kickoffTime}`}
            </span>
          </div>
        )}
        {venue && (
          <span style={{ fontSize: isWide ? 9 : 11, color: "rgba(255,255,255,0.45)", letterSpacing: "0.12em", textTransform: "uppercase" }}>{venue}</span>
        )}
        {referee && (
          <span style={{ fontSize: isWide ? 8 : 10, color: "rgba(255,255,255,0.3)", letterSpacing: "0.1em" }}>Referee: {referee}</span>
        )}
      </div>

      {/* ── FOOTER ── */}
      <div style={{ padding: isWide ? "8px 28px" : "10px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ width: 18, height: 18, borderRadius: 4, background: "#BFFE00", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontFamily: "var(--font-heading)", fontSize: 9, color: "#000", fontWeight: 900 }}>SK</span>
          </div>
          <span style={{ fontSize: isWide ? 8 : 9, color: "rgba(255,255,255,0.35)", letterSpacing: "0.15em", textTransform: "uppercase" }}>SKÔR Africa</span>
        </div>
        {opts.hashtag && (
          <span style={{ fontSize: isWide ? 8 : 9, color: "rgba(191,254,0,0.6)", letterSpacing: "0.1em" }}>{opts.hashtag}</span>
        )}
        {opts.showSponsor && opts.sponsorLogoUrl && (
          <img src={opts.sponsorLogoUrl} alt="Sponsor" style={{ height: isWide ? 16 : 20, objectFit: "contain", opacity: 0.7 }} loading="lazy" />
        )}
      </div>
    </div>
  );
}

// ── Main Generator Component ───────────────────────────────────────────────────
export default function KickoffGraphicGenerator({ match, competition, season, onClose }) {
  const [ratio, setRatio] = useState("1:1");
  const [template, setTemplate] = useState("classic");
  const [opts, setOpts] = useState({
    background: "dark_gradient",
    showVenue: true,
    showReferee: false,
    showSponsor: false,
    sponsorLogoUrl: "",
    hashtag: competition?.name ? `#${competition.name.replace(/\s+/g, "")}` : "",
  });
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const canvasRef = useRef(null);

  const r = ASPECT_RATIOS.find(a => a.id === ratio) || ASPECT_RATIOS[0];

  const exportPNG = useCallback(async () => {
    const el = document.getElementById("kickoff-canvas");
    if (!el) return;
    setExporting(true);
    const canvas = await html2canvas(el, {
      scale: 3,
      useCORS: true,
      allowTaint: true,
      backgroundColor: null,
      width: el.offsetWidth,
      height: el.offsetHeight,
    });
    const fname = `kickoff-${(match.home_team_name || "home").replace(/\s+/g, "-")}-vs-${(match.away_team_name || "away").replace(/\s+/g, "-")}-${ratio.replace(":", "x")}.png`;
    await saveImageToDevice(canvas, fname);
    setExporting(false);
    setExported(true);
    setTimeout(() => setExported(false), 2500);
  }, [match, ratio]);

  const copyShareLink = () => {
    const url = `${window.location.origin}/matches/${match.id}`;
    navigator.clipboard.writeText(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-5xl max-h-[97vh] flex flex-col rounded-2xl border border-border bg-card overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-primary" />
            <h2 className="font-heading text-xl tracking-wide">KICKOFF GRAPHIC</h2>
            <span className="text-xs bg-primary/15 text-primary border border-primary/25 rounded-full px-2 py-0.5 font-semibold">Generator</span>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* ── CONTROLS PANEL ── */}
          <div className="w-64 shrink-0 border-r border-border overflow-y-auto p-4 space-y-5 bg-card/80">

            {/* Aspect ratio */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Format</p>
              <div className="space-y-1.5">
                {ASPECT_RATIOS.map(r => (
                  <button key={r.id} onClick={() => setRatio(r.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                      ratio === r.id ? "bg-primary/15 text-primary border border-primary/30" : "bg-secondary text-muted-foreground hover:text-foreground border border-transparent"
                    }`}>
                    <span>{r.label}</span>
                    {ratio === r.id && <Check className="w-3 h-3" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Background */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Background</p>
              <div className="space-y-1.5">
                {BACKGROUNDS.map(bg => (
                  <button key={bg.id} onClick={() => setOpts(o => ({ ...o, background: bg.id }))}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                      opts.background === bg.id ? "bg-primary/15 text-primary border border-primary/30" : "bg-secondary text-muted-foreground hover:text-foreground border border-transparent"
                    }`}>
                    <div style={{ width: 20, height: 14, borderRadius: 3, background: bg.style, flexShrink: 0 }} />
                    {bg.label}
                    {opts.background === bg.id && <Check className="w-3 h-3 ml-auto" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Toggles */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Options</p>
              <div className="space-y-2">
                {[
                  { key: "showVenue", label: "Show Venue" },
                  { key: "showReferee", label: "Show Referee" },
                  { key: "showSponsor", label: "Show Sponsor Logo" },
                ].map(({ key, label }) => (
                  <label key={key} className="flex items-center justify-between cursor-pointer px-3 py-2 rounded-lg bg-secondary">
                    <span className="text-xs font-medium text-muted-foreground">{label}</span>
                    <div onClick={() => setOpts(o => ({ ...o, [key]: !o[key] }))}
                      className={`w-8 h-4 rounded-full transition-all relative ${opts[key] ? "bg-primary" : "bg-muted"}`}>
                      <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${opts[key] ? "left-4" : "left-0.5"}`} />
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Hashtag */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Hashtag</p>
              <input
                value={opts.hashtag}
                onChange={e => setOpts(o => ({ ...o, hashtag: e.target.value }))}
                placeholder="#CompetitionName"
                className="w-full px-3 py-2 rounded-lg bg-secondary border border-border text-xs text-foreground placeholder:text-muted-foreground/50 outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            {/* Sponsor URL */}
            {opts.showSponsor && (
              <ImageUploadOrUrl label="Sponsor logo" value={opts.sponsorLogoUrl} onChange={v=>setOpts(o=>({...o,sponsorLogoUrl:v}))} preview={false} />
            )}
          </div>

          {/* ── PREVIEW AREA ── */}
          <div className="flex-1 flex flex-col items-center justify-center p-6 bg-[#0a0a0a] overflow-auto">
            {/* Canvas preview */}
            <div
              ref={canvasRef}
              style={{ width: "100%", maxWidth: r.maxW }}
              className={r.tw}
            >
              <KickoffCanvas
                match={match}
                competition={competition}
                season={season}
                opts={opts}
                ratio={ratio}
                template={template}
              />
            </div>

            {/* Match label under preview */}
            <p className="text-xs text-muted-foreground/50 mt-3 text-center">
              {match.home_team_name} vs {match.away_team_name}
              {match.match_date && ` · ${fmtDate(match.match_date)}`}
            </p>
          </div>
        </div>

        {/* Action footer */}
        <div className="px-5 py-4 border-t border-border shrink-0 flex items-center justify-between gap-3 flex-wrap bg-card/90">
          <p className="text-xs text-muted-foreground">
            Export at <span className="text-foreground font-semibold">{ASPECT_RATIOS.find(r2 => r2.id === ratio)?.w}×{ASPECT_RATIOS.find(r2 => r2.id === ratio)?.h}px</span> · 3× quality PNG
          </p>
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" size="sm" className="gap-1.5 border-border" onClick={copyShareLink}>
              <Share2 className="w-3.5 h-3.5" /> Share Link
            </Button>
            <Button
              size="sm"
              onClick={exportPNG}
              disabled={exporting}
              className="bg-primary text-primary-foreground gap-1.5 min-w-[140px]"
            >
              {exporting ? (
                <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Generating...</>
              ) : exported ? (
                <><Check className="w-3.5 h-3.5" /> Downloaded!</>
              ) : (
                <><Download className="w-3.5 h-3.5" /> Download PNG</>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}