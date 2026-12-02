import React, { forwardRef, useEffect, useLayoutEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { KIND_LABEL, isAward, verifyUrl } from "@/lib/certificates";

// A4 landscape at 96 dpi. Everything is drawn at this size and scaled on screen, so downloads match the preview.
export const CERT_W = 1123, CERT_H = 794;
const LIME = "#BFFE00", GOLD = "#b8963e", GREEN = "#0f3d2a";
const SERIF = "'Playfair Display', Georgia, 'Times New Roman', serif";
const SANS = "'DM Sans', system-ui, sans-serif";
const HEAD = "'Bebas Neue', 'DM Sans', sans-serif";

let fontsAdded = false;
function useCertFonts() {
  useEffect(() => {
    if (fontsAdded || typeof document === "undefined") return;
    fontsAdded = true;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;1,400;1,700&display=swap";
    document.head.appendChild(l);
  }, []);
}

function useQr(code) {
  const [src, setSrc] = useState(null);
  useEffect(() => { let on = true; if (code) QRCode.toDataURL(verifyUrl(code), { margin: 0, width: 220, color: { dark: "#0b1a12", light: "#ffffff" } }).then((d) => on && setSrc(d)); return () => { on = false; }; }, [code]);
  return src;
}

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const titleCase = (s) => String(s || "").toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

/** What the body line and the numbers row say, per recipient type. */
function contentFor(c) {
  const s = c.stats || {}, comp = c.competition, team = c.team_name;
  if (c.recipient_type === "coach") return {
    sub: "OF RECOGNITION",
    line: <>for leading <b>{team || "the team"}</b>{s.role ? ` as ${String(s.role).toLowerCase()}` : ""} in the <b>{comp}</b>{s.finish ? `, finishing as ${String(s.finish).toLowerCase()}` : ""}.</>,
    stats: [["Played", s.played], ["Won", s.won], ["Drawn", s.drawn], ["Lost", s.lost]],
  };
  if (c.recipient_type === "referee") return {
    sub: "OF SERVICE",
    line: <>for officiating in the <b>{comp}</b>{s.biggest ? <>, including the <b>{String(s.biggest).toLowerCase()}</b></> : ""}, with fairness and courage.</>,
    stats: [["Matches", s.matches], ["Finals", s.finals]],
  };
  return {
    sub: "OF PARTICIPATION",
    line: <>for representing <b>{team || "their team"}</b> in the <b>{comp}</b>{c.season ? `, ${c.season}` : ""}.</>,
    stats: [["Apps", s.apps], [Number(s.goals) === 1 ? "Goal" : "Goals", s.goals], [Number(s.assists) === 1 ? "Assist" : "Assists", s.assists], ["Minutes", s.minutes], ["MOTM", s.motm]].filter(([, v]) => v !== undefined),
  };
}

function Photo({ src, style, ring = GOLD, dark }) {
  return (
    <div style={{ position: "absolute", overflow: "hidden", background: dark ? "#1c2b22" : "#e7e2d3", border: `3px solid ${ring}`, ...style }}>
      {src ? <img src={src} alt="" crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : <svg viewBox="0 0 70 90" preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%" }}><circle cx="35" cy="34" r="15" fill={dark ? "#3b4d41" : "#b9b29c"} /><path d="M8 92c2-22 13-32 27-32s25 10 27 32z" fill={dark ? "#3b4d41" : "#b9b29c"} /></svg>}
    </div>
  );
}

function Signatures({ t, color, sub }) {
  const sigs = [[t.signatory_name, t.signatory_title, t.signature_url], [t.second_signatory_name, t.second_signatory_title, t.second_signature_url]].filter(([n, ti, u]) => n || ti || u);
  if (!sigs.length) sigs.push([null, "Organiser", null]);
  return (
    <div style={{ display: "flex", gap: 44 }}>
      {sigs.map(([name, title, url], i) => (
        <div key={i} style={{ width: 220, textAlign: "left" }}>
          <div style={{ height: 52, display: "flex", alignItems: "flex-end" }}>{url && <img src={url} alt="" crossOrigin="anonymous" style={{ maxHeight: 52, maxWidth: 200 }} />}</div>
          <div style={{ borderTop: `1px solid ${color}`, paddingTop: 6, font: `700 13px ${SANS}`, color }}>{name || title || "Organiser"}</div>
          {(name ? title : null) && <div style={{ font: `12px ${SANS}`, color: sub }}>{title}</div>}
        </div>
      ))}
    </div>
  );
}

function Wordmark({ dark, small }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <img src="/icon-192.png" alt="" style={{ width: small ? 30 : 40, height: small ? 30 : 40, borderRadius: 9 }} />
      <span style={{ font: `400 ${small ? 24 : 30}px/1 ${HEAD}`, letterSpacing: 3, color: dark ? "#fff" : "#0b0f17" }}>SKÔR <span style={{ color: dark ? LIME : GREEN }}>AFRICA</span></span>
    </div>
  );
}

function Qr({ code, issued, dark }) {
  const qr = useQr(code);
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-end" }}>
      <div style={{ textAlign: "right", font: `11px/1.5 ${SANS}`, color: dark ? "rgba(255,255,255,.6)" : "#555" }}>Scan to verify
        <div style={{ font: `700 13px ui-monospace, Menlo, monospace`, letterSpacing: 1, color: dark ? LIME : GREEN }}>{code}</div>skor.africa/certificate{issued ? <><br />Issued {fmtDate(issued)}</> : null}</div>
      <div style={{ width: 86, height: 86, background: "#fff", padding: 6, border: dark ? "none" : "1px solid #d9cfb4", borderRadius: dark ? 6 : 0 }}>{qr && <img src={qr} alt="" style={{ width: "100%", height: "100%" }} />}</div>
    </div>
  );
}

