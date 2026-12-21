import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { getConsentPreferences } from "@/lib/growthMeasurement";
import { useMyPlans } from "@/hooks/useMyPlans";

// Only mounted, configured content placements may request ads.
// Set VITE_ADSENSE_CLIENT in env (e.g. ca-pub-XXXXXXXXXXXXXXXX) to activate real ads

const ENV_CLIENT_ID = import.meta.env.VITE_ADSENSE_CLIENT || "";

const FORMAT_SIZES = {
  leaderboard: { width: "100%", height: 90, label: "728×90 Leaderboard" },
  rectangle: { width: "100%", maxWidth: 336, height: 280, label: "336×280 Rectangle" },
  banner: { width: "100%", height: 60, label: "320×60 Banner" },
  skyscraper: { width: 160, height: 600, label: "160×600 Skyscraper" },
  inline: { width: "100%", height: 250, label: "Responsive Inline" },
};

export default function AdSlot({
  placement = "default",
  format = "inline",
  adSlotId = "",
  className = "",
  showLabel = true,
  onResolved = null,
  height = null,
}) {
  const adRef = useRef(null);
  const [marketingConsent, setMarketingConsent] = useState(() => Boolean(getConsentPreferences()?.marketing));
  useEffect(() => {
    const changed = () => setMarketingConsent(Boolean(getConsentPreferences()?.marketing));
    window.addEventListener("skor:consent-changed", changed);
    return () => window.removeEventListener("skor:consent-changed", changed);
  }, []);
  const sizes = FORMAT_SIZES[format] || FORMAT_SIZES.inline;
  const { data: config } = useQuery({
    queryKey: ["ad-placement", placement],
    queryFn: async () => {
      const [rows, settings] = await Promise.all([
        skor.supabase.from("ad_placements").select("*").eq("placement_key", placement).maybeSingle(),
        skor.entities.SiteSetting.list(),
      ]);
      if (rows.error) throw rows.error;
      const map = Object.fromEntries((settings || []).map(x => [x.key, String(x.value || "").trim()]));
      return { placement: rows.data, clientId: map.adsense_publisher_id || ENV_CLIENT_ID, enabled: map.adsense_enabled === "true" };
    },
    staleTime: 5 * 60 * 1000,
  });
  // site_settings may hold "pub-123…"; AdSense wants "ca-pub-123…".
  const rawClient = String(config?.clientId || ENV_CLIENT_ID || "").trim();
  const clientId = /^pub-\d+$/.test(rawClient) ? `ca-${rawClient}` : rawClient;
  const slotId = adSlotId || config?.placement?.adsense_slot_id || "";
  const adFree = useMyPlans().has("ad_free"); // Athlete Pro, SKOR+ and organiser plans see no adverts
  const enabled = Boolean(config?.enabled && config?.placement?.is_enabled && marketingConsent && !adFree);

  const ready = enabled && /^ca-pub-\d+$/.test(clientId) && /^\d+$/.test(String(slotId));
  useEffect(() => {
    if (!ready || !adRef.current || adRef.current.dataset.adsbygoogleStatus) return;
    let script = document.querySelector('script[src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');
    if (!script) {
      script = document.createElement("script");
      script.id = "skor-adsense";
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
      document.head.appendChild(script);
    }
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (error) { console.warn('[SKOR ad placement]', error); }
  }, [ready, clientId, slotId]);

  useEffect(() => {
    if (!onResolved || config === undefined) return;
    if (!ready) { onResolved(false); return; }
    const node = adRef.current;
    if (!node) return;
    // AdSense marks an empty unit data-ad-status="unfilled"; the parent then shows its fallback.
    const check = () => { const st = node.getAttribute("data-ad-status"); if (st === "unfilled") onResolved(false); else if (st === "filled") onResolved(true); };
    const mo = new MutationObserver(check); mo.observe(node, { attributes: true, attributeFilter: ["data-ad-status"] });
    const timer = setTimeout(() => { if (!node.getAttribute("data-ad-status")) onResolved(false); }, 8000);
    return () => { mo.disconnect(); clearTimeout(timer); };
  }, [onResolved, ready, config]);

  // Loading, failed, disabled and incomplete placements occupy no page space.
  if (!ready) return null;

  // Real AdSense ad
  return (
    <div className={className} data-ad-placement={placement}>
      <ins
        ref={adRef}
        className="adsbygoogle"
        style={{ display: "block", width: sizes.width, height: height || sizes.height }}
        data-ad-client={clientId}
        data-ad-slot={slotId}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
