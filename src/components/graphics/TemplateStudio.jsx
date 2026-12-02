import React, { useState, useRef, useEffect } from "react";
import { saveImageToDevice } from "@/lib/saveImage";

// ─── SHARED HELPERS ──────────────────────────────────────────────────────────

const initial = (str) => str?.charAt(0)?.toUpperCase() || "?";
const fmt = (d) => d ? new Date(d).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" }) : "Date TBD";

async function captureAndDownload(ref, filename) {
  if (!ref?.current) return;
  const html2canvas = (await import("@/lib/captureNode")).default;
  const canvas = await html2canvas(ref.current, { backgroundColor: "#000", scale: 2, useCORS: true, allowTaint: true, logging: false });
  await saveImageToDevice(canvas, filename);
}

async function captureAndShare(ref, title) {
  if (!ref?.current) return;
  const html2canvas = (await import("@/lib/captureNode")).default;
  const canvas = await html2canvas(ref.current, { backgroundColor: "#000", scale: 2, useCORS: true, allowTaint: true, logging: false });
  canvas.toBlob(async (blob) => {
    if (navigator.share && blob) {
      try {
        await navigator.share({ title, files: [new File([blob], `${title}.png`, { type: "image/png" })] });
        return;
      } catch (error) { console.warn('[SKOR recovery] src/components/graphics/TemplateStudio.jsx', error); }
    }
    // Fallback: open image in new tab
    window.open(canvas.toDataURL("image/png"), "_blank");
  });
}

// ─── COLOUR PALETTES ─────────────────────────────────────────────────────────

const PALETTES = [
  { name: "Neon Night",    bg: "#050505", primary: "#BFFE00", accent: "#1a1a00", text: "#ffffff" },
  { name: "Lagos Heat",    bg: "#1a0a00", primary: "#FF6B1A", accent: "#331400", text: "#fff8f0" },
  { name: "Ocean King",    bg: "#000d1a", primary: "#00C8FF", accent: "#001833", text: "#e0f8ff" },
  { name: "Royal Purple",  bg: "#0d0014", primary: "#C77DFF", accent: "#1a0033", text: "#f5e8ff" },
  { name: "Pure Steel",    bg: "#0a0c10", primary: "#E8ECF0", accent: "#1a1e26", text: "#ffffff" },
];

// ─── TEAM AVATAR ─────────────────────────────────────────────────────────────

function TeamAvatar({ name, logoUrl, size = 80, color }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", border: `3px solid ${color}`,
      background: logoUrl ? `url(${logoUrl}) center/cover` : "rgba(255,255,255,0.08)",
      display: "flex", alignItems: "center", justifyContent: "center",
      flexShrink: 0,
    }}>
      {!logoUrl && <span style={{ fontSize: size * 0.38, fontWeight: 900, color }}>{initial(name)}</span>}
    </div>
  );
}


// ══════════════════════════════════════════════════════════════════════════════
// CINEMATIC WORLD-CLASS TEMPLATES
// ══════════════════════════════════════════════════════════════════════════════

