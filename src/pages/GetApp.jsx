import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Check, Download, MoreVertical, PlusSquare, Share, Smartphone, WifiOff, Zap } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { detectPlatform, getInstallPrompt, iosBrowser, isStandaloneApp, onInstallAvailability, promptInstall } from "@/lib/installPrompt";

const APP_URL = "https://skor.africa/app";

/** Public download page: the one link to share for "get the SKOR app". */
export default function GetApp() {
  usePageMeta({ title: "Get the SKOR Africa app", description: "Install SKOR Africa free on Android, iPhone or computer. Live scores, alerts and your competitions, fast on any network. No app store needed." });
  const [platform, setPlatform] = useState("desktop");
  const [tab, setTab] = useState(null);
  const [canPrompt, setCanPrompt] = useState(!!getInstallPrompt());
  const [qr, setQr] = useState("");
  const installed = isStandaloneApp();

  useEffect(() => { const p = detectPlatform(); setPlatform(p); setTab(p); }, []);
  useEffect(() => onInstallAvailability(() => setCanPrompt(!!getInstallPrompt())), []);
  useEffect(() => {
    if (platform !== "desktop") return;
    import("qrcode").then(({ default: QR }) => QR.toDataURL(APP_URL, { margin: 1, width: 360, color: { dark: "#070B08", light: "#FFFFFF" } })).then(setQr).catch(() => {});
  }, [platform]);

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === "accepted") toast.success("SKOR is installed. Open it from your Home Screen.");
    else if (outcome === "unavailable") toast.message("Use the steps below to install SKOR on this device.");
  };

  const ios = iosBrowser();
  const steps = {
    android: [
      [MoreVertical, "Open SKOR in Chrome and tap the ⋮ menu (top right)."],
      [Download, "Tap “Install app” or “Add to Home screen”."],
      [Check, "Tap “Install”. SKOR appears with your other apps."],
    ],
    ios: ios === "safari" ? [
      [Share, "In Safari, tap the Share button (square with an arrow) at the bottom."],
      [PlusSquare, "Scroll down and tap “Add to Home Screen”."],
      [Check, "Tap “Add”. Open SKOR from your Home Screen to turn on alerts."],
    ] : [
      [Share, ios === "in-app" ? "You are inside another app’s browser. Tap ⋯ and choose “Open in Safari”." : "Tap the Share button in the address bar (or open skor.africa in Safari)."],
      [PlusSquare, "Tap “Add to Home Screen”."],
      [Check, "Tap “Add”. Open SKOR from your Home Screen."],
    ],
    desktop: [
      [Download, "In Chrome or Edge, click the install icon at the right of the address bar."],
      [Check, "Click “Install”. SKOR opens in its own window and stays in your dock or Start menu."],
      [Smartphone, "On your phone? Scan the code to open this page there."],
    ],
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <section className="overflow-hidden rounded-[2rem] border border-primary/25 bg-gradient-to-br from-primary/15 via-card to-card p-6 sm:p-10">
        <div className="grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="text-xs font-black uppercase tracking-[.25em] text-primary">Free · No app store needed</p>
            <h1 className="mt-3 font-heading text-5xl leading-[.95] sm:text-7xl">SKOR AFRICA<br /><span className="text-primary">ON YOUR PHONE.</span></h1>
            <p className="mt-4 max-w-md text-muted-foreground">Live scores, goal alerts, fixtures and your competitions. Opens in a second, uses little data and keeps working when the network drops.</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {installed ? (
                <span className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary/15 px-5 font-bold text-primary"><Check className="h-5 w-5" />You’re using the app</span>
              ) : canPrompt ? (
                <button type="button" onClick={install} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-black text-primary-foreground shadow-[0_10px_30px_rgba(191,254,0,.25)]"><Download className="h-5 w-5" />Install SKOR</button>
              ) : (
                <a href="#how" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-black text-primary-foreground"><Download className="h-5 w-5" />How to install</a>
              )}
              <span className="text-xs text-muted-foreground">Under 2 MB · Android, iPhone and computer</span>
            </div>
          </div>
          <div className="flex justify-center">
            {platform === "desktop" && qr ? (
              <figure className="rounded-3xl bg-white p-4 text-center shadow-xl"><img src={qr} alt="QR code that opens skor.africa/app" width="200" height="200" className="h-48 w-48" /><figcaption className="mt-2 text-xs font-bold text-black">Scan to install on your phone</figcaption></figure>
            ) : (
              <img src="/screenshots/narrow-home.jpg" alt="SKOR Africa app home screen" width="240" height="520" loading="lazy" className="h-auto w-48 rounded-[1.8rem] border-4 border-white/10 shadow-2xl sm:w-56" />
            )}
          </div>
        </div>
      </section>

      <section className="mt-8 grid gap-3 sm:grid-cols-3">
        {[[Bell, "Goal and result alerts", "For the teams and competitions you follow."], [WifiOff, "Works on weak networks", "Pages you opened stay readable offline."], [Zap, "Fast, one tap away", "Straight from your Home Screen, full screen."]].map(([Icon, t, d]) => (
          <div key={t} className="rounded-2xl border border-border bg-card p-5"><Icon className="h-5 w-5 text-primary" /><p className="mt-3 font-bold">{t}</p><p className="text-sm text-muted-foreground">{d}</p></div>
        ))}
      </section>

      <section id="how" className="mt-8 scroll-mt-24 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h2 className="font-heading text-3xl">How to install</h2>
        <div role="tablist" aria-label="Device" className="mt-4 inline-flex rounded-xl border border-border p-1">
          {[["android", "Android"], ["ios", "iPhone"], ["desktop", "Computer"]].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`min-h-10 rounded-lg px-4 text-sm font-bold ${tab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{label}</button>
          ))}
        </div>
        <ol className="mt-5 space-y-3">
          {(steps[tab || "android"] || []).map(([Icon, text], i) => (
            <li key={i} className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-black text-primary">{i + 1}</span><span className="flex min-h-9 items-center gap-2 text-sm"><Icon className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />{text}</span></li>
          ))}
        </ol>
        {tab === "ios" && <p className="mt-4 rounded-xl bg-secondary/50 p-3 text-xs text-muted-foreground">On iPhone, alerts work once SKOR is on your Home Screen (iOS 16.4 or newer).</p>}
      </section>

      <p className="mt-6 text-center text-sm text-muted-foreground">Share this page: <Link to="/app" className="font-semibold text-primary">skor.africa/app</Link></p>
    </div>
  );
}
