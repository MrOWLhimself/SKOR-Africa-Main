import React, { useState } from "react";
import { Link } from "react-router-dom";

export const RATINGS_EXPLAINER = "/news/how-skor-ratings-work";

/** High / Medium / Low from the stored confidence and data completeness. */
export function confidenceLevel(confidence, completeness) {
  const c = String(confidence || "").toLowerCase(), n = Number(completeness) || 0;
  if (c === "advanced" || n >= 75) return "High";
  if (c === "basic" || c === "limited") return n >= 25 ? "Medium" : "Low";
  return "Low";
}

/**
 * "Basic coverage" tag for ratings from matches where only goals, assists and cards were logged.
 * Tap or hover shows why and the rating confidence, with a link to How SKOR ratings work.
 */
export default function CoverageBadge({ coverage, estimated = false, confidence = null, completeness = null, compact = false, interactive = true, className = "" }) {
  const [open, setOpen] = useState(false);
  const basic = String(coverage || "").toUpperCase() === "BASIC";
  if (!basic && !estimated) return null;
  const lines = [
    basic && "Only goals, assists and cards were logged for this match, so ratings use less data.",
    estimated && "No lineup recorded, so minutes are estimated.",
    (confidence || completeness != null) && `Rating confidence: ${confidenceLevel(confidence, completeness)}.`,
  ].filter(Boolean);
  const label = basic ? (compact ? "BASIC" : "Basic coverage") : (compact ? "EST." : "Minutes estimated");
  const pill = { fontSize: compact ? 9 : 10, letterSpacing: ".06em", padding: compact ? "1px 5px" : "2px 7px", borderRadius: 999, border: "1px solid rgba(148,163,184,.55)", color: "inherit", opacity: 0.85, fontWeight: 800, background: "transparent", lineHeight: 1.4, whiteSpace: "nowrap" };
  // Inside a link (match rows) a button would nest controls: show a plain tag with the explanation as its title.
  if (!interactive) return <span className={className} style={pill} title={lines.join(" ")} aria-label={`${label}. ${lines.join(" ")}`}>{label}</span>;
  return (
    <span className={`relative inline-flex ${className}`} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((v) => !v); }} aria-expanded={open}
        aria-label={`${basic ? "Basic coverage" : "Minutes estimated"}. ${lines.join(" ")}`}
        style={{ fontSize: compact ? 9 : 10, letterSpacing: ".06em", padding: compact ? "1px 5px" : "2px 7px", borderRadius: 999, border: "1px solid rgba(148,163,184,.55)", color: "inherit", opacity: 0.85, fontWeight: 800, background: "transparent", lineHeight: 1.4, whiteSpace: "nowrap", cursor: "help" }}>
        {basic ? (compact ? "BASIC" : "Basic coverage") : (compact ? "EST." : "Minutes estimated")}
      </button>
      {open && (
        <span role="tooltip" style={{ position: "absolute", zIndex: 40, top: "calc(100% + 6px)", right: 0, width: 240, padding: "10px 12px", borderRadius: 12, background: "#0B0F10", color: "#E8ECEA", border: "1px solid rgba(255,255,255,.12)", fontSize: 12, lineHeight: 1.45, fontWeight: 500, boxShadow: "0 10px 30px rgba(0,0,0,.35)", textAlign: "left", whiteSpace: "normal" }}>
          {lines.map((l) => <span key={l} style={{ display: "block", marginBottom: 4 }}>{l}</span>)}
          <Link to={RATINGS_EXPLAINER} onClick={(e) => e.stopPropagation()} style={{ color: "#BFFE00", fontWeight: 700 }}>How SKOR ratings work →</Link>
        </span>
      )}
    </span>
  );
}