// SVG stadium background helper
function StadiumBg({ primary = "#BFFE00" }) {
  return (
    <svg style={{ position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none" }} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="sbFL" cx="25%" cy="0%" r="65%"><stop offset="0%" stopColor="#ffffff" stopOpacity="0.18"/><stop offset="100%" stopColor="#050810" stopOpacity="0"/></radialGradient>
        <radialGradient id="sbFR" cx="75%" cy="0%" r="65%"><stop offset="0%" stopColor="#ffffff" stopOpacity="0.15"/><stop offset="100%" stopColor="#050810" stopOpacity="0"/></radialGradient>
        <radialGradient id="sbGr" cx="50%" cy="100%" r="65%"><stop offset="0%" stopColor="#1a4a1a" stopOpacity="0.9"/><stop offset="100%" stopColor="#050810" stopOpacity="0"/></radialGradient>
      </defs>
      <rect width="400" height="400" fill="#050810"/>
      <rect width="400" height="400" fill="url(#sbGr)"/>
      <rect width="400" height="400" fill="url(#sbFL)"/>
      <rect width="400" height="400" fill="url(#sbFR)"/>
      <ellipse cx="200" cy="400" rx="300" ry="90" fill="#0d380d" opacity="0.55"/>
      <line x1="10" y1="0" x2="145" y2="400" stroke="white" strokeWidth="0.3" opacity="0.04"/>
      <line x1="390" y1="0" x2="255" y2="400" stroke="white" strokeWidth="0.3" opacity="0.04"/>
      <line x1="60" y1="0" x2="170" y2="400" stroke="white" strokeWidth="0.3" opacity="0.025"/>
      <line x1="340" y1="0" x2="230" y2="400" stroke="white" strokeWidth="0.3" opacity="0.025"/>
      <circle cx="85" cy="14" r="5" fill="white" opacity="0.65"/>
      <line x1="85" y1="19" x2="85" y2="55" stroke="white" strokeWidth="2.5" opacity="0.55"/>
      <circle cx="315" cy="14" r="5" fill="white" opacity="0.65"/>
      <line x1="315" y1="19" x2="315" y2="55" stroke="white" strokeWidth="2.5" opacity="0.55"/>
      <rect x="0" y="0" width="6" height="400" fill={primary} opacity="0.8"/>
      <rect x="394" y="0" width="6" height="400" fill={primary} opacity="0.8"/>
      <rect y="394" width="400" height="6" fill={primary}/>
    </svg>
  );
}

// ── FIXTURE CINEMA ─────────────────────────────────────────────────────────

function FixtureCinema({ tournament, match, palette }) {
  const p = palette.primary;
  return (
    <div style={{ background:"#050810", width:"100%", aspectRatio:"1", borderRadius:20, overflow:"hidden", position:"relative", fontFamily:"'Bebas Neue','Arial Black',sans-serif", color:"#fff" }}>
      <StadiumBg primary={p} />
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"space-between", padding:"16px 18px" }}>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p }}>{tournament?.name?.toUpperCase() || "TOURNAMENT"}</div>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)", marginTop:2, fontFamily:"'Arial',sans-serif" }}>{match?.round_name || "GROUP STAGE"} • UPCOMING FIXTURE</div>
        </div>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p, textAlign:"center", marginBottom:10 }}>UPCOMING FIXTURE</div>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8 }}>
            <div style={{ textAlign:"center", flex:1 }}>
              <div style={{ width:64, height:64, borderRadius:"50%", border:`2.5px solid ${p}`, background:`rgba(255,255,255,0.06)`, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 8px", fontSize:26, fontWeight:900, color:p }}>{initial(match?.home_team_name)}</div>
              <div style={{ fontSize:18, lineHeight:1 }}>{match?.home_team_name || "HOME TEAM"}</div>
              <div style={{ fontSize:8, letterSpacing:3, color:"rgba(255,255,255,0.4)", fontFamily:"'Arial',sans-serif", marginTop:3 }}>HOME</div>
            </div>
            <div style={{ textAlign:"center", padding:"0 12px" }}>
              <div style={{ fontSize:9, letterSpacing:3, color:"rgba(255,255,255,0.25)", marginBottom:4 }}>VS</div>
              <div style={{ fontSize:9, color:p, letterSpacing:1 }}>{fmt(match?.match_date)}</div>
              {match?.match_time && <div style={{ fontSize:10, color:"rgba(255,255,255,0.5)", marginTop:2 }}>{match.match_time}</div>}
            </div>
            <div style={{ textAlign:"center", flex:1 }}>
              <div style={{ width:64, height:64, borderRadius:"50%", border:`2.5px solid ${p}`, background:`rgba(255,255,255,0.06)`, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 8px", fontSize:26, fontWeight:900, color:p }}>{initial(match?.away_team_name)}</div>
              <div style={{ fontSize:18, lineHeight:1 }}>{match?.away_team_name || "AWAY TEAM"}</div>
              <div style={{ fontSize:8, letterSpacing:3, color:"rgba(255,255,255,0.4)", fontFamily:"'Arial',sans-serif", marginTop:3 }}>AWAY</div>
            </div>
          </div>
          <div style={{ textAlign:"center", borderTop:`1px solid ${p}33`, paddingTop:10, display:"flex", justifyContent:"space-between" }}>
            <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.35)", fontFamily:"'Arial',sans-serif" }}>{tournament?.location_city || "VENUE TBD"}</div>
            <div style={{ fontSize:8, letterSpacing:4, color:p }}>SKOR.AFRICA</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── MATCHDAY BOLD CINEMA ───────────────────────────────────────────────────

function FixtureBoldCinema({ tournament, match, palette }) {
  const p = palette.primary;
  return (
    <div style={{ background:"#0a0a14", width:"100%", aspectRatio:"1", borderRadius:20, overflow:"hidden", position:"relative", fontFamily:"'Arial Black',sans-serif", color:"#fff" }}>
      <svg style={{ position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none" }} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
        <defs><radialGradient id="bbc" cx="50%" cy="30%" r="70%"><stop offset="0%" stopColor="#1a1a40"/><stop offset="100%" stopColor="#0a0a14"/></radialGradient></defs>
        <rect width="400" height="400" fill="url(#bbc)"/>
        <polygon points="0,120 400,60 400,200 0,260" fill="white" opacity="0.025"/>
        <polygon points="0,200 400,150 400,280 0,340" fill="white" opacity="0.018"/>
        <rect x="0" y="0" width="8" height="400" fill={p}/>
        <rect x="392" y="0" width="8" height="400" fill={p}/>
        <rect y="0" width="400" height="6" fill={p}/>
        <rect y="394" width="400" height="6" fill={p}/>
        <text x="16" y="200" fontSize="90" fontFamily="'Arial Black'" fill="white" opacity="0.04">MATCH</text>
        <text x="16" y="280" fontSize="90" fontFamily="'Arial Black'" fill="white" opacity="0.04">DAY</text>
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"space-between", padding:18 }}>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p }}>{tournament?.name?.toUpperCase() || "TOURNAMENT"}</div>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)", marginTop:2 }}>{match?.round_name || "GROUP STAGE"}</div>
        </div>
        <div>
          <div style={{ fontSize:9, letterSpacing:6, color:p, marginBottom:12 }}>KICK OFF</div>
          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
            <div style={{ width:52, height:52, borderRadius:10, background:`${p}22`, border:`1.5px solid ${p}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, fontWeight:900, color:p, flexShrink:0 }}>{initial(match?.home_team_name)}</div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:20, lineHeight:1 }}>{match?.home_team_name || "HOME TEAM"}</div>
              <div style={{ fontSize:8, color:"rgba(255,255,255,0.4)", letterSpacing:2, marginTop:2 }}>HOME</div>
            </div>
            <div style={{ background:p, color:"#000", fontSize:12, padding:"5px 12px", borderRadius:6, fontWeight:900, letterSpacing:1 }}>VS</div>
            <div style={{ flex:1, textAlign:"right" }}>
              <div style={{ fontSize:20, lineHeight:1 }}>{match?.away_team_name || "AWAY TEAM"}</div>
              <div style={{ fontSize:8, color:"rgba(255,255,255,0.4)", letterSpacing:2, marginTop:2 }}>AWAY</div>
            </div>
            <div style={{ width:52, height:52, borderRadius:10, background:`${p}22`, border:`1.5px solid ${p}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, fontWeight:900, color:p, flexShrink:0 }}>{initial(match?.away_team_name)}</div>
          </div>
          <div style={{ background:`${p}18`, border:`1px solid ${p}44`, borderRadius:10, padding:"10px 16px", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <div style={{ fontSize:13, color:p, letterSpacing:1 }}>{fmt(match?.match_date)}</div>
            <div style={{ fontSize:13, color:"rgba(255,255,255,0.55)" }}>{match?.match_time || "TIME TBD"}</div>
          </div>
          <div style={{ textAlign:"right", fontSize:8, letterSpacing:4, color:`${p}66`, marginTop:8 }}>SKOR.AFRICA</div>
        </div>
      </div>
    </div>
  );
}

// ── RESULT CINEMA ──────────────────────────────────────────────────────────

function ResultCinema({ tournament, match, palette }) {
  const p = palette.primary;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  const homeWin = hw > aw, awayWin = aw > hw;
  return (
    <div style={{ background:"#030408", width:"100%", aspectRatio:"1", borderRadius:20, overflow:"hidden", position:"relative", fontFamily:"'Bebas Neue','Arial Black',sans-serif", color:"#fff" }}>
      <svg style={{ position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none" }} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="rcS" cx="50%" cy="0%" r="80%"><stop offset="0%" stopColor="#ffffff" stopOpacity="0.12"/><stop offset="60%" stopColor="#030408" stopOpacity="0"/></radialGradient>
          <radialGradient id="rcG" cx="50%" cy="100%" r="70%"><stop offset="0%" stopColor="#1a3a1a"/><stop offset="100%" stopColor="#030408" stopOpacity="0"/></radialGradient>
        </defs>
        <rect width="400" height="400" fill="#030408"/>
        <rect width="400" height="400" fill="url(#rcG)" opacity="0.5"/>
        <rect width="400" height="400" fill="url(#rcS)"/>
        <line x1="0" y1="80" x2="400" y2="80" stroke="white" strokeWidth="0.4" opacity="0.04"/>
        <line x1="0" y1="160" x2="400" y2="160" stroke="white" strokeWidth="0.4" opacity="0.035"/>
        <line x1="0" y1="240" x2="400" y2="240" stroke="white" strokeWidth="0.4" opacity="0.035"/>
        <line x1="0" y1="320" x2="400" y2="320" stroke="white" strokeWidth="0.4" opacity="0.04"/>
        <line x1="80" y1="0" x2="80" y2="400" stroke="white" strokeWidth="0.4" opacity="0.035"/>
        <line x1="160" y1="0" x2="160" y2="400" stroke="white" strokeWidth="0.4" opacity="0.035"/>
        <line x1="240" y1="0" x2="240" y2="400" stroke="white" strokeWidth="0.4" opacity="0.035"/>
        <line x1="320" y1="0" x2="320" y2="400" stroke="white" strokeWidth="0.4" opacity="0.035"/>
        <rect x="0" y="0" width="6" height="400" fill={p} opacity="0.8"/>
        <rect x="394" y="0" width="6" height="400" fill={p} opacity="0.8"/>
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"space-between", padding:"16px 18px" }}>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p }}>{tournament?.name?.toUpperCase() || "TOURNAMENT"}</div>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)", marginTop:2, fontFamily:"'Arial',sans-serif" }}>{match?.round_name || "GROUP STAGE"} • FULL TIME</div>
        </div>
        <div>
          <div style={{ fontSize:9, letterSpacing:6, color:p, textAlign:"center", marginBottom:12 }}>FULL TIME</div>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div style={{ textAlign:"center", flex:1 }}>
              <div style={{ width:62, height:62, borderRadius:"50%", border:`2.5px solid ${homeWin ? p : "rgba(255,255,255,0.15)"}`, background:`rgba(255,255,255,0.05)`, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 8px", fontSize:26, fontWeight:900, color: homeWin ? p : "rgba(255,255,255,0.3)" }}>{initial(match?.home_team_name)}</div>
              <div style={{ fontSize:17, lineHeight:1, color: homeWin ? "#fff" : "rgba(255,255,255,0.5)" }}>{match?.home_team_name || "HOME"}</div>
              <div style={{ fontSize:8, letterSpacing:3, color: homeWin ? p : "rgba(255,255,255,0.25)", marginTop:4, fontFamily:"'Arial',sans-serif" }}>{homeWin ? "WINNER" : "DEFEATED"}</div>
            </div>
            <div style={{ textAlign:"center", padding:"0 8px" }}>
              <div style={{ display:"flex", alignItems:"baseline", gap:6 }}>
                <span style={{ fontSize:64, lineHeight:1, color: homeWin ? p : "rgba(255,255,255,0.3)" }}>{hw}</span>
                <span style={{ fontSize:22, color:"rgba(255,255,255,0.2)" }}>–</span>
                <span style={{ fontSize:64, lineHeight:1, color: awayWin ? p : "rgba(255,255,255,0.3)" }}>{aw}</span>
              </div>
            </div>
            <div style={{ textAlign:"center", flex:1 }}>
              <div style={{ width:62, height:62, borderRadius:"50%", border:`2.5px solid ${awayWin ? p : "rgba(255,255,255,0.15)"}`, background:`rgba(255,255,255,0.05)`, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 8px", fontSize:26, fontWeight:900, color: awayWin ? p : "rgba(255,255,255,0.3)" }}>{initial(match?.away_team_name)}</div>
              <div style={{ fontSize:17, lineHeight:1, color: awayWin ? "#fff" : "rgba(255,255,255,0.5)" }}>{match?.away_team_name || "AWAY"}</div>
              <div style={{ fontSize:8, letterSpacing:3, color: awayWin ? p : "rgba(255,255,255,0.25)", marginTop:4, fontFamily:"'Arial',sans-serif" }}>{awayWin ? "WINNER" : "DEFEATED"}</div>
            </div>
          </div>
        </div>
        <div style={{ textAlign:"center", fontSize:8, letterSpacing:4, color:`${p}55`, borderTop:`1px solid rgba(255,255,255,0.06)`, paddingTop:8 }}>SKOR.AFRICA</div>
      </div>
    </div>
  );
}

// ── TOURNAMENT STADIUM EPIC ────────────────────────────────────────────────

function TournamentCinema({ tournament, palette }) {
  const p = palette.primary;
  return (
    <div style={{ background:"#030510", width:"100%", aspectRatio:"1", borderRadius:20, overflow:"hidden", position:"relative", fontFamily:"'Arial Black',sans-serif", color:"#fff" }}>
      <svg style={{ position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none" }} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="tcBl" cx="50%" cy="35%" r="70%"><stop offset="0%" stopColor="#1a2a5a" stopOpacity="0.9"/><stop offset="100%" stopColor="#030510" stopOpacity="0"/></radialGradient>
          <radialGradient id="tcSp" cx="50%" cy="0%" r="50%"><stop offset="0%" stopColor="#ffffff" stopOpacity="0.22"/><stop offset="100%" stopColor="#030510" stopOpacity="0"/></radialGradient>
          <radialGradient id="tcGr" cx="50%" cy="100%" r="55%"><stop offset="0%" stopColor="#0d2a0d" stopOpacity="0.9"/><stop offset="100%" stopColor="#030510" stopOpacity="0"/></radialGradient>
        </defs>
        <rect width="400" height="400" fill="#030510"/>
        <rect width="400" height="400" fill="url(#tcBl)"/>
        <rect width="400" height="400" fill="url(#tcSp)"/>
        <rect width="400" height="400" fill="url(#tcGr)"/>
        <ellipse cx="200" cy="400" rx="320" ry="90" fill="#0d2a0d" opacity="0.65"/>
        <line x1="0" y1="0" x2="80" y2="400" stroke="white" strokeWidth="0.5" opacity="0.04"/>
        <line x1="400" y1="0" x2="320" y2="400" stroke="white" strokeWidth="0.5" opacity="0.04"/>
        <line x1="50" y1="0" x2="110" y2="400" stroke="white" strokeWidth="0.3" opacity="0.02"/>
        <line x1="350" y1="0" x2="290" y2="400" stroke="white" strokeWidth="0.3" opacity="0.02"/>
        <circle cx="55" cy="0" r="38" fill="none" stroke="white" strokeWidth="5" opacity="0.5"/>
        <circle cx="345" cy="0" r="38" fill="none" stroke="white" strokeWidth="5" opacity="0.5"/>
        <line x1="55" y1="5" x2="55" y2="55" stroke="white" strokeWidth="3.5" opacity="0.55"/>
        <line x1="345" y1="5" x2="345" y2="55" stroke="white" strokeWidth="3.5" opacity="0.55"/>
        <rect y="338" width="400" height="2" fill={p} opacity="0.2"/>
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"space-between", padding:"20px 22px" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
          <div style={{ fontSize:8, letterSpacing:4, color:"rgba(255,255,255,0.45)" }}>SKOR AFRICA</div>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.35)" }}>{tournament?.sport?.toUpperCase() || "FOOTBALL"}</div>
        </div>
        <div style={{ textAlign:"center" }}>
          <div style={{ fontSize:9, letterSpacing:7, color:p, marginBottom:10 }}>PRESENTS</div>
          <div style={{ fontSize:44, lineHeight:0.95, letterSpacing:-1, textShadow:`0 0 40px ${p}44` }}>{tournament?.name || "TOURNAMENT NAME"}</div>
          <div style={{ width:60, height:3, background:p, margin:"16px auto 16px", borderRadius:2 }}/>
          <div style={{ fontSize:12, letterSpacing:3, color:"rgba(255,255,255,0.55)" }}>{tournament?.tournament_type?.replace("_"," + ")?.toUpperCase() || "ROUND ROBIN + KNOCKOUT"}</div>
          <div style={{ fontSize:11, letterSpacing:2, color:"rgba(255,255,255,0.38)", marginTop:5 }}>{tournament?.max_teams ? `${tournament.max_teams} TEAMS • ` : ""}{tournament?.location_city?.toUpperCase() || "NIGERIA"}</div>
        </div>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
          <div style={{ fontSize:10, letterSpacing:2, color:p }}>REGISTER NOW</div>
          <div style={{ fontSize:8, letterSpacing:3, color:"rgba(255,255,255,0.2)" }}>SKOR.AFRICA</div>
        </div>
      </div>
    </div>
  );
}

// ── TEAM STATS CINEMA ──────────────────────────────────────────────────────

function TeamStatsCinema({ tournament, match, palette }) {
  const p = palette.primary;
  const team = match?.home_team_name || "TEAM";
  const rows = [
    { l:"Played", v: match?.played ?? "—" },
    { l:"Won",    v: match?.won ?? "—" },
    { l:"Drawn",  v: match?.drawn ?? "—" },
    { l:"Lost",   v: match?.lost ?? "—" },
    { l:"Goals For", v: match?.goals_for ?? "—" },
    { l:"Goals Against", v: match?.goals_against ?? "—" },
    { l:"Goal Diff", v: match?.goal_difference !== undefined ? (match.goal_difference > 0 ? `+${match.goal_difference}` : match.goal_difference) : "—" },
    { l:"Points", v: match?.points ?? "—", highlight: true },
  ];
  return (
    <div style={{ background:"#050810", width:"100%", aspectRatio:"1", borderRadius:20, overflow:"hidden", position:"relative", fontFamily:"'Arial Black',sans-serif", color:"#fff" }}>
      <StadiumBg primary={p} />
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", padding:"16px 18px", gap:10 }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
          <div>
            <div style={{ fontSize:9, letterSpacing:5, color:p }}>TEAM STATISTICS</div>
            <div style={{ fontSize:22, lineHeight:1, marginTop:4 }}>{team}</div>
            <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)", marginTop:3 }}>{tournament?.name}</div>
          </div>
          <div style={{ width:52, height:52, borderRadius:"50%", border:`2.5px solid ${p}`, background:`${p}18`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, color:p, fontWeight:900 }}>{initial(team)}</div>
        </div>
        <div style={{ flex:1, display:"flex", flexDirection:"column", gap:5, overflow:"hidden" }}>
          {rows.map(({ l, v, highlight }) => (
            <div key={l} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", background: highlight ? `${p}22` : "rgba(255,255,255,0.04)", borderRadius:8, padding:"7px 12px", border: highlight ? `1px solid ${p}55` : "1px solid rgba(255,255,255,0.05)" }}>
              <span style={{ fontSize:11, color: highlight ? p : "rgba(255,255,255,0.65)", letterSpacing:1 }}>{l}</span>
              <span style={{ fontSize:22, color: highlight ? p : "#fff", lineHeight:1 }}>{v}</span>
            </div>
          ))}
        </div>
        <div style={{ fontSize:8, letterSpacing:4, color:`${p}55`, textAlign:"right" }}>SKOR.AFRICA</div>
      </div>
    </div>
  );
}

// ── MATCH STATS CINEMA ─────────────────────────────────────────────────────

function MatchStatsCinema({ tournament, match, palette }) {
  const p = palette.primary;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  const events = match?.events || [];
  const homeGoals = events.filter(e => ["goal","penalty_goal"].includes(e.event_type) && e.team_id === match?.home_team_id);
  const awayGoals = events.filter(e => ["goal","penalty_goal"].includes(e.event_type) && e.team_id === match?.away_team_id);
  const yellows = events.filter(e => e.event_type === "yellow_card").length;
  const reds = events.filter(e => e.event_type === "red_card").length;
  const motm = match?.man_of_match_name;
  return (
    <div style={{ background:"#030408", width:"100%", aspectRatio:"1", borderRadius:20, overflow:"hidden", position:"relative", fontFamily:"'Arial Black',sans-serif", color:"#fff" }}>
      <svg style={{ position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none" }} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="msc" cx="50%" cy="0%" r="80%"><stop offset="0%" stopColor="#ffffff" stopOpacity="0.1"/><stop offset="60%" stopColor="#030408" stopOpacity="0"/></radialGradient>
          <radialGradient id="mscG" cx="50%" cy="100%" r="65%"><stop offset="0%" stopColor="#1a3a1a"/><stop offset="100%" stopColor="#030408" stopOpacity="0"/></radialGradient>
        </defs>
        <rect width="400" height="400" fill="#030408"/>
        <rect width="400" height="400" fill="url(#mscG)" opacity="0.4"/>
        <rect width="400" height="400" fill="url(#msc)"/>
        <rect x="0" y="0" width="6" height="400" fill={p} opacity="0.7"/>
        <rect x="394" y="0" width="6" height="400" fill={p} opacity="0.7"/>
        <line x1="0" y1="100" x2="400" y2="100" stroke="white" strokeWidth="0.4" opacity="0.04"/>
        <line x1="0" y1="260" x2="400" y2="260" stroke="white" strokeWidth="0.4" opacity="0.04"/>
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"space-between", padding:"16px 18px" }}>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p }}>{tournament?.name?.toUpperCase() || "TOURNAMENT"}</div>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)", marginTop:2 }}>{match?.round_name || "MATCHDAY"} • MATCH REPORT</div>
        </div>
        <div>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:12 }}>
            <div style={{ textAlign:"center", flex:1 }}>
              <div style={{ fontSize:18, lineHeight:1 }}>{match?.home_team_name || "HOME"}</div>
            </div>
            <div style={{ textAlign:"center", padding:"0 12px" }}>
              <div style={{ display:"flex", alignItems:"baseline", gap:6 }}>
                <span style={{ fontSize:60, lineHeight:1, color:p }}>{hw}</span>
                <span style={{ fontSize:24, color:"rgba(255,255,255,0.2)" }}>–</span>
                <span style={{ fontSize:60, lineHeight:1, color:p }}>{aw}</span>
              </div>
              <div style={{ fontSize:8, letterSpacing:3, color:"rgba(255,255,255,0.3)", marginTop:2 }}>FULL TIME</div>
            </div>
            <div style={{ textAlign:"center", flex:1 }}>
              <div style={{ fontSize:18, lineHeight:1 }}>{match?.away_team_name || "AWAY"}</div>
            </div>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:6, marginBottom:8 }}>
            <div style={{ background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.06)", borderRadius:8, padding:"8px 10px" }}>
              <div style={{ fontSize:9, color:"rgba(255,255,255,0.4)", letterSpacing:2, marginBottom:4 }}>GOAL SCORERS</div>
              {homeGoals.length === 0 && awayGoals.length === 0
                ? <div style={{ fontSize:11, color:"rgba(255,255,255,0.25)" }}>No events recorded</div>
                : [...homeGoals.slice(0,3), ...awayGoals.slice(0,3)].map((e,i) => (
                    <div key={i} style={{ fontSize:11, color:"rgba(255,255,255,0.75)", marginBottom:2 }}>⚽ {e.player_name || "Unknown"} {e.minute ? `${e.minute}'` : ""}</div>
                  ))
              }
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
              <div style={{ background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.06)", borderRadius:8, padding:"8px 10px", flex:1 }}>
                <div style={{ fontSize:22, color:p }}>{yellows}</div>
                <div style={{ fontSize:9, color:"rgba(255,255,255,0.4)", letterSpacing:1, marginTop:2 }}>🟨 YELLOW CARDS</div>
              </div>
              <div style={{ background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.06)", borderRadius:8, padding:"8px 10px", flex:1 }}>
                <div style={{ fontSize:22, color:p }}>{reds}</div>
                <div style={{ fontSize:9, color:"rgba(255,255,255,0.4)", letterSpacing:1, marginTop:2 }}>🟥 RED CARDS</div>
              </div>
            </div>
          </div>
          {motm && (
            <div style={{ background:`${p}18`, border:`1px solid ${p}44`, borderRadius:8, padding:"8px 12px", textAlign:"center" }}>
              <div style={{ fontSize:8, letterSpacing:3, color:p, marginBottom:2 }}>MAN OF THE MATCH</div>
              <div style={{ fontSize:16 }}>⭐ {motm}</div>
            </div>
          )}
        </div>
        <div style={{ fontSize:8, letterSpacing:4, color:`${p}55`, textAlign:"right" }}>SKOR.AFRICA</div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURE TEMPLATES (5)
// ══════════════════════════════════════════════════════════════════════════════

function FixtureT1({ tournament, match, palette }) {
  const { bg, primary, text } = palette;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 32, fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: text, borderRadius: 20, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `radial-gradient(ellipse at 80% 0%, ${primary}22 0%, transparent 60%)`, pointerEvents: "none" }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 11, letterSpacing: 4, color: primary }}>UPCOMING FIXTURE</span>
        <span style={{ fontSize: 11, letterSpacing: 2, color: "rgba(255,255,255,0.4)" }}>SKÔR AFRICA</span>
      </div>
      <div>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginBottom: 6 }}>{tournament?.name}</p>
        <p style={{ fontSize: 13, color: primary, marginBottom: 20 }}>{match?.round_name || "GROUP STAGE"}</p>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <TeamAvatar name={match?.home_team_name} size={72} color={primary} />
          <div style={{ flex: 1, textAlign: "center" }}>
            <p style={{ fontSize: 32, color: "rgba(255,255,255,0.15)", lineHeight: 1 }}>VS</p>
            <p style={{ fontSize: 11, color: primary, marginTop: 6 }}>{fmt(match?.match_date)}</p>
            {match?.match_time && <p style={{ fontSize: 13, color: "rgba(255,255,255,0.5)" }}>{match.match_time}</p>}
          </div>
          <TeamAvatar name={match?.away_team_name} size={72} color={primary} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
          <p style={{ fontSize: 20, textAlign: "center", flex: 1 }}>{match?.home_team_name}</p>
          <div style={{ width: 32 }} />
          <p style={{ fontSize: 20, textAlign: "center", flex: 1 }}>{match?.away_team_name}</p>
        </div>
      </div>
      <div style={{ borderTop: `1px solid ${primary}33`, paddingTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>{tournament?.location_city || "VENUE TBD"}</span>
        <span style={{ fontSize: 11, color: primary }}>SKOR.AFRICA</span>
      </div>
    </div>
  );
}

