import React, { useState, useRef } from "react";
import { saveImageToDevice } from "@/lib/saveImage";
import { Download, Image, Share2, Table2, List, CalendarDays, Copy, CheckCheck, Layers, Zap } from "lucide-react";
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);
import KickoffGraphicGenerator from "@/components/graphics/KickoffGraphicGenerator";

const S = {
  bg: "#0D1117", surf: "#161B22", surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)", bdr2: "rgba(255,255,255,0.14)",
  ac: "#BFFE00", acd: "rgba(191,254,0,0.08)", acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)", w4: "rgba(255,255,255,0.4)", w3: "rgba(255,255,255,0.25)",
};

const n = (v) => Number(v || 0);

const fmtTime = (t) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  const hr = h % 12 || 12;
  return `${hr}:${String(m).padStart(2, "0")} ${ampm}`;
};

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" }) : "";

const fmtDateShort = (d) =>
  d ? new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short" }) : "";

// ── Helpers ───────────────────────────────────────────────────────────────────

async function capturePng(ref, scale = 2) {
  if (!ref.current) return null;
  return await html2canvas(ref.current, {
    backgroundColor: "#0D1117",
    scale,
    useCORS: true,
    allowTaint: false,
    logging: false,
  });
}

async function downloadPng(ref, filename = "graphic.png") {
  const canvas = await capturePng(ref);
  if (!canvas) return;
  await saveImageToDevice(canvas, filename);
}

async function copyShareLink(ref, setCopied) {
  // Copy current page URL as the share link
  const url = window.location.href;
  await navigator.clipboard.writeText(url);
  setCopied(true);
  setTimeout(() => setCopied(false), 2000);
}

// ── Reusable graphic header ────────────────────────────────────────────────────
function GraphicHeader({ competition, label, accentColor }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18, paddingBottom: 14, borderBottom: `1px solid ${accentColor}20` }}>
      {competition?.logo_url ? (
        <img src={competition.logo_url} alt="" crossOrigin="anonymous"
          style={{ width: 40, height: 40, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />
      ) : (
        <div style={{ width: 40, height: 40, borderRadius: 10, background: `${accentColor}20`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <span style={{ fontSize: 18 }}>🏆</span>
        </div>
      )}
      <div style={{ flex: 1 }}>
        <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, letterSpacing: 2, color: "#fff", lineHeight: 1 }}>{competition?.name}</p>
        <p style={{ fontSize: 10, color: accentColor, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 3 }}>{label}</p>
      </div>
      <p style={{ fontSize: 8, fontWeight: 800, color: S.w3, letterSpacing: "0.1em", textTransform: "uppercase", textAlign: "right" }}>SKÔR AFRICA<br />skor.africa</p>
    </div>
  );
}

function TeamCrest({ logoUrl, name, size = 44 }) {
  return (
    <div style={{ width: size, height: size, borderRadius: size * 0.25, background: S.surf2, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0, border: "1px solid rgba(255,255,255,0.08)" }}>
      {logoUrl
        ? <img src={logoUrl} alt={name} crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: size * 0.35, color: S.w4 }}>{(name || "?")[0]}</span>
      }
    </div>
  );
}

