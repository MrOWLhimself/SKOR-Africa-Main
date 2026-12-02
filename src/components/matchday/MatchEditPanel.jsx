import React, { useState, useRef, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import VenueInput from "@/components/venues/VenueInput";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Settings, User, MapPin, FileText, ImageDown, Share2 } from "lucide-react";
import { toast } from "sonner";
import { requireRevenueFeature } from "@/lib/revenueControl";
import { assignCoreReferee } from "@/lib/coreMatchService";

// ─── HELPERS ──────────────────────────────────────────────────────────────────

const ini = (s) => s?.charAt(0)?.toUpperCase() || "?";
const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" }) : "Date TBD";

async function downloadCard(ref, filename) {
  if (!ref?.current) return;
  try {
    const html2canvas = (await import("@/lib/captureNode")).default;
    const canvas = await html2canvas(ref.current, {
      backgroundColor: "#000", scale: 2,
      useCORS: true, allowTaint: true, logging: false,
    });
    const a = document.createElement("a");
    a.download = filename + ".png";
    a.href = canvas.toDataURL("image/png");
    a.click();
  } catch { toast.error("Download failed — try again"); }
}

async function shareCard(ref, title) {
  if (!ref?.current) return;
  try {
    const html2canvas = (await import("@/lib/captureNode")).default;
    const canvas = await html2canvas(ref.current, {
      backgroundColor: "#000", scale: 2,
      useCORS: true, allowTaint: true, logging: false,
    });
    canvas.toBlob(async (blob) => {
      if (navigator.share && blob) {
        try {
          await navigator.share({ title, files: [new File([blob], `${title}.png`, { type: "image/png" })] });
          return;
        } catch (error) { console.warn('[SKOR recovery] src/components/matchday/MatchEditPanel.jsx', error); }
      }
      window.open(canvas.toDataURL("image/png"), "_blank");
    });
  } catch { toast.error("Share failed"); }
}

// ─── PALETTES ─────────────────────────────────────────────────────────────────

const PALETTES = [
  { name: "Neon Night",   bg: "#050810", primary: "#BFFE00" },
  { name: "Lagos Heat",   bg: "#1a0a00", primary: "#FF6B1A" },
  { name: "Ocean King",   bg: "#000d1a", primary: "#00C8FF" },
  { name: "Royal Purple", bg: "#0d0014", primary: "#C77DFF" },
  { name: "Pure Steel",   bg: "#0a0c10", primary: "#E8ECF0" },
];

// ─── SVG STADIUM BACKGROUND ───────────────────────────────────────────────────

function StadiumBg({ p }) {
  const id = p.replace("#", "s");
  return (
    <svg style={{ position:"absolute", inset:0, width:"100%", height:"100%", pointerEvents:"none" }}
      viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id={`FL${id}`} cx="25%" cy="0%" r="65%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18"/>
          <stop offset="100%" stopColor="#050810" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id={`FR${id}`} cx="75%" cy="0%" r="65%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.15"/>
          <stop offset="100%" stopColor="#050810" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id={`GR${id}`} cx="50%" cy="100%" r="65%">
          <stop offset="0%" stopColor="#1a4a1a" stopOpacity="0.9"/>
          <stop offset="100%" stopColor="#050810" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <rect width="400" height="400" fill="#050810"/>
      <rect width="400" height="400" fill={`url(#GR${id})`}/>
      <rect width="400" height="400" fill={`url(#FL${id})`}/>
      <rect width="400" height="400" fill={`url(#FR${id})`}/>
      <ellipse cx="200" cy="400" rx="300" ry="90" fill="#0d380d" opacity="0.55"/>
      <line x1="10"  y1="0" x2="145" y2="400" stroke="white" strokeWidth="0.3" opacity="0.04"/>
      <line x1="390" y1="0" x2="255" y2="400" stroke="white" strokeWidth="0.3" opacity="0.04"/>
      <line x1="60"  y1="0" x2="170" y2="400" stroke="white" strokeWidth="0.3" opacity="0.025"/>
      <line x1="340" y1="0" x2="230" y2="400" stroke="white" strokeWidth="0.3" opacity="0.025"/>
      <circle cx="85"  cy="14" r="5" fill="white" opacity="0.65"/>
      <line   x1="85"  y1="19" x2="85"  y2="55" stroke="white" strokeWidth="2.5" opacity="0.55"/>
      <circle cx="315" cy="14" r="5" fill="white" opacity="0.65"/>
      <line   x1="315" y1="19" x2="315" y2="55" stroke="white" strokeWidth="2.5" opacity="0.55"/>
      <rect x="0"   y="0" width="6"   height="400" fill={p} opacity="0.8"/>
      <rect x="394" y="0" width="6"   height="400" fill={p} opacity="0.8"/>
      <rect         y="394" width="400" height="6" fill={p}/>
    </svg>
  );
}