function FixtureT2({ tournament, match, palette }) {
  const { bg, primary, accent, text } = palette;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", color: text, borderRadius: 20, overflow: "hidden", position: "relative" }}>
      <div style={{ background: primary, padding: "14px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 13, fontWeight: 900, color: "#000", letterSpacing: 2 }}>MATCH ANNOUNCEMENT</span>
        <span style={{ fontSize: 11, color: "#000", opacity: 0.6 }}>SKÔR AFRICA</span>
      </div>
      <div style={{ padding: 28 }}>
        <p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 4, letterSpacing: 2 }}>{tournament?.name?.toUpperCase()}</p>
        <p style={{ fontSize: 12, color: primary, marginBottom: 24, letterSpacing: 1 }}>{match?.round_name?.toUpperCase() || "GROUP STAGE"}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[{ name: match?.home_team_name, label: "HOME" }, { name: match?.away_team_name, label: "AWAY" }].map(({ name, label }) => (
            <div key={label} style={{ background: "rgba(255,255,255,0.05)", borderRadius: 12, padding: "16px 20px", display: "flex", alignItems: "center", gap: 14, border: `1px solid rgba(255,255,255,0.08)` }}>
              <TeamAvatar name={name} size={52} color={primary} />
              <div>
                <p style={{ fontSize: 10, color: primary, letterSpacing: 3, marginBottom: 2 }}>{label}</p>
                <p style={{ fontSize: 22, fontWeight: 900 }}>{name}</p>
              </div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 20, textAlign: "center", background: `${primary}18`, border: `1px solid ${primary}44`, borderRadius: 10, padding: "10px 0" }}>
          <p style={{ fontSize: 16, color: primary, fontWeight: 900 }}>{fmt(match?.match_date)} {match?.match_time ? `• ${match.match_time}` : ""}</p>
        </div>
      </div>
    </div>
  );
}