// ── Download + Share action buttons ───────────────────────────────────────────
function ActionButtons({ onDownload, filename, accentColor }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
      <button onClick={onDownload}
        style={{ display: "flex", alignItems: "center", gap: 6, background: accentColor, color: "#0D1117", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
        <Download size={13} /> Download PNG
      </button>
      <button
        onClick={async () => {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
        style={{ display: "flex", alignItems: "center", gap: 6, background: copied ? "rgba(34,197,94,0.15)" : S.surf2, color: copied ? "#4ade80" : S.w6, border: `1px solid ${copied ? "rgba(34,197,94,0.3)" : S.bdr2}`, borderRadius: 8, padding: "9px 18px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
        {copied ? <CheckCheck size={13} /> : <Copy size={13} />}
        {copied ? "Copied!" : "Copy Share Link"}
      </button>
    </div>
  );
}

// ── GRAPHIC 1: Fixture Match Card ──────────────────────────────────────────────
function FixtureGraphic({ match, competition, accentColor, teams = [] }) {
  const ref = useRef();
  const homeTeam = teams.find(t => t.id === match?.home_team_id);
  const awayTeam = teams.find(t => t.id === match?.away_team_id);

  return (
    <div>
      <div ref={ref} style={{ background: `linear-gradient(135deg, #0D1117 0%, #161B22 100%)`, borderRadius: 16, padding: "28px 28px 24px", width: 460, fontFamily: "DM Sans, sans-serif", border: `1px solid ${accentColor}25`, position: "relative", overflow: "hidden" }}>
        {/* Accent bar */}
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, ${accentColor}, ${accentColor}40)` }} />

        <GraphicHeader competition={competition} label={match?.round_name || "Fixture"} accentColor={accentColor} />

        {/* Teams */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 20 }}>
          {/* Home */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <TeamCrest logoUrl={homeTeam?.logo_url} name={match?.home_team_name} size={56} />
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: "#fff", letterSpacing: 1, textAlign: "center", lineHeight: 1.2 }}>{match?.home_team_name}</p>
          </div>

          {/* VS badge */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
            <div style={{ background: accentColor, borderRadius: 12, padding: "10px 16px", marginBottom: 6 }}>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 24, color: "#0D1117", letterSpacing: 3, lineHeight: 1 }}>VS</p>
            </div>
          </div>

          {/* Away */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <TeamCrest logoUrl={awayTeam?.logo_url} name={match?.away_team_name} size={56} />
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: "#fff", letterSpacing: 1, textAlign: "center", lineHeight: 1.2 }}>{match?.away_team_name}</p>
          </div>
        </div>

        {/* Info pills */}
        <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          {match?.match_date && (
            <span style={{ fontSize: 11, color: "#fff", background: "rgba(255,255,255,0.08)", borderRadius: 8, padding: "5px 12px", fontWeight: 600 }}>
              📅 {fmtDate(match.match_date)}
            </span>
          )}
          {match?.match_time && (
            <span style={{ fontSize: 11, color: accentColor, background: `${accentColor}15`, border: `1px solid ${accentColor}30`, borderRadius: 8, padding: "5px 12px", fontWeight: 700 }}>
              🕐 {fmtTime(match.match_time)}
            </span>
          )}
          {match?.venue && (
            <span style={{ fontSize: 11, color: S.w6, background: "rgba(255,255,255,0.05)", borderRadius: 8, padding: "5px 12px" }}>
              📍 {match.venue}
            </span>
          )}
        </div>
      </div>
      <ActionButtons
        onDownload={() => downloadPng(ref, `fixture-${match?.home_team_name}-vs-${match?.away_team_name}.png`)}
        accentColor={accentColor}
      />
    </div>
  );
}

// ── GRAPHIC 2: Result Sharecard ────────────────────────────────────────────────
function ResultGraphic({ match, competition, accentColor, teams = [] }) {
  const ref = useRef();
  const homeWin = n(match?.home_score) > n(match?.away_score);
  const awayWin = n(match?.away_score) > n(match?.home_score);
  const homeTeam = teams.find(t => t.id === match?.home_team_id);
  const awayTeam = teams.find(t => t.id === match?.away_team_id);

  return (
    <div>
      <div ref={ref} style={{ background: `linear-gradient(135deg, #0D1117 0%, #161B22 100%)`, borderRadius: 16, padding: "28px 28px 24px", width: 460, fontFamily: "DM Sans, sans-serif", border: `1px solid rgba(239,68,68,0.3)`, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: "linear-gradient(90deg, #ef4444, #f97316)" }} />
        <GraphicHeader competition={competition} label={`FULL TIME · ${match?.round_name || "Result"}`} accentColor="#ef4444" />

        {/* Score display */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          {/* Home */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <TeamCrest logoUrl={homeTeam?.logo_url} name={match?.home_team_name} size={52} />
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: homeWin ? "#fff" : S.w4, letterSpacing: 1, textAlign: "center", lineHeight: 1.2 }}>{match?.home_team_name}</p>
          </div>

          {/* Score */}
          <div style={{ flexShrink: 0, textAlign: "center" }}>
            <div style={{ background: S.surf2, borderRadius: 14, padding: "12px 20px", border: `1px solid ${S.bdr2}` }}>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 44, color: accentColor, letterSpacing: 6, lineHeight: 1 }}>
                {n(match?.home_score)} – {n(match?.away_score)}
              </p>
              {match?.match_date && <p style={{ fontSize: 10, color: S.w4, marginTop: 4 }}>{fmtDate(match.match_date)}</p>}
            </div>
            {match?.went_to_pens && <p style={{ fontSize: 10, color: S.w4, marginTop: 6, fontWeight: 700 }}>({n(match.home_score_pens)} – {n(match.away_score_pens)} pens)</p>}
          </div>

          {/* Away */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <TeamCrest logoUrl={awayTeam?.logo_url} name={match?.away_team_name} size={52} />
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: awayWin ? "#fff" : S.w4, letterSpacing: 1, textAlign: "center", lineHeight: 1.2 }}>{match?.away_team_name}</p>
          </div>
        </div>

        {match?.venue && <p style={{ fontSize: 10, color: S.w4, textAlign: "center" }}>📍 {match.venue}</p>}
        {match?.man_of_match_name && (
          <div style={{ marginTop: 12, textAlign: "center", background: `${accentColor}10`, border: `1px solid ${accentColor}20`, borderRadius: 8, padding: "6px 16px", display: "inline-block", margin: "12px auto 0" }}>
            <p style={{ fontSize: 10, color: accentColor, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em" }}>⭐ Man of the Match</p>
            <p style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{match.man_of_match_name}</p>
          </div>
        )}
      </div>
      <ActionButtons
        onDownload={() => downloadPng(ref, `result-${match?.home_team_name}-vs-${match?.away_team_name}.png`)}
        accentColor={accentColor}
      />
    </div>
  );
}

// ── GRAPHIC 3: Standings Table ─────────────────────────────────────────────────
function StandingsGraphic({ standings, competition, accentColor }) {
  const ref = useRef();
  const top10 = [...standings]
    .sort((a, b) => n(b.points) - n(a.points) || (n(b.goals_for) - n(b.goals_against)) - (n(a.goals_for) - n(a.goals_against)))
    .slice(0, 10);

  return (
    <div>
      <div ref={ref} style={{ background: `linear-gradient(135deg, #0D1117 0%, #161B22 100%)`, borderRadius: 16, padding: "24px 24px 20px", width: 480, fontFamily: "DM Sans, sans-serif", border: `1px solid ${accentColor}25` }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, ${accentColor}, ${accentColor}40)` }} />
        <GraphicHeader competition={competition} label="STANDINGS" accentColor={accentColor} />

        {/* Table header */}
        <div style={{ display: "grid", gridTemplateColumns: "22px 1fr 28px 28px 28px 28px 36px", gap: "0 6px", borderBottom: `1px solid ${S.bdr}`, paddingBottom: 6, marginBottom: 2 }}>
          {["#", "CLUB", "P", "W", "L", "GD", "PTS"].map(h => (
            <p key={h} style={{ fontSize: 9, fontWeight: 800, color: S.w3, textTransform: "uppercase", letterSpacing: "0.06em", textAlign: h === "CLUB" ? "left" : "center" }}>{h}</p>
          ))}
        </div>

        {top10.map((s, i) => (
          <div key={s.id || i} style={{ display: "grid", gridTemplateColumns: "22px 1fr 28px 28px 28px 28px 36px", gap: "0 6px", padding: "7px 0", borderBottom: `1px solid ${S.bdr}`, alignItems: "center", background: i < 3 ? `${accentColor}04` : "transparent" }}>
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 14, color: i < 3 ? accentColor : S.w4, textAlign: "center" }}>{i + 1}</p>
            <p style={{ fontSize: 12, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.team_name}</p>
            {[s.played, s.won, s.lost, (n(s.goals_for) - n(s.goals_against))].map((v, j) => (
              <p key={j} style={{ fontSize: 11, color: S.w6, textAlign: "center" }}>{v ?? 0}</p>
            ))}
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: accentColor, textAlign: "center" }}>{s.points ?? 0}</p>
          </div>
        ))}

        <p style={{ fontSize: 8, fontWeight: 800, color: S.w3, textAlign: "center", letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 14 }}>SKÔR AFRICA · skor.africa</p>
      </div>
      <ActionButtons
        onDownload={() => downloadPng(ref, `standings-${competition?.name}.png`)}
        accentColor={accentColor}
      />
    </div>
  );
}

// ── GRAPHIC 4: Fixture List / Matchday ────────────────────────────────────────
function FixtureListGraphic({ matches, competition, accentColor, roundName }) {
  const ref = useRef();
  const roundMatches = roundName
    ? matches.filter(m => (m.round_name || `Matchday ${m.round_number}`) === roundName)
    : matches.slice(0, 8);

  const sorted = [...roundMatches].sort((a, b) => {
    const da = a.match_date || ""; const db = b.match_date || "";
    if (da !== db) { if (!da) return 1; if (!db) return -1; return da < db ? -1 : 1; }
    const ta = a.match_time || ""; const tb = b.match_time || "";
    if (!ta && !tb) return 0; if (!ta) return 1; if (!tb) return -1;
    return ta < tb ? -1 : 1;
  });

  return (
    <div>
      <div ref={ref} style={{ background: `linear-gradient(135deg, #0D1117 0%, #161B22 100%)`, borderRadius: 16, padding: "24px 24px 20px", width: 480, fontFamily: "DM Sans, sans-serif", border: `1px solid ${accentColor}25`, position: "relative" }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, ${accentColor}, ${accentColor}40)` }} />
        <GraphicHeader competition={competition} label={roundName || "FIXTURES"} accentColor={accentColor} />

        {sorted.length === 0 ? (
          <p style={{ fontSize: 13, color: S.w4, textAlign: "center", padding: "20px 0" }}>No matches</p>
        ) : sorted.map((m, i) => (
          <div key={m.id || i} style={{ display: "flex", alignItems: "center", padding: "9px 0", borderBottom: `1px solid ${S.bdr}`, gap: 10 }}>
            {/* Time col */}
            <div style={{ minWidth: 48, textAlign: "center" }}>
              {m.match_time && <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 14, color: accentColor, lineHeight: 1 }}>{fmtTime(m.match_time)}</p>}
              {m.match_date && <p style={{ fontSize: 9, color: S.w3, marginTop: 2 }}>{fmtDateShort(m.match_date)}</p>}
              {!m.match_time && !m.match_date && <p style={{ fontSize: 9, color: S.w3 }}>TBD</p>}
            </div>
            {/* Match */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 12, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {m.home_team_name} <span style={{ color: S.w3 }}>vs</span> {m.away_team_name}
              </p>
              {m.venue && <p style={{ fontSize: 10, color: S.w4, marginTop: 2 }}>📍 {m.venue}</p>}
            </div>
          </div>
        ))}

        <p style={{ fontSize: 8, fontWeight: 800, color: S.w3, textAlign: "center", letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 14 }}>SKÔR AFRICA · skor.africa</p>
      </div>
      <ActionButtons
        onDownload={() => downloadPng(ref, `fixtures-${roundName || "all"}.png`)}
        accentColor={accentColor}
      />
    </div>
  );
}

// ── GRAPHIC 5: Group Table ─────────────────────────────────────────────────────
function GroupTableGraphic({ standings, groupName, competition, accentColor }) {
  const ref = useRef();
  const sorted = [...standings].sort((a, b) => (n(a.rank_position)&&n(b.rank_position) ? n(a.rank_position)-n(b.rank_position) : n(b.points)-n(a.points) || (n(b.goals_for)-n(b.goals_against))-(n(a.goals_for)-n(a.goals_against))));

  return (
    <div>
      <div ref={ref} style={{ background: `linear-gradient(135deg, #0D1117 0%, #161B22 100%)`, borderRadius: 16, padding: "24px 24px 20px", width: 440, fontFamily: "DM Sans, sans-serif", border: `1px solid ${accentColor}25`, position: "relative" }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg, ${accentColor}, ${accentColor}40)` }} />
        <GraphicHeader competition={competition} label={groupName ? `GROUP ${groupName.toUpperCase()}` : "GROUP TABLE"} accentColor={accentColor} />

        <div style={{ display: "grid", gridTemplateColumns: "22px 1fr 26px 26px 26px 26px 34px", gap: "0 6px", borderBottom: `1px solid ${S.bdr}`, paddingBottom: 6, marginBottom: 2 }}>
          {["#", "TEAM", "P", "W", "D", "L", "PTS"].map(h => (
            <p key={h} style={{ fontSize: 9, fontWeight: 800, color: S.w3, textTransform: "uppercase", letterSpacing: "0.06em", textAlign: h === "TEAM" ? "left" : "center" }}>{h}</p>
          ))}
        </div>

        {sorted.map((s, i) => (
          <div key={s.id || i} style={{ display: "grid", gridTemplateColumns: "22px 1fr 26px 26px 26px 26px 34px", gap: "0 6px", padding: "8px 0", borderBottom: `1px solid ${S.bdr}`, alignItems: "center" }}>
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 14, color: i < 2 ? accentColor : S.w4, textAlign: "center" }}>{i + 1}</p>
            <p style={{ fontSize: 12, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.team_name}</p>
            {[s.played, s.won, s.drawn, s.lost].map((v, j) => (
              <p key={j} style={{ fontSize: 11, color: S.w6, textAlign: "center" }}>{v ?? 0}</p>
            ))}
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: accentColor, textAlign: "center" }}>{s.points ?? 0}</p>
          </div>
        ))}

        <p style={{ fontSize: 8, fontWeight: 800, color: S.w3, textAlign: "center", letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 14 }}>SKÔR AFRICA · skor.africa</p>
      </div>
      <ActionButtons
        onDownload={() => downloadPng(ref, `group-${groupName || "table"}.png`)}
        accentColor={accentColor}
      />
    </div>
  );
}

// ── GRAPHIC 6: Matchday Poster ─────────────────────────────────────────────────
function MatchdayGraphic({ matches, competition, accentColor, roundName }) {
  const ref = useRef();
  const roundMatches = roundName
    ? matches.filter(m => (m.round_name || `Matchday ${m.round_number}`) === roundName).slice(0, 6)
    : matches.slice(0, 6);

  const dateRange = roundMatches.length > 0
    ? `${fmtDateShort(roundMatches[0]?.match_date)}${roundMatches.length > 1 && roundMatches[roundMatches.length - 1]?.match_date !== roundMatches[0]?.match_date ? ` — ${fmtDateShort(roundMatches[roundMatches.length - 1]?.match_date)}` : ""}`
    : "";

  return (
    <div>
      <div ref={ref} style={{ background: `linear-gradient(160deg, #0D1117 0%, #0a1020 50%, #0D1117 100%)`, borderRadius: 16, padding: "28px 24px 24px", width: 480, fontFamily: "DM Sans, sans-serif", border: `1px solid ${accentColor}30`, position: "relative", overflow: "hidden" }}>
        {/* Glow effect */}
        <div style={{ position: "absolute", top: -60, right: -60, width: 200, height: 200, borderRadius: "50%", background: `${accentColor}08`, pointerEvents: "none" }} />
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg, ${accentColor}, ${accentColor}40)` }} />

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {competition?.logo_url && (
              <img src={competition.logo_url} alt="" crossOrigin="anonymous"
                style={{ width: 36, height: 36, borderRadius: 8, objectFit: "cover" }} />
            )}
            <div>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 14, letterSpacing: 2, color: "#fff", lineHeight: 1 }}>{competition?.name}</p>
              <p style={{ fontSize: 10, color: accentColor, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase" }}>{roundName || "MATCHDAY"}</p>
            </div>
          </div>
          {dateRange && <p style={{ fontSize: 11, color: S.w4, textAlign: "right" }}>{dateRange}</p>}
        </div>

        {/* Match cards */}
        {roundMatches.map((m, i) => (
          <div key={m.id || i} style={{ background: i % 2 === 0 ? "rgba(255,255,255,0.03)" : "transparent", borderRadius: 10, padding: "10px 12px", marginBottom: 6, border: `1px solid ${S.bdr}` }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: "#fff", flex: 1, letterSpacing: 0.5, lineHeight: 1.2 }}>{m.home_team_name}</p>
              <div style={{ background: `${accentColor}15`, border: `1px solid ${accentColor}30`, borderRadius: 8, padding: "4px 12px", flexShrink: 0 }}>
                <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 14, color: accentColor, letterSpacing: 2 }}>
                  {m.status === "Completed" ? `${n(m.home_score)} – ${n(m.away_score)}` : (m.match_time ? fmtTime(m.match_time) : "VS")}
                </p>
              </div>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: "#fff", flex: 1, textAlign: "right", letterSpacing: 0.5, lineHeight: 1.2 }}>{m.away_team_name}</p>
            </div>
            {(m.match_date || m.venue) && (
              <div style={{ display: "flex", gap: 12, marginTop: 4, justifyContent: "center" }}>
                {m.match_date && <span style={{ fontSize: 9, color: S.w4 }}>{fmtDateShort(m.match_date)}</span>}
                {m.venue && <span style={{ fontSize: 9, color: S.w4 }}>📍 {m.venue}</span>}
              </div>
            )}
          </div>
        ))}

        <p style={{ fontSize: 8, fontWeight: 800, color: S.w3, textAlign: "center", letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 14 }}>SKÔR AFRICA · skor.africa</p>
      </div>
      <ActionButtons
        onDownload={() => downloadPng(ref, `matchday-${roundName || "poster"}.png`)}
        accentColor={accentColor}
      />
    </div>
  );
}

// ── Tool config ────────────────────────────────────────────────────────────────
const TOOLS = [
  { id: "kickoff_graphic", label: "Kickoff Graphic", icon: Zap, desc: "Cinematic match poster" },
  { id: "fixture_match", label: "Fixture Card", icon: Image, desc: "Single match graphic" },
  { id: "result_card", label: "Result Sharecard", icon: Share2, desc: "Full-time result card" },
  { id: "matchday", label: "Matchday Poster", icon: CalendarDays, desc: "Round fixture poster" },
  { id: "fixture_list", label: "Fixture List", icon: List, desc: "Full round fixture list" },
  { id: "standings", label: "Standings Table", icon: Table2, desc: "League table snapshot" },
  { id: "group_table", label: "Group Table", icon: Layers, desc: "Single group standings" },
];

// ── Main Export ────────────────────────────────────────────────────────────────
export default function CompetitionSiteGraphics({
  competition,
  matches = [],
  standings = [],
  teams = [],
  groups = [],           // TournamentGroup records
  groupTeams = [],       // GroupTeam records
  accentColor = "#BFFE00",
}) {
  const [activeTool, setActiveTool] = useState(null);
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [selectedRound, setSelectedRound] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [kickoffOpen, setKickoffOpen] = useState(false);

  const scheduledMatches = matches.filter(m => m.status !== "Completed");
  const completedMatches = matches.filter(m => m.status === "Completed");
  const rounds = [...new Set(matches.map(m => m.round_name || (m.round_number ? `Matchday ${m.round_number}` : "")).filter(Boolean))];

  const selectedMatch = matches.find(m => m.id === selectedMatchId);

  // Group table data
  const selectedGroup = groups.find(g => g.id === selectedGroupId);
  const groupStandings = selectedGroupId
    ? (() => {
        const teamIds = new Set(groupTeams.filter(gt => gt.group_id === selectedGroupId).map(gt => gt.team_id));
        return standings.filter(s => teamIds.has(s.team_id));
      })()
    : [];

  return (
    <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 18, overflow: "hidden" }}>
      {/* Panel header */}
      <div style={{ padding: "14px 20px", borderBottom: `1px solid ${S.bdr}`, background: `${accentColor}06`, display: "flex", alignItems: "center", gap: 10 }}>
        <Image size={16} color={accentColor} />
        <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 17, letterSpacing: 1.5, color: "#fff" }}>MEDIA TOOLS & GRAPHICS</p>
        <span style={{ fontSize: 10, background: `${accentColor}20`, color: accentColor, border: `1px solid ${accentColor}40`, borderRadius: 999, padding: "2px 10px", fontWeight: 800, letterSpacing: "0.08em", marginLeft: "auto" }}>
          Generate · Download · Share
        </span>
      </div>

      <div style={{ padding: 20 }}>
        {/* Tool grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(148px, 1fr))", gap: 10, marginBottom: 24 }}>
          {TOOLS.map(tool => {
            const active = activeTool === tool.id;
            return (
              <button key={tool.id} onClick={() => { setActiveTool(active ? null : tool.id); setSelectedMatchId(""); setSelectedRound(""); setSelectedGroupId(""); }}
                style={{ background: active ? accentColor : S.surf2, border: `1px solid ${active ? accentColor : S.bdr}`, borderRadius: 12, padding: "14px 14px", textAlign: "left", cursor: "pointer", transition: "all 0.15s" }}>
                <tool.icon size={18} color={active ? "#0D1117" : accentColor} style={{ marginBottom: 8, display: "block" }} />
                <p style={{ fontSize: 12, fontWeight: 700, color: active ? "#0D1117" : "#fff", marginBottom: 2 }}>{tool.label}</p>
                <p style={{ fontSize: 10, color: active ? "rgba(0,0,0,0.55)" : S.w4, lineHeight: 1.3 }}>{tool.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Kickoff graphic match selector */}
        {activeTool === "kickoff_graphic" && (
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: S.w4, textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 }}>
              Select Upcoming Match
            </label>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <select value={selectedMatchId} onChange={e => setSelectedMatchId(e.target.value)}
                style={{ flex: 1, minWidth: 200, maxWidth: 460, background: S.surf2, border: `1px solid ${S.bdr2}`, borderRadius: 10, padding: "10px 14px", color: "#fff", fontSize: 13 }}>
                <option value="">— Choose match —</option>
                {scheduledMatches.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.home_team_name} vs {m.away_team_name}{m.round_name ? ` · ${m.round_name}` : ""}{m.match_date ? ` · ${fmtDateShort(m.match_date)}` : ""}
                  </option>
                ))}
              </select>
              {selectedMatch && (
                <button
                  onClick={() => setKickoffOpen(true)}
                  style={{ display: "flex", alignItems: "center", gap: 6, background: S.ac, color: "#0D1117", border: "none", borderRadius: 10, padding: "10px 18px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                  <Zap size={13} /> Generate Graphic
                </button>
              )}
            </div>
            {!selectedMatch && <p style={{ fontSize: 12, color: S.w4, marginTop: 8 }}>Select a match above, then click Generate.</p>}
          </div>
        )}

        {/* Match selector */}
        {(activeTool === "fixture_match" || activeTool === "result_card") && (
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: S.w4, textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 }}>
              {activeTool === "fixture_match" ? "Select Fixture" : "Select Completed Match"}
            </label>
            <select value={selectedMatchId} onChange={e => setSelectedMatchId(e.target.value)}
              style={{ width: "100%", maxWidth: 460, background: S.surf2, border: `1px solid ${S.bdr2}`, borderRadius: 10, padding: "10px 14px", color: "#fff", fontSize: 13 }}>
              <option value="">— Choose match —</option>
              {(activeTool === "fixture_match" ? scheduledMatches : completedMatches).map(m => (
                <option key={m.id} value={m.id}>
                  {m.home_team_name} vs {m.away_team_name}{m.round_name ? ` · ${m.round_name}` : ""}{m.match_date ? ` · ${fmtDateShort(m.match_date)}` : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Round selector */}
        {(activeTool === "fixture_list" || activeTool === "matchday") && (
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: S.w4, textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 }}>Select Round / Matchday</label>
            <select value={selectedRound} onChange={e => setSelectedRound(e.target.value)}
              style={{ width: "100%", maxWidth: 460, background: S.surf2, border: `1px solid ${S.bdr2}`, borderRadius: 10, padding: "10px 14px", color: "#fff", fontSize: 13 }}>
              <option value="">— All Fixtures —</option>
              {rounds.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
        )}

        {/* Group selector */}
        {activeTool === "group_table" && (
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: S.w4, textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 }}>Select Group</label>
            {groups.length === 0 ? (
              <p style={{ fontSize: 13, color: S.w4 }}>No groups configured for this competition.</p>
            ) : (
              <select value={selectedGroupId} onChange={e => setSelectedGroupId(e.target.value)}
                style={{ width: "100%", maxWidth: 460, background: S.surf2, border: `1px solid ${S.bdr2}`, borderRadius: 10, padding: "10px 14px", color: "#fff", fontSize: 13 }}>
                <option value="">— Choose group —</option>
                {groups.map(g => <option key={g.id} value={g.id}>{g.group_name || g.name}</option>)}
              </select>
            )}
          </div>
        )}

        {/* Graphic output */}
        <div style={{ overflowX: "auto" }}>
          {activeTool === "fixture_match" && selectedMatch && (
            <FixtureGraphic match={selectedMatch} competition={competition} accentColor={accentColor} teams={teams} />
          )}
          {activeTool === "fixture_match" && !selectedMatch && activeTool && (
            <p style={{ fontSize: 13, color: S.w4 }}>Select a fixture above to generate the graphic.</p>
          )}

          {activeTool === "result_card" && selectedMatch && (
            <ResultGraphic match={selectedMatch} competition={competition} accentColor={accentColor} teams={teams} />
          )}
          {activeTool === "result_card" && !selectedMatch && (
            <p style={{ fontSize: 13, color: S.w4 }}>Select a completed match above to generate the result card.</p>
          )}

          {activeTool === "standings" && standings.length > 0 && (
            <StandingsGraphic standings={standings} competition={competition} accentColor={accentColor} />
          )}
          {activeTool === "standings" && standings.length === 0 && (
            <p style={{ fontSize: 13, color: S.w4 }}>No standings data available yet.</p>
          )}

          {activeTool === "fixture_list" && (
            <FixtureListGraphic matches={matches} competition={competition} accentColor={accentColor} roundName={selectedRound} />
          )}

          {activeTool === "matchday" && (
            <MatchdayGraphic matches={matches} competition={competition} accentColor={accentColor} roundName={selectedRound} />
          )}

          {activeTool === "group_table" && selectedGroupId && groupStandings.length > 0 && (
            <GroupTableGraphic standings={groupStandings} groupName={selectedGroup?.group_name || selectedGroup?.name} competition={competition} accentColor={accentColor} />
          )}
          {activeTool === "group_table" && selectedGroupId && groupStandings.length === 0 && (
            <p style={{ fontSize: 13, color: S.w4 }}>No standings for this group yet.</p>
          )}
          {activeTool === "group_table" && !selectedGroupId && groups.length > 0 && (
            <p style={{ fontSize: 13, color: S.w4 }}>Select a group above to generate the table graphic.</p>
          )}
        </div>
      </div>

      {/* Kickoff Graphic Generator modal */}
      {kickoffOpen && selectedMatch && (
        <KickoffGraphicGenerator
          match={selectedMatch}
          competition={competition}
          season={null}
          onClose={() => setKickoffOpen(false)}
        />
      )}
    </div>
  );
}