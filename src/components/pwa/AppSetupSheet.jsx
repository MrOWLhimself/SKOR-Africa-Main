import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Download, Loader2, Share, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { enablePush, getPushState } from "@/lib/webPush";
import { iosBrowser } from "@/lib/installPrompt";
import { getConsentPreferences } from "@/lib/growthMeasurement";

// "Get the SKOR app" promo: a premium card with three phone previews built from today's real scores (no images to
// download). Phones get a bottom sheet, computers a centred card. "Don't show again" is permanent; closing it asks
// again in a week. Signed-in visitors who already installed are offered goal alerts instead.
const KEY = "skor-app-setup-dismissed";
const NEVER = "skor-app-promo-never";
const read = (k) => { try { return localStorage.getItem(k); } catch { return "1"; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };
const dismissedRecently = () => Date.now() - Number(read(KEY) || 0) < 7 * 864e5;
const HIDDEN = /^\/(admin|match-desk|gate|login|register|squad|organizer|print|embed|club-embed|cast|app|plans|pricing|checkout|referee|match-operator)/;
const short = (s = "", n = 12) => (String(s).length > n ? `${String(s).slice(0, n - 1).trim()}…` : String(s));

function Phone({ tilt = 0, lift = 0, children, z = 1 }) {
  return (
    <div className="asp-phone" style={{ transform: `translateY(${lift}px) rotate(${tilt}deg)`, zIndex: z }}>
      <div className="asp-notch" />
      <div className="asp-screen">
        <div className="asp-bar"><b>SKÔR</b><span /></div>
        {children}
        <div className="asp-nav">{["Home", "Live", "Fan", "More"].map((t, i) => <i key={t} className={i === 1 ? "on" : ""}>{t}</i>)}</div>
      </div>
    </div>
  );
}

function Previews() {
  const qc = useQueryClient();
  const snap = qc.getQueryData(["public-homepage-snapshot-v67-1"]) || {};
  const ms = [...(snap.live_matches || []), ...(snap.completed_matches || [])].filter((m) => m?.home_team_name);
  const m1 = ms[0] || { home_team_name: "Lions FC", away_team_name: "Eagles", home_score: 2, away_score: 1, status: "Live" };
  const rows = (ms.length > 2 ? ms.slice(1, 4) : [{ home_team_name: "Stars", away_team_name: "Rangers", home_score: 1, away_score: 1 }, { home_team_name: "United", away_team_name: "City", home_score: 3, away_score: 0 }, { home_team_name: "Rovers", away_team_name: "Sharks", home_score: 0, away_score: 2 }]);
  const top = (snap.top_players || []).find((p) => p.full_name) || { full_name: "Top scorer", career_goals: 9, career_appearances: 7, primary_position: "Forward" };
  const live = String(m1.status || "").toLowerCase() === "live";
  return (
    <div className="asp-phones" aria-hidden="true">
      <Phone tilt={-8} lift={22}>
        <p className="asp-k">Results</p>
        {rows.map((r, i) => <div key={i} className="asp-row"><span>{short(r.home_team_name, 9)}</span><b>{r.home_score ?? 0}-{r.away_score ?? 0}</b><span>{short(r.away_team_name, 9)}</span></div>)}
        <p className="asp-k" style={{ marginTop: 8 }}>Table</p>
        {[1, 2, 3].map((n) => <div key={n} className="asp-row asp-row--t"><span>{n}</span><i style={{ width: `${70 - n * 12}%` }} /><b>{12 - n * 2}</b></div>)}
      </Phone>
      <Phone lift={0} z={3}>
        <div className="asp-hero">
          <p className="asp-k" style={{ color: live ? "#ff7a7a" : "#BFFE00" }}>{live ? "● LIVE" : "FULL TIME"}</p>
          <div className="asp-score"><span>{short(m1.home_team_name, 10)}</span><b>{m1.home_score ?? 0}:{m1.away_score ?? 0}</b><span>{short(m1.away_team_name, 10)}</span></div>
        </div>
        {["⚽ Goal", "🟨 Card", "⚽ Goal"].map((e, i) => <div key={i} className="asp-ev"><b>{[12, 38, 71][i]}'</b>{e}</div>)}
        <div className="asp-cta">Follow live</div>
      </Phone>
      <Phone tilt={8} lift={22}>
        <div className="asp-card">
          <div className="asp-ava">{String(top.full_name).split(/\s+/).slice(0, 2).map((w) => w[0]).join("")}</div>
          <p className="asp-name">{short(top.full_name, 16)}</p>
          <p className="asp-k" style={{ textAlign: "center" }}>{top.primary_position || "Player"}</p>
          <div className="asp-stats"><span><b>{top.career_goals || 0}</b>Goals</span><span><b>{top.career_appearances || 0}</b>Apps</span></div>
        </div>
        <div className="asp-cta" style={{ background: "rgba(255,255,255,.08)", color: "#fff" }}>Player card</div>
      </Phone>
    </div>
  );
}

const CSS = `
.asp-wrap{position:fixed;inset:0;z-index:80;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.66);backdrop-filter:blur(6px)}
@media(min-width:768px){.asp-wrap{align-items:center;padding:24px}}
.asp{position:relative;width:100%;max-width:560px;max-height:calc(100dvh - 12px);overflow:auto;border-radius:30px 30px 0 0;background:#0D1311;color:#fff;border:1px solid rgba(255,255,255,.08);box-shadow:0 -30px 90px -20px rgba(0,0,0,.85);animation:aspIn .42s cubic-bezier(.2,.9,.3,1) both}
@media(min-width:768px){.asp{border-radius:26px;box-shadow:0 40px 120px -30px rgba(0,0,0,.9)}}
@keyframes aspIn{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
.asp-art{position:relative;height:290px;overflow:hidden;background:radial-gradient(120% 90% at 70% 0%,rgba(191,254,0,.32),transparent 55%),radial-gradient(80% 80% at 0% 100%,rgba(26,123,176,.35),transparent 60%),linear-gradient(160deg,#0F2A1B,#07100B)}
.asp-art:after{content:"";position:absolute;inset:auto 0 0 0;height:70px;background:linear-gradient(transparent,#0D1311)}
.asp-brand{position:absolute;left:22px;top:22px;z-index:4;max-width:44%}
.asp-brand img{width:44px;height:44px;border-radius:13px;box-shadow:0 10px 30px -10px rgba(191,254,0,.7)}
.asp-brand h3{margin:12px 0 0;font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:30px;line-height:.92;letter-spacing:.01em}
.asp-brand p{margin:8px 0 0;font-size:11px;font-weight:800;letter-spacing:.14em;color:#BFFE00}
.asp-phones{position:absolute;right:-6px;top:26px;display:flex;align-items:flex-start;gap:0}
.asp-phone{position:relative;width:112px;height:228px;margin-left:-18px;border-radius:22px;background:#05080A;padding:5px;border:1px solid rgba(255,255,255,.18);box-shadow:0 24px 50px -16px rgba(0,0,0,.9),inset 0 0 0 2px #1a2024}
.asp-notch{position:absolute;left:50%;top:8px;width:30px;height:7px;margin-left:-15px;border-radius:9px;background:#05080A;z-index:2}
.asp-screen{height:100%;border-radius:18px;overflow:hidden;background:linear-gradient(180deg,#0E1512,#0A0F0D);padding:18px 7px 0;font-size:7px;position:relative}
.asp-bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.asp-bar b{font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:11px;color:#BFFE00;letter-spacing:.06em}.asp-bar span{width:10px;height:10px;border-radius:50%;background:rgba(255,255,255,.15)}
.asp-k{margin:0 0 4px;font-size:6px;font-weight:900;letter-spacing:.14em;color:rgba(255,255,255,.5);text-transform:uppercase}
.asp-row{display:grid;grid-template-columns:1fr auto 1fr;gap:3px;align-items:center;padding:4px 5px;margin-bottom:3px;border-radius:6px;background:rgba(255,255,255,.05);font-weight:700}.asp-row span:last-child{text-align:right}.asp-row b{color:#BFFE00}
.asp-row--t{grid-template-columns:8px 1fr 12px}.asp-row--t i{display:block;height:4px;border-radius:3px;background:linear-gradient(90deg,#BFFE00,rgba(191,254,0,.2))}
.asp-hero{border-radius:10px;padding:8px 6px;background:radial-gradient(100% 100% at 50% 0%,rgba(191,254,0,.18),rgba(255,255,255,.03));text-align:center;margin-bottom:6px}
.asp-score{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:2px;font-weight:800}.asp-score b{font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:24px;line-height:1}
.asp-ev{display:flex;gap:6px;padding:4px 5px;margin-bottom:3px;border-radius:6px;background:rgba(255,255,255,.04);font-weight:700}.asp-ev b{color:#BFFE00;min-width:14px}
.asp-cta{margin-top:6px;padding:5px;border-radius:7px;background:#BFFE00;color:#07100A;text-align:center;font-weight:900}
.asp-card{border-radius:10px;padding:8px 6px;background:linear-gradient(160deg,rgba(191,254,0,.2),rgba(255,255,255,.03));border:1px solid rgba(191,254,0,.3)}
.asp-ava{width:36px;height:36px;margin:0 auto 5px;border-radius:50%;display:grid;place-items:center;background:#0A0F0D;border:2px solid #BFFE00;font-size:11px;font-weight:900}
.asp-name{margin:0;text-align:center;font-weight:900;font-size:8px}
.asp-stats{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:5px;text-align:center;color:rgba(255,255,255,.55);font-weight:700}.asp-stats b{display:block;font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:16px;color:#fff;line-height:1}
.asp-nav{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:space-around;padding:5px 2px 7px;background:rgba(0,0,0,.5);border-top:1px solid rgba(255,255,255,.06)}.asp-nav i{font-style:normal;font-size:5.5px;color:rgba(255,255,255,.4);font-weight:700}.asp-nav i.on{color:#BFFE00}
.asp-body{padding:4px 24px calc(22px + env(safe-area-inset-bottom))}
.asp-body h2{margin:0;font-size:24px;line-height:1.15;font-weight:900;letter-spacing:-.01em}
.asp-body > p{margin:10px 0 0;color:rgba(255,255,255,.66);font-size:15px;line-height:1.55}
.asp-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px}.asp-chips span{font-size:11px;font-weight:800;padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.06);color:rgba(255,255,255,.75)}
.asp-actions{display:grid;grid-template-columns:auto 1fr;gap:10px;margin-top:20px}
.asp-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 18px;border-radius:14px;font-size:13px;font-weight:900;letter-spacing:.04em;text-transform:uppercase}
.asp-btn.ghost{border:1px solid rgba(191,254,0,.5);color:#BFFE00;background:transparent}
.asp-btn.main{background:#BFFE00;color:#07100A;box-shadow:0 12px 34px -12px rgba(191,254,0,.75)}
.asp-x{position:absolute;right:12px;top:12px;z-index:5;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:rgba(0,0,0,.45);color:#fff;backdrop-filter:blur(8px)}
.asp-ios{margin-top:14px;padding:12px 14px;border-radius:14px;background:rgba(191,254,0,.07);border:1px solid rgba(191,254,0,.25);font-size:13px;line-height:1.5;color:rgba(255,255,255,.8)}
.asp-alert{display:flex;align-items:center;gap:12px;margin-top:14px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
@media(max-width:420px){.asp-art{height:250px}.asp-phones{transform:scale(.86);transform-origin:top right}.asp-brand h3{font-size:26px}.asp-actions{grid-template-columns:1fr}.asp-actions .ghost{order:2}}
@media(prefers-reduced-motion:reduce){.asp{animation:none}}
`;

export default function AppSetupSheet() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { platform, isInstalled, isStandalone, installAndroid, canInstallAndroid } = usePWAInstall();
  const [push, setPush] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showIos, setShowIos] = useState(false);
  const installed = isInstalled || isStandalone;
  const ios = platform === "ios";
  const browser = useMemo(() => (ios ? iosBrowser() : ""), [ios]);

  useEffect(() => { getPushState().then(setPush, () => setPush(null)); }, [user?.id, installed]);
  useEffect(() => {
    if (read(NEVER) && !user?.id) return undefined;
    if (dismissedRecently()) return undefined;
    let visits = 0; try { visits = Number(localStorage.getItem("skor_visit_count") || 0); } catch { /* storage blocked */ }
    const mobile = platform === "ios" || platform === "android";
    const delay = mobile ? (visits >= 2 ? 6000 : 20000) : (visits >= 2 ? 12000 : 30000);
    // Wait for the cookie choice first so two panels never stack on top of each other.
    let t = null;
    const tryOpen = () => { if (getConsentPreferences()) setOpen(true); else t = setTimeout(tryOpen, 5000); };
    t = setTimeout(tryOpen, delay);
    return () => clearTimeout(t);
  }, [platform, user?.id]);

  const needInstall = !installed && !read(NEVER);
  const needAlerts = !!user?.id && push && !push.subscribed && push.permission !== "denied" && (push.supported || (ios && !installed));
  if (!open || HIDDEN.test(pathname) || (!needInstall && !needAlerts)) return null;

  const later = () => { write(KEY, String(Date.now())); setOpen(false); };
  const never = () => { write(NEVER, "1"); write(KEY, String(Date.now())); setOpen(false); };
  const install = async () => {
    if (canInstallAndroid) {
      const r = await installAndroid();
      if (r === "accepted") { toast.success("SKOR is on your Home Screen"); later(); }
      return;
    }
    if (ios) { if (showIos) later(); else setShowIos(true); return; }
    later(); window.location.assign("/app");
  };
  const alertsOn = async () => {
    setBusy(true);
    try { await enablePush(user.id); toast.success("Alerts are on. You'll hear goals, lineups and results."); setPush(await getPushState()); if (!needInstall) later(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="asp-wrap" onClick={later}>
      <style>{CSS}</style>
      <div role="dialog" aria-modal="true" aria-labelledby="asp-title" className="asp" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="asp-x" onClick={later} aria-label="Close"><X className="h-5 w-5" /></button>
        <div className="asp-art">
          <div className="asp-brand">
            <img src="/icon-192.png" alt="" width="44" height="44" />
            <h3>Your home for African sport</h3>
            <p>FREE · NO APP STORE</p>
          </div>
          <Previews />
        </div>
        <div className="asp-body">
          <h2 id="asp-title">{needInstall ? "Get the SKOR Africa app" : "Turn on goal alerts"}</h2>
          <p>{needInstall ? "Live scores, goal alerts, tables and player stats from campus courts to national leagues. Opens instantly, under 2 MB, and keeps working on a weak network." : "Kick-off, goals and full time for the teams and players you follow, straight to your lock screen."}</p>
          {needInstall && <div className="asp-chips"><span>⚡ Opens instantly</span><span>🔔 Goal alerts</span><span>📶 Works offline</span><span>🔴 App icon badge</span></div>}
          {showIos && (
            <div className="asp-ios">
              {browser === "safari"
                ? <>Tap <Share className="inline h-4 w-4 -translate-y-0.5 text-[#BFFE00]" /> <b>Share</b> at the bottom of Safari, scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</>
                : <>Open <b>skor.africa</b> in <b>Safari</b>, tap <Share className="inline h-4 w-4 -translate-y-0.5 text-[#BFFE00]" /> <b>Share</b>, then <b>Add to Home Screen</b>.</>}
            </div>
          )}
          {needAlerts && needInstall && !(ios && !installed) && (
            <div className="asp-alert"><Bell className="h-5 w-5 shrink-0 text-[#BFFE00]" /><span className="flex-1 text-sm font-bold">Goal alerts on this device</span>
              <button type="button" onClick={alertsOn} disabled={busy} className="min-h-10 rounded-xl bg-white/10 px-3 text-xs font-black">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Turn on"}</button></div>
          )}
          <div className="asp-actions">
            {needInstall
              ? <><button type="button" className="asp-btn ghost" onClick={never}>Don't show again</button>
                  <button type="button" className="asp-btn main" onClick={install}><Download className="h-4 w-4" />{canInstallAndroid ? "Install now" : ios ? (showIos ? "Got it" : "Add to Home Screen") : "Download now"}</button></>
              : <><button type="button" className="asp-btn ghost" onClick={later}>Not now</button>
                  <button type="button" className="asp-btn main" onClick={alertsOn} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}Turn on alerts</button></>}
          </div>
          {needInstall && !canInstallAndroid && !ios && <p className="mt-3 text-center text-xs text-white/40"><Link to="/app" onClick={later} className="underline underline-offset-4">Install steps for every device</Link></p>}
        </div>
      </div>
    </div>
  );
}