function Classic({ c, t, branded, logo }) {
  const k = contentFor(c);
  return (
    <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 40%,#fffdf6 0%,#f7f2e3 70%,#efe7d2 100%)", color: "#222" }}>
      <div style={{ position: "absolute", inset: 22, border: `2px solid ${GREEN}` }} /><div style={{ position: "absolute", inset: 30, border: `1px solid ${GOLD}` }} />
      {[[40, 40, "3px 0 0 3px"], [40, null, "3px 3px 0 0"], [null, 40, "0 0 3px 3px"], [null, null, "0 3px 3px 0"]].map(([top, left, bw], i) => (
        <div key={i} style={{ position: "absolute", width: 64, height: 64, borderStyle: "solid", borderColor: GOLD, borderWidth: bw, top: top ?? undefined, bottom: top == null ? 40 : undefined, left: left ?? undefined, right: left == null ? 40 : undefined }} />))}
      {branded && <img src="/skor-mark.png" alt="" style={{ position: "absolute", left: "50%", top: "50%", width: 400, transform: "translate(-50%,-46%)", opacity: 0.06, filter: "grayscale(1)" }} />}
      <div style={{ position: "absolute", top: 64, left: 80, right: 80, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        {branded ? <Wordmark /> : <span />}
        <div style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "right", font: `600 12px/1.5 ${SANS}`, letterSpacing: 1, textTransform: "uppercase", color: "#4b5a50" }}>
          <div>{c.competition}{c.season ? <><br />{c.season}</> : null}</div>
          {logo && <img src={logo} alt="" crossOrigin="anonymous" style={{ width: 54, height: 54, objectFit: "contain" }} />}
        </div>
      </div>
      <Photo src={c.player?.photo} style={{ left: 86, top: 250, width: 132, height: 170, padding: 5, background: "#fff" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 140, textAlign: "center" }}>
        <div style={{ font: `700 54px ${SERIF}`, color: GREEN, letterSpacing: 4 }}>CERTIFICATE</div>
        <div style={{ font: `700 13px ${SANS}`, letterSpacing: 7, color: GOLD, marginTop: 6 }}>{k.sub}</div>
        <div style={{ font: `italic 19px ${SERIF}`, color: "#5b665f", marginTop: 18 }}>This is proudly presented to</div>
        <div style={{ font: `700 ${c.player_name.length > 26 ? 46 : 56}px ${SERIF}`, color: "#111", marginTop: 6, padding: "0 230px" }}>{titleCase(c.player_name)}</div>
        <div style={{ width: 420, height: 1, background: `linear-gradient(90deg,transparent,${GOLD},transparent)`, margin: "10px auto 0" }} />
        <div style={{ font: `17px/1.6 ${SERIF}`, color: "#333", margin: "18px auto 0", width: 600 }}>{k.line}</div>
        {k.stats.length > 0 && <div style={{ display: "flex", justifyContent: "center", margin: "22px auto 0", width: 112 * k.stats.length, borderTop: "1px solid #d9cfb4", borderBottom: "1px solid #d9cfb4" }}>
          {k.stats.map(([l, v], i) => <div key={l} style={{ flex: 1, padding: "10px 0", borderLeft: i ? "1px solid #d9cfb4" : "none" }}><div style={{ font: `800 26px ${SANS}`, color: GREEN }}>{v ?? 0}</div><div style={{ font: `600 10px ${SANS}`, letterSpacing: 2, color: "#7a7f72", textTransform: "uppercase" }}>{l}</div></div>)}
        </div>}
      </div>
      <div style={{ position: "absolute", left: 90, right: 90, bottom: 70, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <Signatures t={t} color="#222" sub="#666" />
        <Qr code={c.code} issued={c.issued_at} />
      </div>
    </div>
  );
}

function Modern({ c, t, branded, logo }) {
  const s = c.stats || {};
  const label = String(c.honour || KIND_LABEL[c.kind] || "Award").split(" — ")[0];
  const words = label.split(" ");
  const first = words.length > 1 ? words.slice(0, Math.ceil(words.length / 2)).join(" ") : label;
  const rest = words.length > 1 ? words.slice(Math.ceil(words.length / 2)).join(" ") : "";
  const big = c.kind === "top_scorer" ? [s.goals, "GOALS"] : c.kind === "best_goalkeeper" ? [s.clean_sheets, "CLEAN SHEETS"] : c.kind === "referee_of_tournament" ? [s.matches, "MATCHES"] : c.kind === "coach_of_tournament" ? [s.won, "WINS"] : null;
  const row = c.recipient_type === "referee" ? [["Matches", s.matches], ["Finals", s.finals]]
    : c.recipient_type === "coach" ? [["Played", s.played], ["Won", s.won], ["Lost", s.lost]]
    : [["Apps", s.apps], [c.kind === "top_scorer" ? "Assists" : "Goals", c.kind === "top_scorer" ? s.assists : s.goals], [c.kind === "top_scorer" ? "Minutes" : "Assists", c.kind === "top_scorer" ? s.minutes : s.assists]];
  const titleSize = Math.max(first.length, rest.length) > 10 ? 86 : 110;
  return (
    <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 85% 15%,rgba(191,254,0,.22),transparent 40%),radial-gradient(circle at 10% 95%,rgba(191,254,0,.12),transparent 45%),linear-gradient(135deg,#0a1f14,#050c08)", color: "#fff", overflow: "hidden" }}>
      <div style={{ position: "absolute", right: -120, top: "50%", width: 560, height: 560, marginTop: -280, border: "2px solid rgba(191,254,0,.10)", borderRadius: "50%" }} />
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 14, background: LIME }} />
      <div style={{ position: "absolute", inset: "26px 26px 26px 40px", border: "1px solid rgba(255,255,255,.12)" }} />
      <div style={{ position: "absolute", top: 58, left: 84, right: 70, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        {branded ? <Wordmark dark /> : <span />}
        <div style={{ display: "flex", alignItems: "center", gap: 12, font: `600 12px/1.5 ${SANS}`, letterSpacing: 2, textTransform: "uppercase", color: "rgba(255,255,255,.6)", textAlign: "right" }}>
          <div>{c.competition}{c.season ? <><br />{c.season}</> : null}</div>{logo && <img src={logo} alt="" crossOrigin="anonymous" style={{ width: 54, height: 54, objectFit: "contain" }} />}</div>
      </div>
      <div style={{ position: "absolute", left: 84, top: 150, width: 640 }}>
        <span style={{ display: "inline-block", background: LIME, color: "#07120c", font: `800 12px ${SANS}`, letterSpacing: 4, padding: "7px 12px", borderRadius: 4 }}>AWARD CERTIFICATE</span>
        <div style={{ font: `400 ${titleSize}px/0.9 ${HEAD}`, letterSpacing: 1, marginTop: 20, textTransform: "uppercase" }}>{first}{rest && <><br /><span style={{ color: LIME }}>{rest}</span></>}</div>
        <div style={{ font: `500 15px ${SANS}`, color: "rgba(255,255,255,.6)", marginTop: 26, letterSpacing: 1, textTransform: "uppercase" }}>Awarded to</div>
        <div style={{ font: `800 ${c.player_name.length > 24 ? 40 : 48}px/1.05 ${SANS}`, letterSpacing: -1, marginTop: 6 }}>{titleCase(c.player_name)}</div>
        {c.team_name && <div style={{ font: `600 18px ${SANS}`, color: LIME, marginTop: 6 }}>{c.team_name}</div>}
        <div style={{ font: `15px/1.6 ${SANS}`, color: "rgba(255,255,255,.75)", marginTop: 16, width: 560 }}>{c.competition}{c.season ? `, ${c.season}` : ""}. Recorded and verified on SKOR.</div>
      </div>
      <Photo src={c.player?.photo} dark ring={LIME} style={{ left: 690, top: 150, width: 140, height: 180, borderRadius: 10 }} />
      {big && big[0] != null && <div style={{ position: "absolute", right: 56, top: 190, width: 190, textAlign: "center" }}><div style={{ font: `400 190px/0.85 ${HEAD}`, color: LIME }}>{big[0]}</div><div style={{ font: `800 16px ${SANS}`, letterSpacing: 6, color: "rgba(255,255,255,.8)" }}>{big[1]}</div></div>}
      <div style={{ position: "absolute", right: 86, top: 470, display: "flex", gap: 10 }}>
        {row.map(([l, v]) => <div key={l} style={{ width: 96, padding: "12px 0", textAlign: "center", border: "1px solid rgba(255,255,255,.14)", borderRadius: 10, background: "rgba(255,255,255,.04)" }}><div style={{ font: `800 24px ${SANS}` }}>{v ?? 0}</div><div style={{ font: `600 10px ${SANS}`, letterSpacing: 2, color: "rgba(255,255,255,.55)", textTransform: "uppercase" }}>{l}</div></div>)}
      </div>
      <div style={{ position: "absolute", left: 84, right: 70, bottom: 58, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <Signatures t={t} color="#fff" sub="rgba(255,255,255,.55)" />
        <Qr code={c.code} dark />
      </div>
    </div>
  );
}

/** Organiser's own design: their image as the background, SKOR places the fields. Positions are % of the page. */
const DEFAULT_LAYOUT = { name: { x: 50, y: 47, size: 54 }, line: { x: 50, y: 58, size: 18 }, honour: { x: 50, y: 36, size: 22 }, photo: { x: 12, y: 44, w: 12 }, color: "#111111" };
function Custom({ c, t, branded }) {
  const L = { ...DEFAULT_LAYOUT, ...(t.layout || {}) };
  const k = contentFor(c);
  const at = (p) => ({ position: "absolute", left: `${p.x}%`, top: `${p.y}%`, transform: "translate(-50%,-50%)", textAlign: "center", width: "70%" });
  return (
    <div style={{ position: "absolute", inset: 0, background: "#fff", color: L.color }}>
      <img src={t.background_url} alt="" crossOrigin="anonymous" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      {isAward(c.kind) && <div style={{ ...at(L.honour), font: `700 ${L.honour.size}px ${SANS}`, letterSpacing: 3, textTransform: "uppercase" }}>{String(c.honour || KIND_LABEL[c.kind]).split(" — ")[0]}</div>}
      <div style={{ ...at(L.name), font: `700 ${L.name.size}px ${SERIF}` }}>{titleCase(c.player_name)}</div>
      <div style={{ ...at(L.line), font: `${L.line.size}px/1.5 ${SERIF}` }}>{k.line}</div>
      {L.photo?.w > 0 && <Photo src={c.player?.photo} style={{ left: `${L.photo.x - L.photo.w / 2}%`, top: `${L.photo.y}%`, width: `${L.photo.w}%`, aspectRatio: "35 / 45", transform: "translateY(-50%)" }} />}
      <div style={{ position: "absolute", left: 70, right: 70, bottom: 50, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <Signatures t={t} color={L.color} sub={L.color} />
        <div style={{ display: "flex", alignItems: "flex-end", gap: 14 }}>{branded && <img src="/icon-192.png" alt="SKOR Africa" style={{ width: 34, height: 34, borderRadius: 8 }} />}<Qr code={c.code} /></div>
      </div>
    </div>
  );
}

/** The certificate at full size. Use <ScaledCertificate> to show it on screen. */
export const CertificateArt = forwardRef(function CertificateArt({ cert }, ref) {
  useCertFonts();
  const t = cert.template || {};
  const branded = cert.skor_branding !== false;
  const logo = t.logo_url || cert.competition_info?.logo_url || null;
  const style = t.background_url ? "custom" : (t.style === "modern" || (t.style !== "classic" && isAward(cert.kind))) ? "modern" : "classic";
  return (
    <div ref={ref} style={{ position: "relative", width: CERT_W, height: CERT_H, overflow: "hidden", fontFamily: SANS }}>
      {style === "custom" ? <Custom c={cert} t={t} branded={branded} /> : style === "modern" ? <Modern c={cert} t={t} branded={branded} logo={logo} /> : <Classic c={cert} t={t} branded={branded} logo={logo} />}
      {cert.status === "revoked" && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(0,0,0,.35)" }}><div style={{ transform: "rotate(-14deg)", border: "6px solid #e11d48", color: "#e11d48", font: `900 72px ${SANS}`, padding: "6px 30px", background: "rgba(255,255,255,.9)" }}>CANCELLED</div></div>}
    </div>
  );
});

/** Fits the full-size certificate to its container width. The inner node (ref) is what gets exported. */
export function ScaledCertificate({ cert, artRef, className = "" }) {
  const box = useRef(null);
  const [scale, setScale] = useState(0.3);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return undefined;
    const fit = () => setScale(el.clientWidth / CERT_W);
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className={className} style={{ position: "relative", width: "100%", height: CERT_H * scale, overflow: "hidden" }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: CERT_W, height: CERT_H }}><CertificateArt cert={cert} ref={artRef} /></div>
    </div>
  );
}