// ─── FIXTURE TEMPLATES ────────────────────────────────────────────────────────

function FixT1({ tournament, match, pal }) {
  const p = pal.primary;
  return (
    <div style={{ background:"#050810", width:"100%", aspectRatio:"1", borderRadius:16, overflow:"hidden", position:"relative", fontFamily:"'Bebas Neue','Arial Black',sans-serif", color:"#fff" }}>
      <StadiumBg p={p}/>
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"space-between", padding:"16px 18px" }}>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p }}>{tournament?.name?.toUpperCase() || "TOURNAMENT"}</div>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)", marginTop:2, fontFamily:"sans-serif" }}>{match?.round_name || "GROUP STAGE"} • UPCOMING FIXTURE</div>
        </div>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p, textAlign:"center", marginBottom:10 }}>UPCOMING FIXTURE</div>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            {[{ name: match?.home_team_name, label:"HOME" }, { name: match?.away_team_name, label:"AWAY" }].map((tm, i, arr) => (
              <React.Fragment key={tm.label}>
                <div style={{ textAlign:"center", flex:1 }}>
                  <div style={{ width:62, height:62, borderRadius:"50%", border:`2.5px solid ${p}`, background:`${p}18`, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 8px", fontSize:26, fontWeight:900, color:p }}>{ini(tm.name)}</div>
                  <div style={{ fontSize:18, lineHeight:1 }}>{tm.name || tm.label}</div>
                  <div style={{ fontSize:8, letterSpacing:3, color:"rgba(255,255,255,0.4)", fontFamily:"sans-serif", marginTop:3 }}>{tm.label}</div>
                </div>
                {i === 0 && (
                  <div style={{ textAlign:"center", padding:"0 10px" }}>
                    <div style={{ fontSize:9, letterSpacing:3, color:"rgba(255,255,255,0.25)", marginBottom:5 }}>VS</div>
                    <div style={{ fontSize:9, color:p }}>{fmtDate(match?.match_date)}</div>
                    {match?.match_time && <div style={{ fontSize:10, color:"rgba(255,255,255,0.5)", marginTop:2 }}>{match.match_time}</div>}
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
        <div style={{ borderTop:`1px solid ${p}33`, paddingTop:10, display:"flex", justifyContent:"space-between" }}>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.35)", fontFamily:"sans-serif" }}>{tournament?.location_city || "VENUE TBD"}</div>
          <div style={{ fontSize:8, letterSpacing:4, color:p }}>SKOR.AFRICA</div>
        </div>
      </div>
    </div>
  );
}

function FixT2({ tournament, match, pal }) {
  const p = pal.primary;
  return (
    <div style={{ background:"#0a0a14", width:"100%", aspectRatio:"1", borderRadius:16, overflow:"hidden", position:"relative", fontFamily:"'Arial Black',sans-serif", color:"#fff" }}>
      <svg style={{ position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none" }} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
        <defs><radialGradient id="f2ep" cx="50%" cy="30%" r="70%"><stop offset="0%" stopColor="#1a1a40"/><stop offset="100%" stopColor="#0a0a14"/></radialGradient></defs>
        <rect width="400" height="400" fill="url(#f2ep)"/>
        <polygon points="0,120 400,60 400,200 0,260" fill="white" opacity="0.025"/>
        <rect x="0"    y="0" width="8"   height="400" fill={p}/>
        <rect x="392"  y="0" width="8"   height="400" fill={p}/>
        <rect          y="0" width="400" height="6"   fill={p}/>
        <rect         y="394" width="400" height="6"  fill={p}/>
        <text x="14" y="200" fontSize="80" fontFamily="'Arial Black'" fill="white" opacity="0.04">MATCH</text>
        <text x="14" y="270" fontSize="80" fontFamily="'Arial Black'" fill="white" opacity="0.04">DAY</text>
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"space-between", padding:18 }}>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p }}>{tournament?.name?.toUpperCase() || "TOURNAMENT"}</div>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)", marginTop:2 }}>{match?.round_name || "GROUP STAGE"}</div>
        </div>
        <div>
          <div style={{ fontSize:9, letterSpacing:6, color:p, marginBottom:12 }}>KICK OFF</div>
          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
            <div style={{ width:52, height:52, borderRadius:10, background:`${p}22`, border:`1.5px solid ${p}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, fontWeight:900, color:p, flexShrink:0 }}>{ini(match?.home_team_name)}</div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:20, lineHeight:1 }}>{match?.home_team_name || "HOME"}</div>
              <div style={{ fontSize:8, color:"rgba(255,255,255,0.4)", letterSpacing:2, marginTop:2 }}>HOME</div>
            </div>
            <div style={{ background:p, color:"#000", fontSize:12, padding:"5px 12px", borderRadius:6, fontWeight:900 }}>VS</div>
            <div style={{ flex:1, textAlign:"right" }}>
              <div style={{ fontSize:20, lineHeight:1 }}>{match?.away_team_name || "AWAY"}</div>
              <div style={{ fontSize:8, color:"rgba(255,255,255,0.4)", letterSpacing:2, marginTop:2 }}>AWAY</div>
            </div>
            <div style={{ width:52, height:52, borderRadius:10, background:`${p}22`, border:`1.5px solid ${p}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, fontWeight:900, color:p, flexShrink:0 }}>{ini(match?.away_team_name)}</div>
          </div>
          <div style={{ background:`${p}18`, border:`1px solid ${p}44`, borderRadius:10, padding:"10px 16px", display:"flex", justifyContent:"space-between" }}>
            <div style={{ fontSize:13, color:p }}>{fmtDate(match?.match_date)}</div>
            <div style={{ fontSize:13, color:"rgba(255,255,255,0.55)" }}>{match?.match_time || "TIME TBD"}</div>
          </div>
          <div style={{ textAlign:"right", fontSize:8, letterSpacing:4, color:`${p}66`, marginTop:8 }}>SKOR.AFRICA</div>
        </div>
      </div>
    </div>
  );
}

function FixT3({ tournament, match, pal }) {
  const p = pal.primary;
  return (
    <div style={{ background:pal.bg, width:"100%", aspectRatio:"1", borderRadius:16, overflow:"hidden", fontFamily:"'Arial Black',sans-serif", color:"#fff", display:"flex", flexDirection:"column", position:"relative" }}>
      <div style={{ position:"absolute", inset:0, backgroundImage:`radial-gradient(ellipse at 80% 0%, ${p}22 0%, transparent 60%)`, pointerEvents:"none" }}/>
      <div style={{ padding:"18px 20px", display:"flex", justifyContent:"space-between" }}>
        <div style={{ fontSize:9, letterSpacing:4, color:p }}>{tournament?.name?.toUpperCase() || "TOURNAMENT"}</div>
        <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)" }}>{match?.round_name || "MATCHDAY"}</div>
      </div>
      <div style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center" }}>
        <div style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", padding:"0 14px" }}>
          <div style={{ width:88, height:88, borderRadius:"50%", border:`2.5px solid ${p}`, background:`${p}15`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:38, fontWeight:900, color:p, marginBottom:10 }}>{ini(match?.home_team_name)}</div>
          <div style={{ fontSize:18, textAlign:"center", lineHeight:1 }}>{match?.home_team_name || "HOME"}</div>
          <div style={{ fontSize:8, letterSpacing:3, color:"rgba(255,255,255,0.35)", marginTop:4 }}>HOME</div>
        </div>
        <div style={{ display:"flex", flexDirection:"column", alignItems:"center", padding:"0 8px" }}>
          <div style={{ fontSize:44, color:p, lineHeight:1 }}>V</div>
          <div style={{ fontSize:44, color:p, lineHeight:1 }}>S</div>
        </div>
        <div style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", padding:"0 14px" }}>
          <div style={{ width:88, height:88, borderRadius:"50%", border:`2.5px solid ${p}`, background:`${p}15`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:38, fontWeight:900, color:p, marginBottom:10 }}>{ini(match?.away_team_name)}</div>
          <div style={{ fontSize:18, textAlign:"center", lineHeight:1 }}>{match?.away_team_name || "AWAY"}</div>
          <div style={{ fontSize:8, letterSpacing:3, color:"rgba(255,255,255,0.35)", marginTop:4 }}>AWAY</div>
        </div>
      </div>
      <div style={{ background:p, padding:"12px 20px", display:"flex", justifyContent:"space-between" }}>
        <div style={{ fontSize:13, color:"#000", fontWeight:900 }}>{fmtDate(match?.match_date)}</div>
        <div style={{ fontSize:13, color:"#000", fontWeight:900 }}>{match?.match_time || "TIME TBD"}</div>
      </div>
    </div>
  );
}