function FixtureT3({ tournament, match, palette }) {
  const { bg, primary, text } = palette;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: text, borderRadius: 20, overflow: "hidden", position: "relative", display: "flex", flexDirection: "column" }}>
      <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 2, background: `${primary}22` }} />
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(circle at 50% 50%, ${primary}12 0%, transparent 70%)` }} />
      <div style={{ padding: "20px 24px", textAlign: "center", position: "relative" }}>
        <p style={{ fontSize: 10, letterSpacing: 5, color: primary }}>{tournament?.name?.toUpperCase()}</p>
      </div>
      <div style={{ flex: 1, display: "flex", alignItems: "center", position: "relative" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", padding: "0 20px" }}>
          <TeamAvatar name={match?.home_team_name} size={100} color={primary} />
          <p style={{ fontSize: 18, marginTop: 12, textAlign: "center" }}>{match?.home_team_name}</p>
          <p style={{ fontSize: 11, color: primary, letterSpacing: 3, marginTop: 4 }}>HOME</p>
        </div>
        <div style={{ textAlign: "center", padding: "0 8px" }}>
          <p style={{ fontSize: 48, color: primary, lineHeight: 1 }}>V</p>
          <p style={{ fontSize: 48, color: primary, lineHeight: 1 }}>S</p>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", padding: "0 20px" }}>
          <TeamAvatar name={match?.away_team_name} size={100} color={primary} />
          <p style={{ fontSize: 18, marginTop: 12, textAlign: "center" }}>{match?.away_team_name}</p>
          <p style={{ fontSize: 11, color: primary, letterSpacing: 3, marginTop: 4 }}>AWAY</p>
        </div>
      </div>
      <div style={{ background: primary, padding: "12px 24px", display: "flex", justifyContent: "space-between", position: "relative" }}>
        <span style={{ fontSize: 13, color: "#000", fontWeight: 900 }}>{fmt(match?.match_date)}</span>
        <span style={{ fontSize: 13, color: "#000", fontWeight: 900 }}>{match?.match_time || "TIME TBD"}</span>
      </div>
    </div>
  );
}

function FixtureT4({ tournament, match, palette }) {
  const { bg, primary, text } = palette;
  const stripe = `repeating-linear-gradient(45deg, ${primary}08 0, ${primary}08 1px, transparent 0, transparent 50%)`;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Georgia', serif", color: text, borderRadius: 20, overflow: "hidden", position: "relative", backgroundImage: stripe, backgroundSize: "28px 28px" }}>
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, transparent 40%, ${bg} 100%)` }} />
      <div style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 28 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <div style={{ border: `2px solid ${primary}`, padding: "4px 12px" }}>
            <p style={{ fontSize: 10, color: primary, letterSpacing: 3 }}>FIXTURE</p>
          </div>
          <p style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", letterSpacing: 2 }}>{match?.round_name || "MATCHDAY"}</p>
        </div>
        <div style={{ textAlign: "center" }}>
          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginBottom: 20, letterSpacing: 2 }}>{tournament?.name?.toUpperCase()}</p>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 20 }}>
            <div style={{ textAlign: "center" }}>
              <TeamAvatar name={match?.home_team_name} size={80} color={primary} />
              <p style={{ fontSize: 16, marginTop: 10, fontStyle: "italic" }}>{match?.home_team_name}</p>
            </div>
            <div style={{ padding: "8px 20px", border: `1px solid ${primary}55` }}>
              <p style={{ fontSize: 28, color: primary, fontFamily: "'Arial Black'" }}>VS</p>
            </div>
            <div style={{ textAlign: "center" }}>
              <TeamAvatar name={match?.away_team_name} size={80} color={primary} />
              <p style={{ fontSize: 16, marginTop: 10, fontStyle: "italic" }}>{match?.away_team_name}</p>
            </div>
          </div>
        </div>
        <div style={{ textAlign: "center" }}>
          <p style={{ fontSize: 20, color: primary }}>{fmt(match?.match_date)}</p>
          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", letterSpacing: 4, marginTop: 8 }}>SKOR.AFRICA</p>
        </div>
      </div>
    </div>
  );
}

function FixtureT5({ tournament, match, palette }) {
  const { bg, primary, text } = palette;
  return (
    <div style={{ background: "#fff", width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", borderRadius: 20, overflow: "hidden", position: "relative" }}>
      <div style={{ background: "#111", height: "55%", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(135deg, ${primary}33 0%, transparent 60%)` }} />
        <div style={{ padding: 24, position: "relative" }}>
          <p style={{ fontSize: 10, letterSpacing: 4, color: primary }}>{tournament?.name?.toUpperCase()}</p>
          <p style={{ fontSize: 10, letterSpacing: 2, color: "rgba(255,255,255,0.4)", marginTop: 4 }}>{match?.round_name || "UPCOMING"}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24, paddingTop: 8 }}>
          <div style={{ textAlign: "center", color: "#fff" }}>
            <TeamAvatar name={match?.home_team_name} size={68} color={primary} />
            <p style={{ fontSize: 14, marginTop: 8 }}>{match?.home_team_name}</p>
          </div>
          <div style={{ background: primary, borderRadius: 8, padding: "6px 14px" }}>
            <p style={{ fontSize: 20, color: "#000", fontWeight: 900 }}>VS</p>
          </div>
          <div style={{ textAlign: "center", color: "#fff" }}>
            <TeamAvatar name={match?.away_team_name} size={68} color={primary} />
            <p style={{ fontSize: 14, marginTop: 8 }}>{match?.away_team_name}</p>
          </div>
        </div>
      </div>
      <div style={{ padding: "20px 28px", background: "#fff" }}>
        <p style={{ fontSize: 24, color: "#111", fontWeight: 900 }}>{fmt(match?.match_date)}</p>
        <p style={{ fontSize: 14, color: "#666", marginTop: 4 }}>{match?.match_time || "Kick-off time TBD"} • {tournament?.location_city || "Venue TBD"}</p>
        <div style={{ marginTop: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 10, letterSpacing: 3, color: "#999" }}>POWERED BY</span>
          <span style={{ fontSize: 13, fontWeight: 900, color: "#111" }}>SKÔR AFRICA</span>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// RESULT TEMPLATES (5)
// ══════════════════════════════════════════════════════════════════════════════

function ResultT1({ tournament, match, palette }) {
  const { bg, primary, text } = palette;
  const hw = match?.home_score ?? "?";
  const aw = match?.away_score ?? "?";
  const homeWin = hw > aw, awayWin = aw > hw;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: text, borderRadius: 20, overflow: "hidden", position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 28 }}>
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(145deg, ${primary}18 0%, transparent 50%)` }} />
      <div style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 11, letterSpacing: 4, color: primary }}>FULL TIME</span>
        <span style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>{tournament?.name}</span>
      </div>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1, textAlign: "center" }}>
          <TeamAvatar name={match?.home_team_name} size={76} color={homeWin ? primary : "rgba(255,255,255,0.2)"} />
          <p style={{ fontSize: 18, marginTop: 10 }}>{match?.home_team_name}</p>
          {homeWin && <p style={{ fontSize: 10, color: primary, letterSpacing: 3, marginTop: 4 }}>WINNER</p>}
        </div>
        <div style={{ textAlign: "center", minWidth: 100 }}>
          <p style={{ fontSize: 72, lineHeight: 1, color: primary }}>{hw}</p>
          <p style={{ fontSize: 24, color: "rgba(255,255,255,0.2)" }}>—</p>
          <p style={{ fontSize: 72, lineHeight: 1, color: primary }}>{aw}</p>
        </div>
        <div style={{ flex: 1, textAlign: "center" }}>
          <TeamAvatar name={match?.away_team_name} size={76} color={awayWin ? primary : "rgba(255,255,255,0.2)"} />
          <p style={{ fontSize: 18, marginTop: 10 }}>{match?.away_team_name}</p>
          {awayWin && <p style={{ fontSize: 10, color: primary, letterSpacing: 3, marginTop: 4 }}>WINNER</p>}
        </div>
      </div>
      <div style={{ position: "relative", textAlign: "center", borderTop: `1px solid ${primary}33`, paddingTop: 12 }}>
        <p style={{ fontSize: 11, color: primary }}>{match?.round_name || "MATCH DAY"} • SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function ResultT2({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  const homeWin = hw > aw;
  const winnerName = homeWin ? match?.home_team_name : aw > hw ? match?.away_team_name : null;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", color: "#fff", borderRadius: 20, overflow: "hidden" }}>
      <div style={{ background: primary, padding: "12px 24px" }}>
        <p style={{ fontSize: 12, fontWeight: 900, color: "#000", letterSpacing: 3 }}>MATCH RESULT</p>
      </div>
      <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
        <p style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", letterSpacing: 2 }}>{tournament?.name?.toUpperCase()} • {match?.round_name?.toUpperCase() || "FULL TIME"}</p>
        {[{ name: match?.home_team_name, score: hw, win: homeWin }, { name: match?.away_team_name, score: aw, win: !homeWin && aw > hw }].map(({ name, score, win }) => (
          <div key={name} style={{ display: "flex", alignItems: "center", gap: 14, background: win ? `${primary}22` : "rgba(255,255,255,0.04)", borderRadius: 12, padding: "14px 18px", border: win ? `1px solid ${primary}66` : "1px solid rgba(255,255,255,0.06)" }}>
            <TeamAvatar name={name} size={52} color={win ? primary : "rgba(255,255,255,0.3)"} />
            <p style={{ flex: 1, fontSize: 22 }}>{name}</p>
            <p style={{ fontSize: 42, color: win ? primary : "rgba(255,255,255,0.6)" }}>{score}</p>
          </div>
        ))}
        {winnerName && (
          <div style={{ textAlign: "center", background: `${primary}18`, border: `1px solid ${primary}44`, borderRadius: 10, padding: "10px 0" }}>
            <p style={{ fontSize: 14, color: primary }}>🏆 {winnerName} WIN</p>
          </div>
        )}
        <p style={{ textAlign: "right", fontSize: 10, color: "rgba(255,255,255,0.3)", letterSpacing: 3 }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function ResultT3({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: "#fff", borderRadius: 20, overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: "48%", height: 3, background: primary, transform: "translateY(-50%)" }} />
      <div style={{ height: "50%", display: "flex", alignItems: "flex-start", padding: 24, justifyContent: "space-between" }}>
        <div>
          <p style={{ fontSize: 10, letterSpacing: 4, color: primary }}>FULL TIME</p>
          <p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>{tournament?.name}</p>
        </div>
        <p style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", letterSpacing: 2 }}>{match?.round_name || "MATCHDAY"}</p>
      </div>
      <div style={{ height: "50%", display: "flex", alignItems: "flex-end", padding: "0 24px 24px" }}>
        <div style={{ display: "flex", width: "100%", alignItems: "flex-end", gap: 12 }}>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 10 }}>
            <TeamAvatar name={match?.home_team_name} size={56} color={primary} />
            <div>
              <p style={{ fontSize: 16 }}>{match?.home_team_name}</p>
              <p style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", letterSpacing: 2 }}>HOME</p>
            </div>
          </div>
          <div style={{ textAlign: "center", padding: "0 12px" }}>
            <p style={{ fontSize: 64, color: primary, lineHeight: 1 }}>{hw} <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 36 }}>:</span> {aw}</p>
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end" }}>
            <div style={{ textAlign: "right" }}>
              <p style={{ fontSize: 16 }}>{match?.away_team_name}</p>
              <p style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", letterSpacing: 2 }}>AWAY</p>
            </div>
            <TeamAvatar name={match?.away_team_name} size={56} color={primary} />
          </div>
        </div>
      </div>
      <div style={{ position: "absolute", bottom: 24, left: "50%", transform: "translateX(-50%)" }}>
        <p style={{ fontSize: 10, letterSpacing: 3, color: "rgba(255,255,255,0.2)" }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function ResultT4({ tournament, match, palette }) {
  const { primary } = palette;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  const homeWin = hw > aw;
  return (
    <div style={{ background: "#fff", width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", borderRadius: 20, overflow: "hidden" }}>
      <div style={{ background: "#111", padding: "14px 24px", display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontSize: 11, letterSpacing: 3, color: primary }}>FINAL SCORE</span>
        <span style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>{tournament?.name}</span>
      </div>
      <div style={{ padding: "32px 28px", display: "flex", flexDirection: "column", gap: 0 }}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
          <TeamAvatar name={match?.home_team_name} size={60} color={homeWin ? primary : "#ccc"} />
          <p style={{ flex: 1, fontSize: 22, color: "#111", paddingLeft: 16 }}>{match?.home_team_name}</p>
          <p style={{ fontSize: 64, color: homeWin ? "#111" : "#999", lineHeight: 1 }}>{hw}</p>
        </div>
        <div style={{ height: 2, background: "#f0f0f0", margin: "8px 0" }} />
        <div style={{ display: "flex", alignItems: "center", marginTop: 12 }}>
          <TeamAvatar name={match?.away_team_name} size={60} color={!homeWin && aw > hw ? primary : "#ccc"} />
          <p style={{ flex: 1, fontSize: 22, color: "#111", paddingLeft: 16 }}>{match?.away_team_name}</p>
          <p style={{ fontSize: 64, color: !homeWin && aw > hw ? "#111" : "#999", lineHeight: 1 }}>{aw}</p>
        </div>
        <div style={{ marginTop: 28, background: "#111", borderRadius: 10, padding: "10px 20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 12, color: primary, letterSpacing: 2 }}>{match?.round_name || "FT"}</span>
          <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>SKOR.AFRICA</span>
        </div>
      </div>
    </div>
  );
}

function ResultT5({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Georgia', serif", color: "#fff", borderRadius: 20, overflow: "hidden", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `repeating-linear-gradient(0deg, ${primary}06 0, ${primary}06 1px, transparent 0, transparent 40px)`, pointerEvents: "none" }} />
      <div style={{ padding: 28, textAlign: "center", position: "relative" }}>
        <p style={{ fontSize: 10, letterSpacing: 5, color: primary, fontFamily: "'Arial Black'" }}>MATCH RESULT</p>
        <p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>{tournament?.name}</p>
      </div>
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
          <div style={{ textAlign: "center", width: 130 }}>
            <TeamAvatar name={match?.home_team_name} size={72} color={primary} />
            <p style={{ fontSize: 16, marginTop: 10, fontStyle: "italic" }}>{match?.home_team_name}</p>
          </div>
          <div style={{ textAlign: "center", padding: "0 16px", background: `${primary}18`, borderRadius: 16, border: `2px solid ${primary}44` }}>
            <p style={{ fontSize: 60, color: primary, lineHeight: 1.1, fontFamily: "'Arial Black'" }}>{hw}</p>
            <p style={{ fontSize: 16, color: "rgba(255,255,255,0.3)" }}>—</p>
            <p style={{ fontSize: 60, color: primary, lineHeight: 1.1, fontFamily: "'Arial Black'" }}>{aw}</p>
          </div>
          <div style={{ textAlign: "center", width: 130 }}>
            <TeamAvatar name={match?.away_team_name} size={72} color={primary} />
            <p style={{ fontSize: 16, marginTop: 10, fontStyle: "italic" }}>{match?.away_team_name}</p>
          </div>
        </div>
      </div>
      <div style={{ padding: "16px 28px", borderTop: `1px solid ${primary}33`, display: "flex", justifyContent: "space-between", position: "relative" }}>
        <span style={{ fontSize: 10, letterSpacing: 2, color: "rgba(255,255,255,0.4)" }}>{match?.round_name || "FULL TIME"}</span>
        <span style={{ fontSize: 10, letterSpacing: 3, color: primary, fontFamily: "'Arial Black'" }}>SKOR.AFRICA</span>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TOURNAMENT TEMPLATES (5)
// ══════════════════════════════════════════════════════════════════════════════

function TournamentT1({ tournament, palette }) {
  const { bg, primary } = palette;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: "#fff", borderRadius: 20, overflow: "hidden", position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 32 }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `radial-gradient(circle at 30% 70%, ${primary}20 0%, transparent 60%), radial-gradient(circle at 80% 20%, ${primary}15 0%, transparent 40%)` }} />
      <div style={{ position: "relative" }}>
        <p style={{ fontSize: 10, letterSpacing: 5, color: primary }}>SKÔR AFRICA PRESENTS</p>
      </div>
      <div style={{ position: "relative", textAlign: "center" }}>
        <p style={{ fontSize: 56, lineHeight: 1.05, letterSpacing: 2 }}>{tournament?.name}</p>
        <div style={{ width: 60, height: 3, background: primary, margin: "16px auto" }} />
        <p style={{ fontSize: 16, color: "rgba(255,255,255,0.6)" }}>{tournament?.sport} • {tournament?.tournament_type?.replace("_", " + ")}</p>
        {(tournament?.location_city || tournament?.location_state) && (
          <p style={{ fontSize: 14, color: primary, marginTop: 8 }}>{[tournament.location_city, tournament.location_state].filter(Boolean).join(", ")}</p>
        )}
      </div>
      <div style={{ position: "relative", display: "flex", justifyContent: "space-between", borderTop: `1px solid ${primary}33`, paddingTop: 14 }}>
        <span style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>JOIN THE COMPETITION</span>
        <span style={{ fontSize: 11, color: primary }}>SKOR.AFRICA</span>
      </div>
    </div>
  );
}

function TournamentT2({ tournament, palette }) {
  const { primary } = palette;
  return (
    <div style={{ background: primary, width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", color: "#000", borderRadius: 20, overflow: "hidden", position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 32 }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `repeating-linear-gradient(45deg, rgba(0,0,0,0.06) 0, rgba(0,0,0,0.06) 2px, transparent 0, transparent 50%)`, backgroundSize: "20px 20px" }} />
      <div style={{ position: "relative", display: "flex", justifyContent: "space-between" }}>
        <p style={{ fontSize: 10, letterSpacing: 4 }}>NOW RECRUITING</p>
        <p style={{ fontSize: 10, letterSpacing: 2, opacity: 0.6 }}>SKÔR AFRICA</p>
      </div>
      <div style={{ position: "relative" }}>
        <p style={{ fontSize: 11, letterSpacing: 3, marginBottom: 12, opacity: 0.6 }}>PRESENTING</p>
        <p style={{ fontSize: 54, lineHeight: 1.05 }}>{tournament?.name}</p>
      </div>
      <div style={{ position: "relative" }}>
        <div style={{ background: "#000", color: primary, padding: "12px 20px", borderRadius: 10, display: "inline-block", marginBottom: 16 }}>
          <p style={{ fontSize: 14 }}>{tournament?.sport} • {tournament?.location_city || "Nigeria"}</p>
        </div>
        <p style={{ fontSize: 10, letterSpacing: 4, opacity: 0.5 }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function TournamentT3({ tournament, palette }) {
  const { bg, primary } = palette;
  return (
    <div style={{ background: "#fff", width: "100%", aspectRatio: "1", fontFamily: "'Georgia', serif", borderRadius: 20, overflow: "hidden" }}>
      <div style={{ background: "#111", height: "45%", position: "relative", display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "0 28px 20px" }}>
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(135deg, ${primary}44 0%, transparent 70%)` }} />
        <p style={{ fontSize: 10, letterSpacing: 5, color: primary, position: "relative" }}>OFFICIAL ANNOUNCEMENT</p>
        <p style={{ fontSize: 34, color: "#fff", lineHeight: 1.1, fontFamily: "'Arial Black'", position: "relative", marginTop: 6 }}>{tournament?.name}</p>
      </div>
      <div style={{ padding: "24px 28px", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {[tournament?.sport, tournament?.tournament_type?.replace("_", " + "), tournament?.location_city].filter(Boolean).map(tag => (
            <span key={tag} style={{ background: "#f5f5f5", padding: "4px 12px", borderRadius: 20, fontSize: 12, color: "#111", fontFamily: "'Arial Black'" }}>{tag}</span>
          ))}
        </div>
        {tournament?.registration_fee > 0 && (
          <p style={{ fontSize: 14, color: "#444" }}>Registration Fee: <strong style={{ color: "#111" }}>₦{tournament.registration_fee?.toLocaleString()}</strong></p>
        )}
        {tournament?.max_teams && (
          <p style={{ fontSize: 14, color: "#444" }}>Max Teams: <strong style={{ color: "#111" }}>{tournament.max_teams}</strong></p>
        )}
        <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 12, borderTop: "1px solid #eee" }}>
          <span style={{ fontSize: 10, letterSpacing: 3, color: "#999" }}>POWERED BY</span>
          <span style={{ fontSize: 14, fontWeight: 900, color: "#111", fontFamily: "'Arial Black'" }}>SKÔR AFRICA</span>
        </div>
      </div>
    </div>
  );
}

function TournamentT4({ tournament, palette }) {
  const { bg, primary } = palette;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: "#fff", borderRadius: 20, overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: "50%", background: primary }} />
      <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: 120, height: 120, background: bg, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", border: `4px solid ${bg}`, zIndex: 2 }}>
        <p style={{ fontSize: 52, lineHeight: 1 }}>🏆</p>
      </div>
      <div style={{ position: "relative", zIndex: 1, height: "50%", display: "flex", flexDirection: "column", justifyContent: "flex-start", padding: "24px 28px" }}>
        <p style={{ fontSize: 11, color: "#000", letterSpacing: 4, opacity: 0.7 }}>SKÔR AFRICA</p>
        <p style={{ fontSize: 34, color: "#000", marginTop: "auto", lineHeight: 1.05 }}>{tournament?.name}</p>
      </div>
      <div style={{ position: "relative", zIndex: 1, height: "50%", display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "0 28px 24px", paddingTop: 72 }}>
        <p style={{ fontSize: 14, color: primary }}>{tournament?.sport} • {tournament?.location_city || "Nigeria"}</p>
        <p style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginTop: 8, letterSpacing: 3 }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function TournamentT5({ tournament, palette }) {
  const { bg, primary } = palette;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Georgia', serif", color: "#fff", borderRadius: 20, overflow: "hidden", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ position: "absolute", inset: 6, border: `2px solid ${primary}33`, borderRadius: 16, pointerEvents: "none" }} />
      <div style={{ position: "absolute", inset: 12, border: `1px solid ${primary}18`, borderRadius: 12, pointerEvents: "none" }} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 40, textAlign: "center", position: "relative" }}>
        <div style={{ width: 56, height: 4, background: primary, marginBottom: 20 }} />
        <p style={{ fontSize: 10, letterSpacing: 6, color: primary, fontFamily: "'Arial Black'", marginBottom: 16 }}>TOURNAMENT</p>
        <p style={{ fontSize: 48, lineHeight: 1.05, fontStyle: "italic" }}>{tournament?.name}</p>
        <div style={{ width: 56, height: 4, background: primary, margin: "20px auto" }} />
        <p style={{ fontSize: 14, color: "rgba(255,255,255,0.6)" }}>{tournament?.sport}</p>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginTop: 6 }}>{[tournament?.location_city, tournament?.location_state].filter(Boolean).join(", ") || "Nigeria"}</p>
        {tournament?.max_teams && <p style={{ fontSize: 13, color: primary, marginTop: 10 }}>{tournament.max_teams} Teams Maximum</p>}
      </div>
      <div style={{ padding: "14px 28px", display: "flex", justifyContent: "space-between", borderTop: `1px solid ${primary}22`, position: "relative" }}>
        <span style={{ fontSize: 10, letterSpacing: 3, color: "rgba(255,255,255,0.3)" }}>JOIN NOW</span>
        <span style={{ fontSize: 10, letterSpacing: 3, color: primary, fontFamily: "'Arial Black'" }}>SKOR.AFRICA</span>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TEAM STATS TEMPLATES (5)
// ══════════════════════════════════════════════════════════════════════════════

function TeamStatsT1({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const team = match?.home_team_name || "Team";
  const stats = [
    { label: "MATCHES", value: match?.played || "—" },
    { label: "WINS", value: match?.won || "—" },
    { label: "DRAWS", value: match?.drawn || "—" },
    { label: "LOSSES", value: match?.lost || "—" },
    { label: "GOALS", value: match?.goals_for || "—" },
    { label: "POINTS", value: match?.points || "—" },
  ];
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", color: "#fff", borderRadius: 20, overflow: "hidden", padding: 28, display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <p style={{ fontSize: 10, letterSpacing: 4, color: primary }}>TEAM STATS</p>
          <p style={{ fontSize: 28, marginTop: 4 }}>{team}</p>
          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginTop: 2 }}>{tournament?.name}</p>
        </div>
        <TeamAvatar name={team} size={60} color={primary} />
      </div>
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        {stats.map(({ label, value }) => (
          <div key={label} style={{ background: "rgba(255,255,255,0.05)", borderRadius: 10, padding: "12px 8px", textAlign: "center", border: `1px solid rgba(255,255,255,0.06)` }}>
            <p style={{ fontSize: 32, color: primary, lineHeight: 1 }}>{value}</p>
            <p style={{ fontSize: 9, color: "rgba(255,255,255,0.4)", letterSpacing: 2, marginTop: 4 }}>{label}</p>
          </div>
        ))}
      </div>
      <p style={{ textAlign: "right", fontSize: 10, color: "rgba(255,255,255,0.3)", letterSpacing: 3 }}>SKOR.AFRICA</p>
    </div>
  );
}

function TeamStatsT2({ tournament, match, palette }) {
  const { primary } = palette;
  const team = match?.home_team_name || "Team";
  const stats = [
    { label: "Played", value: match?.played ?? "—", sub: "matches" },
    { label: "Won", value: match?.won ?? "—", sub: "victories" },
    { label: "Goals", value: match?.goals_for ?? "—", sub: "scored" },
    { label: "Points", value: match?.points ?? "—", sub: "total" },
  ];
  return (
    <div style={{ background: "#fff", width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", borderRadius: 20, overflow: "hidden" }}>
      <div style={{ background: "#111", padding: "18px 24px", display: "flex", alignItems: "center", gap: 14 }}>
        <TeamAvatar name={team} size={52} color={primary} />
        <div>
          <p style={{ fontSize: 10, letterSpacing: 3, color: primary }}>TEAM PERFORMANCE</p>
          <p style={{ fontSize: 22, color: "#fff" }}>{team}</p>
        </div>
      </div>
      <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 10 }}>
        <p style={{ fontSize: 11, color: "#999", letterSpacing: 2, marginBottom: 4 }}>{tournament?.name?.toUpperCase()}</p>
        {stats.map(({ label, value, sub }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#f8f8f8", borderRadius: 10, padding: "12px 16px" }}>
            <p style={{ fontSize: 15, color: "#111" }}>{label} <span style={{ fontSize: 11, color: "#999" }}>{sub}</span></p>
            <p style={{ fontSize: 32, color: "#111", lineHeight: 1 }}>{value}</p>
          </div>
        ))}
        <p style={{ textAlign: "right", fontSize: 10, letterSpacing: 3, color: "#ccc", marginTop: 4 }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function TeamStatsT3({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const team = match?.home_team_name || "Team";
  const gf = match?.goals_for || 0;
  const ga = match?.goals_against || 0;
  const gd = gf - ga;
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: "#fff", borderRadius: 20, overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, background: primary }} />
      <div style={{ padding: 28, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <p style={{ fontSize: 10, letterSpacing: 5, color: primary }}>TEAM PROFILE</p>
          <p style={{ fontSize: 36, marginTop: 6 }}>{team}</p>
          <p style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>{tournament?.name}</p>
        </div>
        <div style={{ display: "flex", gap: 0, borderTop: `1px solid ${primary}44` }}>
          {[
            { v: match?.played ?? "—", l: "P" },
            { v: match?.won ?? "—", l: "W" },
            { v: match?.drawn ?? "—", l: "D" },
            { v: match?.lost ?? "—", l: "L" },
            { v: gd >= 0 ? `+${gd}` : gd, l: "GD" },
            { v: match?.points ?? "—", l: "PTS", highlight: true },
          ].map(({ v, l, highlight }, i) => (
            <div key={l} style={{ flex: 1, borderRight: i < 5 ? `1px solid ${primary}22` : "none", textAlign: "center", padding: "14px 4px" }}>
              <p style={{ fontSize: 28, color: highlight ? primary : "#fff", lineHeight: 1 }}>{v}</p>
              <p style={{ fontSize: 9, color: "rgba(255,255,255,0.4)", letterSpacing: 2, marginTop: 4 }}>{l}</p>
            </div>
          ))}
        </div>
        <p style={{ fontSize: 10, letterSpacing: 4, color: "rgba(255,255,255,0.2)" }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function TeamStatsT4({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const team = match?.home_team_name || "Team";
  const pts = match?.points || 0;
  const pld = match?.played || 1;
  const ppm = (pts / pld).toFixed(1);
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Georgia', serif", color: "#fff", borderRadius: 20, overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(135deg, ${primary}22 0%, transparent 50%)` }} />
      <div style={{ position: "relative", padding: 28, height: "100%", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 20 }}>
          <TeamAvatar name={team} size={64} color={primary} />
          <div>
            <p style={{ fontSize: 10, color: primary, letterSpacing: 4, fontFamily: "'Arial Black'" }}>TEAM STATS</p>
            <p style={{ fontSize: 28, fontStyle: "italic" }}>{team}</p>
          </div>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            { label: "Points per game", value: ppm, highlight: true },
            { label: "Goals scored", value: match?.goals_for ?? "—" },
            { label: "Goals conceded", value: match?.goals_against ?? "—" },
            { label: "Clean sheets", value: "—" },
          ].map(({ label, value, highlight }) => (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "rgba(255,255,255,0.04)", borderRadius: 8, borderLeft: highlight ? `3px solid ${primary}` : "3px solid transparent" }}>
              <p style={{ fontSize: 14, color: "rgba(255,255,255,0.7)" }}>{label}</p>
              <p style={{ fontSize: 24, color: highlight ? primary : "#fff", fontFamily: "'Arial Black'" }}>{value}</p>
            </div>
          ))}
        </div>
        <p style={{ fontSize: 10, letterSpacing: 3, color: "rgba(255,255,255,0.2)", marginTop: 12, textAlign: "right" }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function TeamStatsT5({ tournament, match, palette }) {
  const { primary } = palette;
  const team = match?.home_team_name || "Team";
  const won = match?.won || 0;
  const drawn = match?.drawn || 0;
  const lost = match?.lost || 0;
  const total = won + drawn + lost || 1;
  const winPct = Math.round((won / total) * 100);
  return (
    <div style={{ background: "#fff", width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", borderRadius: 20, overflow: "hidden" }}>
      <div style={{ background: primary, padding: "14px 24px" }}>
        <p style={{ fontSize: 13, fontWeight: 900, color: "#000", letterSpacing: 2 }}>TEAM PERFORMANCE</p>
      </div>
      <div style={{ padding: "20px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 20 }}>
          <TeamAvatar name={team} size={56} color="#111" />
          <div>
            <p style={{ fontSize: 22, color: "#111" }}>{team}</p>
            <p style={{ fontSize: 11, color: "#999" }}>{tournament?.name}</p>
          </div>
        </div>
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: "#666" }}>WIN RATE</span>
            <span style={{ fontSize: 11, fontWeight: 900, color: "#111" }}>{winPct}%</span>
          </div>
          <div style={{ height: 8, background: "#f0f0f0", borderRadius: 4, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${winPct}%`, background: "#111", borderRadius: 4 }} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          {[{ l: "WINS", v: won, accent: true }, { l: "DRAWS", v: drawn }, { l: "LOSSES", v: lost }].map(({ l, v, accent }) => (
            <div key={l} style={{ textAlign: "center", background: accent ? "#111" : "#f8f8f8", borderRadius: 10, padding: "12px 0" }}>
              <p style={{ fontSize: 28, color: accent ? primary : "#111" }}>{v}</p>
              <p style={{ fontSize: 9, color: accent ? primary : "#999", letterSpacing: 2 }}>{l}</p>
            </div>
          ))}
        </div>
        <p style={{ textAlign: "right", fontSize: 10, letterSpacing: 3, color: "#ccc", marginTop: 14 }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MATCH STATS TEMPLATES (5) — uses MatchEvent data
// ══════════════════════════════════════════════════════════════════════════════

function MatchStatsT1({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  const events = match?.events || [];
  const homeGoalScorers = events.filter(e => (e.event_type === "goal" || e.event_type === "penalty_goal") && e.team_id === match?.home_team_id);
  const awayGoalScorers = events.filter(e => (e.event_type === "goal" || e.event_type === "penalty_goal") && e.team_id === match?.away_team_id);
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: "#fff", borderRadius: 20, overflow: "hidden", padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontSize: 10, letterSpacing: 4, color: primary }}>MATCH STATS</span>
        <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{tournament?.name}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 0", borderTop: `1px solid ${primary}33`, borderBottom: `1px solid ${primary}33` }}>
        <div style={{ textAlign: "center", flex: 1 }}>
          <TeamAvatar name={match?.home_team_name} size={52} color={primary} />
          <p style={{ fontSize: 16, marginTop: 6 }}>{match?.home_team_name}</p>
        </div>
        <div style={{ textAlign: "center", padding: "0 16px" }}>
          <p style={{ fontSize: 56, color: primary, lineHeight: 1 }}>{hw}<span style={{ fontSize: 28, color: "rgba(255,255,255,0.3)" }}>–</span>{aw}</p>
          <p style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", letterSpacing: 2 }}>FULL TIME</p>
        </div>
        <div style={{ textAlign: "center", flex: 1 }}>
          <TeamAvatar name={match?.away_team_name} size={52} color={primary} />
          <p style={{ fontSize: 16, marginTop: 6 }}>{match?.away_team_name}</p>
        </div>
      </div>
      <div style={{ flex: 1 }}>
        <p style={{ fontSize: 10, letterSpacing: 3, color: primary, marginBottom: 8 }}>GOAL SCORERS</p>
        {homeGoalScorers.length === 0 && awayGoalScorers.length === 0 ? (
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.3)", fontFamily: "sans-serif" }}>No scorers recorded</p>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", gap: 16 }}>
            <div style={{ flex: 1 }}>
              {homeGoalScorers.map((e, i) => <p key={i} style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", fontFamily: "sans-serif", marginBottom: 4 }}>⚽ {e.player_name} {e.minute}'</p>)}
            </div>
            <div style={{ flex: 1, textAlign: "right" }}>
              {awayGoalScorers.map((e, i) => <p key={i} style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", fontFamily: "sans-serif", marginBottom: 4 }}>{e.player_name} {e.minute}' ⚽</p>)}
            </div>
          </div>
        )}
      </div>
      <p style={{ textAlign: "right", fontSize: 10, color: "rgba(255,255,255,0.2)", letterSpacing: 3 }}>SKOR.AFRICA</p>
    </div>
  );
}

function MatchStatsT2({ tournament, match, palette }) {
  const { primary } = palette;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  const events = match?.events || [];
  const yellows = events.filter(e => e.event_type === "yellow_card");
  const reds = events.filter(e => e.event_type === "red_card");
  const motm = match?.man_of_match_name;
  return (
    <div style={{ background: "#fff", width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", borderRadius: 20, overflow: "hidden" }}>
      <div style={{ background: primary, padding: "12px 24px", display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontSize: 11, color: "#000", letterSpacing: 2 }}>MATCH REPORT</span>
        <span style={{ fontSize: 11, color: "rgba(0,0,0,0.5)" }}>{tournament?.name}</span>
      </div>
      <div style={{ padding: "16px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div style={{ flex: 1, textAlign: "center" }}>
            <TeamAvatar name={match?.home_team_name} size={48} color="#111" />
            <p style={{ fontSize: 14, color: "#111", marginTop: 6 }}>{match?.home_team_name}</p>
          </div>
          <div style={{ background: "#111", borderRadius: 10, padding: "8px 18px", textAlign: "center" }}>
            <p style={{ fontSize: 42, color: primary, lineHeight: 1 }}>{hw} – {aw}</p>
            <p style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", letterSpacing: 2 }}>FT</p>
          </div>
          <div style={{ flex: 1, textAlign: "center" }}>
            <TeamAvatar name={match?.away_team_name} size={48} color="#111" />
            <p style={{ fontSize: 14, color: "#111", marginTop: 6 }}>{match?.away_team_name}</p>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {[
            { label: "Yellow Cards", value: yellows.length, icon: "🟨" },
            { label: "Red Cards", value: reds.length, icon: "🟥" },
            { label: "Round", value: match?.round_name || "—", icon: "📋" },
            { label: "Man of Match", value: motm || "—", icon: "⭐" },
          ].map(({ label, value, icon }) => (
            <div key={label} style={{ background: "#f8f8f8", borderRadius: 10, padding: "10px 14px" }}>
              <p style={{ fontSize: 18 }}>{icon}</p>
              <p style={{ fontSize: 16, color: "#111", marginTop: 4 }}>{value}</p>
              <p style={{ fontSize: 10, color: "#999" }}>{label}</p>
            </div>
          ))}
        </div>
        <p style={{ textAlign: "right", fontSize: 10, letterSpacing: 3, color: "#ccc", marginTop: 12 }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function MatchStatsT3({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const events = match?.events || [];
  const allGoals = events.filter(e => ["goal", "penalty_goal"].includes(e.event_type));
  const allCards = events.filter(e => ["yellow_card", "red_card"].includes(e.event_type));
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Bebas Neue', 'Arial Black', sans-serif", color: "#fff", borderRadius: 20, overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, background: `${primary}22` }} />
      <div style={{ padding: 24, height: "100%", display: "flex", flexDirection: "column" }}>
        <div style={{ textAlign: "center", marginBottom: 14 }}>
          <p style={{ fontSize: 10, letterSpacing: 5, color: primary }}>LIVE STATS</p>
          <p style={{ fontSize: 18, marginTop: 4 }}>{match?.home_team_name} vs {match?.away_team_name}</p>
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 0, marginBottom: 16 }}>
          <div style={{ textAlign: "center", padding: "0 28px", borderRight: `1px solid ${primary}33` }}>
            <p style={{ fontSize: 64, color: primary, lineHeight: 1 }}>{match?.home_score ?? 0}</p>
            <p style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", letterSpacing: 2 }}>HOME</p>
          </div>
          <div style={{ textAlign: "center", padding: "0 28px" }}>
            <p style={{ fontSize: 64, color: primary, lineHeight: 1 }}>{match?.away_score ?? 0}</p>
            <p style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", letterSpacing: 2 }}>AWAY</p>
          </div>
        </div>
        <div style={{ flex: 1, overflowY: "hidden" }}>
          <p style={{ fontSize: 10, letterSpacing: 4, color: primary, marginBottom: 8 }}>TIMELINE</p>
          {[...allGoals, ...allCards].sort((a, b) => (a.minute || 0) - (b.minute || 0)).slice(0, 5).map((e, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", minWidth: 28 }}>{e.minute}'</span>
              <span style={{ fontSize: 14 }}>{e.event_type === "goal" || e.event_type === "penalty_goal" ? "⚽" : e.event_type === "yellow_card" ? "🟨" : "🟥"}</span>
              <span style={{ fontSize: 13, fontFamily: "sans-serif", color: "rgba(255,255,255,0.8)" }}>{e.player_name || "Unknown"}</span>
            </div>
          ))}
          {allGoals.length === 0 && allCards.length === 0 && (
            <p style={{ fontSize: 12, color: "rgba(255,255,255,0.3)", fontFamily: "sans-serif" }}>No events recorded</p>
          )}
        </div>
        <p style={{ textAlign: "right", fontSize: 10, color: "rgba(255,255,255,0.2)", letterSpacing: 3 }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function MatchStatsT4({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const events = match?.events || [];
  const homeEvents = events.filter(e => e.team_id === match?.home_team_id);
  const awayEvents = events.filter(e => e.team_id === match?.away_team_id);
  const countType = (arr, types) => arr.filter(e => types.includes(e.event_type)).length;
  const rows = [
    { label: "Goals", home: countType(homeEvents, ["goal", "penalty_goal"]), away: countType(awayEvents, ["goal", "penalty_goal"]) },
    { label: "Assists", home: countType(homeEvents, ["assist"]), away: countType(awayEvents, ["assist"]) },
    { label: "Yellow Cards", home: countType(homeEvents, ["yellow_card"]), away: countType(awayEvents, ["yellow_card"]) },
    { label: "Red Cards", home: countType(homeEvents, ["red_card"]), away: countType(awayEvents, ["red_card"]) },
  ];
  return (
    <div style={{ background: "#fff", width: "100%", aspectRatio: "1", fontFamily: "'Arial Black', sans-serif", borderRadius: 20, overflow: "hidden" }}>
      <div style={{ background: "#111", height: "35%", position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(135deg, ${primary}44 0%, transparent 60%)` }} />
        <div style={{ position: "relative", textAlign: "center" }}>
          <p style={{ fontSize: 10, letterSpacing: 4, color: primary }}>HEAD TO HEAD</p>
          <p style={{ fontSize: 22, color: "#fff" }}>{match?.home_team_name} vs {match?.away_team_name}</p>
          <p style={{ fontSize: 48, color: primary, lineHeight: 1 }}>{match?.home_score ?? 0} – {match?.away_score ?? 0}</p>
        </div>
      </div>
      <div style={{ padding: "16px 24px" }}>
        {rows.map(({ label, home, away }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", marginBottom: 10 }}>
            <p style={{ fontSize: 22, color: "#111", minWidth: 30 }}>{home}</p>
            <div style={{ flex: 1, textAlign: "center" }}>
              <p style={{ fontSize: 11, color: "#999" }}>{label}</p>
            </div>
            <p style={{ fontSize: 22, color: "#111", minWidth: 30, textAlign: "right" }}>{away}</p>
          </div>
        ))}
        <p style={{ textAlign: "right", fontSize: 10, letterSpacing: 3, color: "#ccc", marginTop: 8 }}>SKOR.AFRICA</p>
      </div>
    </div>
  );
}

function MatchStatsT5({ tournament, match, palette }) {
  const { bg, primary } = palette;
  const events = match?.events || [];
  const motm = match?.man_of_match_name;
  const goals = events.filter(e => ["goal", "penalty_goal"].includes(e.event_type));
  return (
    <div style={{ background: bg, width: "100%", aspectRatio: "1", fontFamily: "'Georgia', serif", color: "#fff", borderRadius: 20, overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: `repeating-linear-gradient(0deg, ${primary}05 0, ${primary}05 1px, transparent 0, transparent 50px)`, pointerEvents: "none" }} />
      <div style={{ position: "relative", padding: 28, height: "100%", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
          <p style={{ fontSize: 10, letterSpacing: 5, color: primary, fontFamily: "'Arial Black'" }}>MATCH REPORT</p>
          <p style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{tournament?.name}</p>
        </div>
        <div style={{ textAlign: "center", marginBottom: 16 }}>
          <p style={{ fontSize: 52, color: primary, lineHeight: 1, fontFamily: "'Arial Black'" }}>{match?.home_score ?? 0} – {match?.away_score ?? 0}</p>
          <p style={{ fontSize: 14, color: "rgba(255,255,255,0.6)", fontStyle: "italic" }}>{match?.home_team_name} vs {match?.away_team_name}</p>
        </div>
        {motm && (
          <div style={{ background: `${primary}18`, border: `1px solid ${primary}44`, borderRadius: 10, padding: "10px 16px", marginBottom: 12, textAlign: "center" }}>
            <p style={{ fontSize: 10, color: primary, letterSpacing: 3, fontFamily: "'Arial Black'" }}>MAN OF THE MATCH</p>
            <p style={{ fontSize: 18, fontStyle: "italic", marginTop: 4 }}>{motm}</p>
          </div>
        )}
        <div>
          {goals.slice(0, 4).map((e, i) => (
            <p key={i} style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", marginBottom: 4 }}>⚽ {e.player_name || "Unknown"} {e.minute ? `${e.minute}'` : ""}</p>
          ))}
        </div>
        <div style={{ marginTop: "auto", borderTop: `1px solid ${primary}33`, paddingTop: 12 }}>
          <p style={{ textAlign: "right", fontSize: 10, letterSpacing: 3, color: "rgba(255,255,255,0.2)", fontFamily: "'Arial Black'" }}>SKOR.AFRICA</p>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TEMPLATE REGISTRY
// ══════════════════════════════════════════════════════════════════════════════

const CATEGORIES = [
  {
    id: "fixture", label: "Fixture", emoji: "📅",
    templates: [
      { id: 0, name: "Stadium Floodlight", Component: FixtureCinema },
      { id: 1, name: "Bold Matchday",      Component: FixtureBoldCinema },
      { id: 2, name: "Dark VS",            Component: FixtureT1 },
      { id: 3, name: "Block Announce",     Component: FixtureT2 },
      { id: 4, name: "Split Center",       Component: FixtureT3 },
      { id: 5, name: "Editorial",          Component: FixtureT4 },
    ],
  },
  {
    id: "result", label: "Result", emoji: "🏁",
    templates: [
      { id: 0, name: "Cinema Full Time",   Component: ResultCinema },
      { id: 1, name: "Full Time",          Component: ResultT1 },
      { id: 2, name: "Winner Card",        Component: ResultT2 },
      { id: 3, name: "Split Score",        Component: ResultT3 },
      { id: 4, name: "Light Report",       Component: ResultT4 },
      { id: 5, name: "Classic Serif",      Component: ResultT5 },
    ],
  },
  {
    id: "tournament", label: "Tournament", emoji: "🏆",
    templates: [
      { id: 0, name: "Stadium Epic",       Component: TournamentCinema },
      { id: 1, name: "Neon Header",        Component: TournamentT1 },
      { id: 2, name: "Brand Block",        Component: TournamentT2 },
      { id: 3, name: "Light Info",         Component: TournamentT3 },
      { id: 4, name: "Split Circle",       Component: TournamentT4 },
      { id: 5, name: "Classic Frame",      Component: TournamentT5 },
    ],
  },
  {
    id: "teamstats", label: "Team Stats", emoji: "📊",
    templates: [
      { id: 0, name: "Stats Cinema",       Component: TeamStatsCinema },
      { id: 1, name: "Grid Stats",         Component: TeamStatsT1 },
      { id: 2, name: "List Report",        Component: TeamStatsT2 },
      { id: 3, name: "Row Stats",          Component: TeamStatsT3 },
      { id: 4, name: "PPG Focus",          Component: TeamStatsT4 },
      { id: 5, name: "Win Rate",           Component: TeamStatsT5 },
    ],
  },
  {
    id: "matchstats", label: "Match Stats", emoji: "📋",
    templates: [
      { id: 0, name: "Match Cinema",       Component: MatchStatsCinema },
      { id: 1, name: "Scorers List",       Component: MatchStatsT1 },
      { id: 2, name: "Report Card",        Component: MatchStatsT2 },
      { id: 3, name: "Timeline",           Component: MatchStatsT3 },
      { id: 4, name: "Head to Head",       Component: MatchStatsT4 },
      { id: 5, name: "MOTM Focus",         Component: MatchStatsT5 },
    ],
  },
];

// ══════════════════════════════════════════════════════════════════════════════
// MAIN TEMPLATE STUDIO
// ══════════════════════════════════════════════════════════════════════════════

export default function TemplateStudio({ tournament, matches = [], standings = [], isPublic = false, initialCategory = "fixture" }) {
  const [categoryId, setCategoryId] = useState(initialCategory);
  const [templateIdx, setTemplateIdx] = useState(0);
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [useCompetitionBrand, setUseCompetitionBrand] = useState(true);
  const [customPrimary, setCustomPrimary] = useState(tournament?.primary_color || "#BFFE00");
  const [selectedMatchId, setSelectedMatchId] = useState(matches[0]?.id || null);
  const [downloading, setDownloading] = useState(false);
  const cardRef = useRef(null);

  const category = CATEGORIES.find(c => c.id === categoryId);
  const template = category.templates[templateIdx];
  const palette = useCompetitionBrand ? { name: "Competition Brand", bg: tournament?.secondary_color || "#050505", primary: customPrimary || tournament?.primary_color || "#BFFE00", accent: tournament?.accent_color || "#1a1a00", text: "#ffffff" } : PALETTES[paletteIdx];
  const match = matches.find(m => m.id === selectedMatchId);

  // For team stats, enrich match with standing data
  const enrichedMatch = match ? {
    ...match,
    ...(standings.find(s => s.team_id === match.home_team_id) || {}),
  } : null;

  const needsMatch = categoryId !== "tournament";

  useEffect(() => { if (initialCategory && CATEGORIES.some(c=>c.id===initialCategory)) { setCategoryId(initialCategory); setTemplateIdx(0); } }, [initialCategory]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await captureAndDownload(cardRef, `skor-${categoryId}-${template.name.toLowerCase().replace(/\s/g, "-")}.png`);
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = () => captureAndShare(cardRef, `${tournament?.name} — ${template.name}`);

  const randomise = () => {
    setPaletteIdx(Math.floor(Math.random() * PALETTES.length));
    setTemplateIdx(Math.floor(Math.random() * category.templates.length));
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

      {/* Category tabs */}
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
        {CATEGORIES.map(c => (
          <button key={c.id} onClick={() => { setCategoryId(c.id); setTemplateIdx(0); }}
            style={{ flexShrink: 0, padding: "7px 16px", borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: "pointer", border: "none",
              background: categoryId === c.id ? "#BFFE00" : "rgba(255,255,255,0.08)",
              color: categoryId === c.id ? "#000" : "rgba(255,255,255,0.6)" }}>
            {c.emoji} {c.label}
          </button>
        ))}
      </div>

      {/* Controls row */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", background: "rgba(255,255,255,0.04)", borderRadius: 14, padding: "14px 16px", border: "1px solid rgba(255,255,255,0.08)" }}>

        {/* Template picker */}
        <div>
          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginBottom: 6, letterSpacing: 2 }}>PRO DESIGN SYSTEM</p>
          <div style={{ display: "flex", gap: 4 }}>
            {category.templates.map((t, i) => (
              <button key={t.id} onClick={() => setTemplateIdx(i)}
                style={{ padding: "5px 12px", borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: "pointer", border: "none",
                  background: templateIdx === i ? "#BFFE00" : "rgba(255,255,255,0.08)",
                  color: templateIdx === i ? "#000" : "rgba(255,255,255,0.6)" }}>
                {t.name}
              </button>
            ))}
          </div>
          <p style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginTop: 4 }}>{template.name}</p>
        </div>

        {/* Colour palette */}
        <div>
          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginBottom: 6, letterSpacing: 2 }}>COLOUR</p>
          <div style={{ display: "flex", gap: 4 }}>
            {PALETTES.map((p, i) => (
              <button key={p.name} onClick={() => setPaletteIdx(i)} title={p.name}
                style={{ width: 28, height: 28, borderRadius: "50%", background: p.primary, cursor: "pointer",
                  border: paletteIdx === i ? "3px solid #fff" : "3px solid transparent",
                  outline: paletteIdx === i ? "1px solid rgba(255,255,255,0.5)" : "none" }} />
            ))}
          </div>
          <p style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginTop: 4 }}>{palette.name}</p>
        </div>

        {/* Brand controls */}
        <div>
          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginBottom: 6, letterSpacing: 2 }}>BRAND KIT</p>
          <div style={{ display:"flex", gap:6, alignItems:"center" }}>
            <button onClick={()=>setUseCompetitionBrand(!useCompetitionBrand)} style={{padding:"6px 10px",borderRadius:8,fontSize:10,fontWeight:800,cursor:"pointer",border:"1px solid rgba(191,254,0,.25)",background:useCompetitionBrand?"#BFFE00":"rgba(255,255,255,.07)",color:useCompetitionBrand?"#000":"#fff"}}>{useCompetitionBrand?'Competition brand':'Preset palette'}</button>
            {useCompetitionBrand&&<input type="color" value={customPrimary} onChange={e=>setCustomPrimary(e.target.value)} title="Accent colour" style={{width:30,height:30,border:0,borderRadius:8,background:"transparent",cursor:"pointer"}}/>}
          </div>
          <p style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginTop: 4 }}>Use event colours or switch to creative presets.</p>
        </div>

        {/* Match picker */}
        {needsMatch && matches.length > 0 && (
          <div style={{ flex: 1, minWidth: 160 }}>
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginBottom: 6, letterSpacing: 2 }}>MATCH</p>
            <select value={selectedMatchId || ""} onChange={e => setSelectedMatchId(e.target.value)}
              style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.1)", color: "#fff", borderRadius: 8, padding: "6px 10px", fontSize: 12, width: "100%" }}>
              {matches.map(m => (
                <option key={m.id} value={m.id} style={{ background: "#111" }}>
                  {m.home_team_name} vs {m.away_team_name} {m.status === "Completed" ? `(${m.home_score}-${m.away_score})` : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Action buttons */}
        <div style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
          <button onClick={randomise} style={{ padding: "7px 14px", borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: "pointer", background: "rgba(255,255,255,0.08)", color: "#fff", border: "none", display: "flex", alignItems: "center", gap: 6 }}>
            🎲 Random
          </button>
          <button onClick={handleShare} style={{ padding: "7px 14px", borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: "pointer", background: "rgba(255,255,255,0.08)", color: "#fff", border: "none", display: "flex", alignItems: "center", gap: 6 }}>
            📤 Share
          </button>
          <button onClick={handleDownload} disabled={downloading} style={{ padding: "7px 18px", borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: "pointer", background: "#BFFE00", color: "#000", border: "none", display: "flex", alignItems: "center", gap: 6, opacity: downloading ? 0.7 : 1 }}>
            ⬇ {downloading ? "Saving..." : "Download"}
          </button>
        </div>
      </div>

      {/* Template navigator */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button onClick={() => setTemplateIdx((templateIdx - 1 + 6) % 6)} style={{ width: 36, height: 36, borderRadius: "50%", background: "rgba(255,255,255,0.08)", border: "none", color: "#fff", cursor: "pointer", fontSize: 18 }}>‹</button>
        <p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", flex: 1, textAlign: "center" }}>Professional layout {templateIdx + 1} of {category.templates.length} — {template.name}</p>
        <button onClick={() => setTemplateIdx((templateIdx + 1) % 6)} style={{ width: 36, height: 36, borderRadius: "50%", background: "rgba(255,255,255,0.08)", border: "none", color: "#fff", cursor: "pointer", fontSize: 18 }}>›</button>
      </div>

      {/* Preview */}
      <div style={{ background: "rgba(255,255,255,0.03)", borderRadius: 16, padding: "32px 16px", display: "flex", justifyContent: "center", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div ref={cardRef} style={{ width: "100%", maxWidth: 480 }}>
          <template.Component
            tournament={tournament}
            match={enrichedMatch}
            palette={palette}
          />
        </div>
      </div>

      {/* All 5 thumbnails */}
      <div>
        <p style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", letterSpacing: 3, marginBottom: 10 }}>PROFESSIONAL COLLECTION</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 10 }}>
          {category.templates.map((t, i) => (
            <button key={t.id} onClick={() => setTemplateIdx(i)} style={{ background: "none", border: templateIdx === i ? "2px solid #BFFE00" : "2px solid transparent", borderRadius: 10, overflow: "hidden", cursor: "pointer", padding: 0 }}>
              <div style={{ transform: "scale(1)", transformOrigin: "top left", pointerEvents: "none" }}>
                <div style={{ transform: "scale(0.22)", transformOrigin: "top left", width: "454%", height: "454%" }}>
                  <t.Component tournament={tournament} match={enrichedMatch} palette={palette} />
                </div>
              </div>
              <p style={{ fontSize: 9, color: templateIdx === i ? "#BFFE00" : "rgba(255,255,255,0.4)", textAlign: "center", padding: "4px 0", background: "rgba(0,0,0,0.5)" }}>{t.name}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// INLINE GRAPHIC BUTTON — for use on fixture cards, match cards, etc.
// ══════════════════════════════════════════════════════════════════════════════

export function InlineGraphicButton({ tournament, match, type = "fixture", label = "🎨 Download Graphic" }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} style={{ fontSize: 11, padding: "5px 12px", borderRadius: 8, background: "rgba(191,254,0,0.12)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.3)", cursor: "pointer", fontWeight: 700 }}>
        {label}
      </button>
    );
  }
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 999, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "flex-end", overflowY: "auto" }}>
      <div style={{ width: "100%", maxHeight: "95vh", overflowY: "auto", background: "#0D1117", borderRadius: "20px 20px 0 0", padding: "20px 16px 40px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <p style={{ fontSize: 18, fontWeight: 700, color: "#fff" }}>🎨 Game Art</p>
          <button onClick={() => setOpen(false)} style={{ background: "rgba(255,255,255,0.08)", border: "none", color: "#fff", borderRadius: "50%", width: 32, height: 32, cursor: "pointer", fontSize: 16 }}>✕</button>
        </div>
        <TemplateStudio tournament={tournament} matches={match ? [match] : []} isPublic />
      </div>
    </div>
  );
}