// ─── RESULT TEMPLATES ─────────────────────────────────────────────────────────

function ResT1({ tournament, match, pal }) {
  const p = pal.primary;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  const homeWin = hw > aw, awayWin = aw > hw;
  return (
    <div style={{ background:"#030408", width:"100%", aspectRatio:"1", borderRadius:16, overflow:"hidden", position:"relative", fontFamily:"'Bebas Neue','Arial Black',sans-serif", color:"#fff" }}>
      <svg style={{ position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none" }} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="rSep" cx="50%" cy="0%" r="80%"><stop offset="0%" stopColor="#fff" stopOpacity="0.12"/><stop offset="60%" stopColor="#030408" stopOpacity="0"/></radialGradient>
          <radialGradient id="rGep" cx="50%" cy="100%" r="65%"><stop offset="0%" stopColor="#1a3a1a"/><stop offset="100%" stopColor="#030408" stopOpacity="0"/></radialGradient>
        </defs>
        <rect width="400" height="400" fill="#030408"/>
        <rect width="400" height="400" fill="url(#rGep)" opacity="0.5"/>
        <rect width="400" height="400" fill="url(#rSep)"/>
        {[80,160,240,320].map(y => <line key={`h${y}`} x1="0" y1={y} x2="400" y2={y} stroke="white" strokeWidth="0.4" opacity="0.04"/>)}
        {[80,160,240,320].map(x => <line key={`v${x}`} x1={x} y1="0" x2={x} y2="400" stroke="white" strokeWidth="0.4" opacity="0.04"/>)}
        <rect x="0"   y="0" width="6"   height="400" fill={p} opacity="0.8"/>
        <rect x="394" y="0" width="6"   height="400" fill={p} opacity="0.8"/>
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", justifyContent:"space-between", padding:"16px 18px" }}>
        <div>
          <div style={{ fontSize:9, letterSpacing:5, color:p }}>{tournament?.name?.toUpperCase() || "TOURNAMENT"}</div>
          <div style={{ fontSize:8, letterSpacing:2, color:"rgba(255,255,255,0.4)", marginTop:2, fontFamily:"sans-serif" }}>{match?.round_name || "GROUP STAGE"} • FULL TIME</div>
        </div>
        <div>
          <div style={{ fontSize:9, letterSpacing:6, color:p, textAlign:"center", marginBottom:12 }}>FULL TIME</div>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div style={{ textAlign:"center", flex:1 }}>
              <div style={{ width:62, height:62, borderRadius:"50%", border:`2.5px solid ${homeWin ? p : "rgba(255,255,255,0.15)"}`, background:"rgba(255,255,255,0.05)", display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 8px", fontSize:26, fontWeight:900, color:homeWin ? p : "rgba(255,255,255,0.3)" }}>{ini(match?.home_team_name)}</div>
              <div style={{ fontSize:17, lineHeight:1, color:homeWin ? "#fff" : "rgba(255,255,255,0.5)" }}>{match?.home_team_name || "HOME"}</div>
              <div style={{ fontSize:8, letterSpacing:3, color:homeWin ? p : "rgba(255,255,255,0.25)", marginTop:4, fontFamily:"sans-serif" }}>{homeWin ? "WINNER" : "DEFEATED"}</div>
            </div>
            <div style={{ textAlign:"center", padding:"0 6px" }}>
              <div style={{ display:"flex", alignItems:"baseline", gap:6 }}>
                <span style={{ fontSize:64, lineHeight:1, color:homeWin ? p : "rgba(255,255,255,0.3)" }}>{hw}</span>
                <span style={{ fontSize:22, color:"rgba(255,255,255,0.2)" }}>–</span>
                <span style={{ fontSize:64, lineHeight:1, color:awayWin ? p : "rgba(255,255,255,0.3)" }}>{aw}</span>
              </div>
            </div>
            <div style={{ textAlign:"center", flex:1 }}>
              <div style={{ width:62, height:62, borderRadius:"50%", border:`2.5px solid ${awayWin ? p : "rgba(255,255,255,0.15)"}`, background:"rgba(255,255,255,0.05)", display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 8px", fontSize:26, fontWeight:900, color:awayWin ? p : "rgba(255,255,255,0.3)" }}>{ini(match?.away_team_name)}</div>
              <div style={{ fontSize:17, lineHeight:1, color:awayWin ? "#fff" : "rgba(255,255,255,0.5)" }}>{match?.away_team_name || "AWAY"}</div>
              <div style={{ fontSize:8, letterSpacing:3, color:awayWin ? p : "rgba(255,255,255,0.25)", marginTop:4, fontFamily:"sans-serif" }}>{awayWin ? "WINNER" : "DEFEATED"}</div>
            </div>
          </div>
        </div>
        <div style={{ textAlign:"center", fontSize:8, letterSpacing:4, color:`${p}55`, borderTop:`1px solid rgba(255,255,255,0.06)`, paddingTop:8 }}>SKOR.AFRICA</div>
      </div>
    </div>
  );
}

function ResT2({ tournament, match, pal }) {
  const p = pal.primary;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  return (
    <div style={{ background:"#0a0a0a", width:"100%", aspectRatio:"1", borderRadius:16, overflow:"hidden", fontFamily:"'Arial Black',sans-serif", color:"#fff", display:"flex", flexDirection:"column" }}>
      <div style={{ background:p, padding:"12px 20px", display:"flex", justifyContent:"space-between" }}>
        <span style={{ fontSize:11, color:"#000", fontWeight:900, letterSpacing:2 }}>MATCH RESULT</span>
        <span style={{ fontSize:10, color:"rgba(0,0,0,0.55)" }}>{tournament?.name}</span>
      </div>
      <div style={{ padding:"16px 20px", flex:1, display:"flex", flexDirection:"column", gap:10 }}>
        <div style={{ fontSize:10, color:"rgba(255,255,255,0.4)", letterSpacing:2 }}>{match?.round_name?.toUpperCase() || "FULL TIME"}</div>
        {[
          { name: match?.home_team_name, score: hw, win: hw > aw, label:"HOME" },
          { name: match?.away_team_name, score: aw, win: aw > hw, label:"AWAY" },
        ].map(({ name, score, win, label }) => (
          <div key={label} style={{ display:"flex", alignItems:"center", gap:14, background:win ? `${p}22` : "rgba(255,255,255,0.04)", borderRadius:12, padding:"14px 18px", border:win ? `1px solid ${p}55` : "1px solid rgba(255,255,255,0.05)" }}>
            <div style={{ width:50, height:50, borderRadius:"50%", border:`2px solid ${win ? p : "rgba(255,255,255,0.15)"}`, background:`${p}18`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, color:win ? p : "rgba(255,255,255,0.3)", fontWeight:900 }}>{ini(name)}</div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:20, lineHeight:1 }}>{name || label}</div>
              <div style={{ fontSize:8, color:win ? p : "rgba(255,255,255,0.3)", letterSpacing:2, marginTop:3 }}>{win ? "✓ WINNER" : "DEFEATED"}</div>
            </div>
            <div style={{ fontSize:52, color:win ? p : "rgba(255,255,255,0.25)", lineHeight:1 }}>{score}</div>
          </div>
        ))}
      </div>
      <div style={{ padding:"10px 20px", borderTop:"1px solid rgba(255,255,255,0.06)", display:"flex", justifyContent:"space-between" }}>
        <div style={{ fontSize:9, color:"rgba(255,255,255,0.3)", letterSpacing:2 }}>{fmtDate(match?.match_date)}</div>
        <div style={{ fontSize:8, letterSpacing:4, color:`${p}66` }}>SKOR.AFRICA</div>
      </div>
    </div>
  );
}

function ResT3({ tournament, match, pal }) {
  const p = pal.primary;
  const hw = match?.home_score ?? 0;
  const aw = match?.away_score ?? 0;
  return (
    <div style={{ background:"#fff", width:"100%", aspectRatio:"1", borderRadius:16, overflow:"hidden", fontFamily:"'Arial Black',sans-serif" }}>
      <div style={{ background:"#111", padding:"14px 20px", display:"flex", justifyContent:"space-between" }}>
        <span style={{ fontSize:10, letterSpacing:4, color:p }}>FINAL SCORE</span>
        <span style={{ fontSize:10, color:"rgba(255,255,255,0.4)" }}>{tournament?.name}</span>
      </div>
      <div style={{ padding:"24px 20px", display:"flex", flexDirection:"column", gap:10 }}>
        <div style={{ fontSize:10, color:"#999", letterSpacing:2, marginBottom:4 }}>{match?.round_name || "FULL TIME"}</div>
        {[
          { name: match?.home_team_name, score: hw, win: hw > aw },
          { name: match?.away_team_name, score: aw, win: aw > hw },
        ].map(({ name, score, win }) => (
          <div key={name} style={{ display:"flex", alignItems:"center", gap:14 }}>
            <div style={{ width:52, height:52, borderRadius:"50%", border:`2px solid ${win ? "#111" : "#ddd"}`, background:"#f5f5f5", display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, color:win ? "#111" : "#bbb", fontWeight:900 }}>{ini(name)}</div>
            <div style={{ flex:1, fontSize:20, color:"#111" }}>{name}</div>
            <div style={{ fontSize:56, color:win ? "#111" : "#ccc", lineHeight:1 }}>{score}</div>
          </div>
        ))}
        <div style={{ marginTop:12, background:"#111", borderRadius:10, padding:"10px 16px", display:"flex", justifyContent:"space-between" }}>
          <span style={{ fontSize:12, color:p, letterSpacing:2 }}>FULL TIME</span>
          <span style={{ fontSize:10, color:"rgba(255,255,255,0.4)" }}>SKOR.AFRICA</span>
        </div>
      </div>
    </div>
  );
}

// ─── TEMPLATE REGISTRY ────────────────────────────────────────────────────────

const FIX_TEMPLATES = [
  { id:0, name:"Stadium Floodlight", C: FixT1 },
  { id:1, name:"Bold Matchday",      C: FixT2 },
  { id:2, name:"Split VS",           C: FixT3 },
];
const RES_TEMPLATES = [
  { id:0, name:"Cinema Full Time", C: ResT1 },
  { id:1, name:"Winner Card",      C: ResT2 },
  { id:2, name:"Light Scoresheet", C: ResT3 },
];

// ─── EMBEDDED GAME ART SECTION ────────────────────────────────────────────────

function GameArtSection({ match, tournament }) {
  const isResult  = match?.status === "Completed";
  const templates = isResult ? RES_TEMPLATES : FIX_TEMPLATES;
  const [tIdx,   setTIdx]   = useState(0);
  const [pIdx,   setPIdx]   = useState(0);
  const [saving, setSaving] = useState(false);
  const cardRef = useRef(null);

  const T   = templates[tIdx].C;
  const pal = PALETTES[pIdx];
  const slug = `${match.home_team_name}-vs-${match.away_team_name}`
    .replace(/\s/g,"-").toLowerCase();

  const handleDownload = async () => {
    setSaving(true);
    await downloadCard(cardRef, slug);
    setSaving(false);
  };
  const handleShare = () => shareCard(cardRef, `${match.home_team_name} vs ${match.away_team_name}`);

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background:"#161B22", border:"1px solid rgba(255,255,255,0.07)" }}>

      {/* Section header */}
      <div className="px-4 py-3 flex items-center justify-between"
        style={{ borderBottom:"1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center gap-2">
          <span style={{ fontSize:16 }}>🎨</span>
          <div>
            <p className="font-heading text-sm tracking-widest" style={{ color:"rgba(255,255,255,0.8)" }}>
              {isResult ? "RESULT ART" : "FIXTURE ART"}
            </p>
            <p className="text-xs" style={{ color:"rgba(255,255,255,0.35)" }}>
              {match.home_team_name} vs {match.away_team_name}
              {isResult ? ` · ${match.home_score ?? 0}–${match.away_score ?? 0}` : ""}
            </p>
          </div>
        </div>
        {/* Status pill */}
        <span style={{ fontSize:10, fontWeight:700, letterSpacing:2, padding:"3px 10px", borderRadius:20,
          background: isResult ? "rgba(191,254,0,0.1)" : "rgba(255,255,255,0.06)",
          color: isResult ? "#BFFE00" : "rgba(255,255,255,0.4)" }}>
          {isResult ? "FULL TIME" : "UPCOMING"}
        </span>
      </div>

      <div className="p-4 space-y-4">

        {/* Style tabs */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color:"rgba(255,255,255,0.35)" }}>STYLE</p>
          <div style={{ display:"flex", gap:6 }}>
            {templates.map((t, i) => (
              <button key={t.id} onClick={() => setTIdx(i)}
                style={{ flex:1, padding:"8px 4px", borderRadius:8, fontSize:11, fontWeight:700, cursor:"pointer", border:"none",
                  background:tIdx === i ? "#BFFE00" : "rgba(255,255,255,0.07)",
                  color:tIdx === i ? "#000" : "rgba(255,255,255,0.55)" }}>
                {i + 1} · {t.name.split(" ")[0]}
              </button>
            ))}
          </div>
        </div>

        {/* Colour swatches */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color:"rgba(255,255,255,0.35)" }}>COLOUR — {pal.name}</p>
          <div style={{ display:"flex", gap:8, alignItems:"center" }}>
            {PALETTES.map((pl, i) => (
              <button key={pl.name} onClick={() => setPIdx(i)} title={pl.name}
                style={{ width:30, height:30, borderRadius:"50%", background:pl.primary, cursor:"pointer",
                  border:pIdx === i ? "3px solid #fff" : "3px solid transparent",
                  outline:pIdx === i ? "1px solid rgba(255,255,255,0.5)" : "none" }}/>
            ))}
          </div>
        </div>

        {/* Style navigator */}
        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
          <button onClick={() => setTIdx((tIdx - 1 + templates.length) % templates.length)}
            style={{ width:32, height:32, borderRadius:"50%", background:"rgba(255,255,255,0.07)", border:"none", color:"#fff", cursor:"pointer", fontSize:18, display:"flex", alignItems:"center", justifyContent:"center" }}>‹</button>
          <p style={{ flex:1, textAlign:"center", fontSize:11, color:"rgba(255,255,255,0.4)", margin:0 }}>
            {templates[tIdx].name} — Style {tIdx + 1} of {templates.length}
          </p>
          <button onClick={() => setTIdx((tIdx + 1) % templates.length)}
            style={{ width:32, height:32, borderRadius:"50%", background:"rgba(255,255,255,0.07)", border:"none", color:"#fff", cursor:"pointer", fontSize:18, display:"flex", alignItems:"center", justifyContent:"center" }}>›</button>
        </div>

        {/* Card preview */}
        <div style={{ background:"rgba(255,255,255,0.025)", borderRadius:12, padding:"16px 8px", display:"flex", justifyContent:"center", border:"1px solid rgba(255,255,255,0.05)" }}>
          <div ref={cardRef} style={{ width:"100%", maxWidth:380 }}>
            <T tournament={tournament} match={match} pal={pal}/>
          </div>
        </div>

        {/* Thumbnail strip */}
        <div style={{ display:"grid", gridTemplateColumns:`repeat(${templates.length}, 1fr)`, gap:6 }}>
          {templates.map((t, i) => {
            const Th = t.C;
            return (
              <button key={t.id} onClick={() => setTIdx(i)}
                style={{ background:"none", border:tIdx === i ? "2px solid #BFFE00" : "2px solid rgba(255,255,255,0.07)", borderRadius:8, overflow:"hidden", cursor:"pointer", padding:0 }}>
                <div style={{ position:"relative", paddingBottom:"100%", overflow:"hidden" }}>
                  <div style={{ position:"absolute", inset:0, transform:"scale(0.33)", transformOrigin:"top left", width:"303%", height:"303%", pointerEvents:"none" }}>
                    <Th tournament={tournament} match={match} pal={pal}/>
                  </div>
                </div>
                <p style={{ fontSize:8, color:tIdx === i ? "#BFFE00" : "rgba(255,255,255,0.35)", textAlign:"center", padding:"3px 0", background:"rgba(0,0,0,0.4)", margin:0 }}>{t.name}</p>
              </button>
            );
          })}
        </div>

        {/* Download + Share */}
        <div style={{ display:"flex", gap:8 }}>
          <button onClick={handleShare}
            style={{ flex:1, padding:"12px 0", borderRadius:10, fontSize:13, fontWeight:700, cursor:"pointer", background:"rgba(255,255,255,0.07)", color:"#fff", border:"none", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
            <Share2 size={14}/> Share
          </button>
          <button onClick={handleDownload} disabled={saving}
            style={{ flex:2, padding:"12px 0", borderRadius:10, fontSize:13, fontWeight:700, cursor:"pointer", background:"#BFFE00", color:"#000", border:"none", display:"flex", alignItems:"center", justifyContent:"center", gap:6, opacity:saving ? 0.7 : 1 }}>
            <ImageDown size={14}/> {saving ? "Saving…" : "Download PNG"}
          </button>
        </div>

      </div>
    </div>
  );
}

// ─── MAIN EXPORT ──────────────────────────────────────────────────────────────

export default function MatchEditPanel({ match, tournamentId, tournament }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    round_name:   match?.round_name   || "",
    match_date:   match?.match_date   || "",
    match_time:   match?.match_time   || "",
    venue:        match?.venue        || "",
    referee_name: match?.referee_name || "",
    referee_profile_id: "",
    info:         match?.info         || "",
  });
  const [saving, setSaving] = useState(false);
  const { data: referees = [] } = useQuery({
    queryKey: ["simple-referee-options"],
    queryFn: () => skor.entities.RefereeProfile.filter({ is_public: true }, "full_name", 300),
    staleTime: 60000,
  });

  useEffect(() => {
    if (!form.referee_profile_id && match?.referee_name && referees.length) {
      const current = referees.find(r => (r.full_name || "").trim().toLowerCase() === match.referee_name.trim().toLowerCase());
      if (current) setForm(f => ({ ...f, referee_profile_id: current.id }));
    }
  }, [referees, match?.referee_name]);

  const save = async () => {
    setSaving(true);
    const { referee_profile_id, referee_name, ...matchDetails } = form;
    await skor.entities.Match.update(match.id, matchDetails);
    await assignCoreReferee(match.id, referee_profile_id || null);
    qc.invalidateQueries({ queryKey: ["match", match.id] });
    qc.invalidateQueries({ queryKey: ["my-referee-assignments"] });
    toast.success("Match details updated!");
    setSaving(false);
  };

  return (
    <div className="space-y-6">

      {/* ── GAME ART — at the top so organiser sees it first ── */}
      <GameArtSection match={match} tournament={tournament}/>

      {/* ── MATCH DETAILS ── */}
      <div className="rounded-2xl overflow-hidden" style={{ background:"#161B22", border:"1px solid rgba(255,255,255,0.07)" }}>
        <div className="px-4 py-3 font-heading text-sm tracking-widest flex items-center gap-2"
          style={{ borderBottom:"1px solid rgba(255,255,255,0.06)", color:"rgba(255,255,255,0.5)" }}>
          <Settings className="w-4 h-4"/> MATCH DETAILS
        </div>
        <div className="p-4 space-y-3">
          <div>
            <label className="text-xs font-bold uppercase tracking-wider mb-1 block" style={{ color:"rgba(255,255,255,0.4)" }}>Round / Title</label>
            <Input value={form.round_name} onChange={e => setForm(f => ({ ...f, round_name: e.target.value }))}
              placeholder="e.g. Quarter-final 1" className="bg-secondary"/>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider mb-1 block" style={{ color:"rgba(255,255,255,0.4)" }}>Date</label>
              <Input type="date" value={form.match_date} onChange={e => setForm(f => ({ ...f, match_date: e.target.value }))} className="bg-secondary"/>
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider mb-1 block" style={{ color:"rgba(255,255,255,0.4)" }}>Time</label>
              <Input type="time" value={form.match_time} onChange={e => setForm(f => ({ ...f, match_time: e.target.value }))} className="bg-secondary"/>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold uppercase tracking-wider mb-1 block" style={{ color:"rgba(255,255,255,0.4)" }}>
              <MapPin className="w-3.5 h-3.5 inline mr-1"/> Venue
            </label>
            <VenueInput value={form.venue} onChange={v => setForm(f => ({ ...f, venue: v }))} placeholder="Stadium / pitch name" />
          </div>
          <div>
            <label className="text-xs font-bold uppercase tracking-wider mb-1 block" style={{ color:"rgba(255,255,255,0.4)" }}>
              <User className="w-3.5 h-3.5 inline mr-1"/> Referee
            </label>
            <select
              value={form.referee_profile_id || "none"}
              onChange={e => {
                const id = e.target.value === "none" ? "" : e.target.value;
                const ref = referees.find(r => r.id === id);
                setForm(f => ({ ...f, referee_profile_id: id, referee_name: ref?.full_name || "" }));
              }}
              className="w-full bg-secondary border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none"
            >
              <option value="none">No referee assigned</option>
              {referees.map(ref => <option key={ref.id} value={ref.id}>{ref.full_name || "Referee"}{ref.badge_level ? ` · ${ref.badge_level}` : ""}</option>)}
            </select>
            <p className="text-[11px] mt-1" style={{ color:"rgba(255,255,255,0.35)" }}>Optional. Assign the full crew (assistants, fourth official, reserve), invite officials and set what they can record in the Referees tab of your competition dashboard.</p>
          </div>
          <div>
            <label className="text-xs font-bold uppercase tracking-wider mb-1 block" style={{ color:"rgba(255,255,255,0.4)" }}>
              <FileText className="w-3.5 h-3.5 inline mr-1"/> Match Notes
            </label>
            <textarea value={form.info} onChange={e => setForm(f => ({ ...f, info: e.target.value }))}
              placeholder="Additional info, notes…"
              className="w-full bg-secondary border border-border rounded-lg p-3 text-sm text-foreground focus:outline-none resize-none"
              rows={3}/>
          </div>
          <Button onClick={save} disabled={saving} className="w-full bg-primary text-primary-foreground font-bold">
            {saving ? "Saving..." : "Save Match Details"}
          </Button>
        </div>
      </div>

      {/* ── SCORESHEET LINK ── */}
      <div className="rounded-2xl overflow-hidden" style={{ background:"#161B22", border:"1px solid rgba(255,255,255,0.07)" }}>
        <div className="px-4 py-3 font-heading text-sm tracking-widest"
          style={{ borderBottom:"1px solid rgba(255,255,255,0.06)", color:"rgba(255,255,255,0.5)" }}>
          TOOLS
        </div>
        <div className="p-4">
          <button
            onClick={async () => { try { await requireRevenueFeature('score_sheet_download',{entity_type:'match',entity_id:match?.id}); window.open(`${window.location.origin}/matches/${match?.id}?view=scoresheet`, "_blank"); } catch (error) { toast.error(error.message,{action:{label:'View plans',onClick:()=>window.location.href='/pricing?feature=score_sheet_download'}}); } }}
            className="w-full flex items-center gap-3 p-4 rounded-xl text-left hover:opacity-80 transition"
            style={{ background:"rgba(191,254,0,0.07)", border:"1px solid rgba(191,254,0,0.18)" }}>
            <FileText className="w-5 h-5" style={{ color:"#BFFE00" }}/>
            <div>
              <p className="font-bold text-sm" style={{ color:"#BFFE00" }}>Open Scoresheet</p>
              <p className="text-xs" style={{ color:"rgba(255,255,255,0.4)" }}>Full match scoresheet in new tab</p>
            </div>
            <span style={{ marginLeft:"auto", fontSize:10, color:"rgba(255,255,255,0.25)" }}>↗</span>
          </button>
        </div>
      </div>

    </div>
  );
}
