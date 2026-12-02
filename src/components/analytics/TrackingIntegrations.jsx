import React, { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { getConsentPreferences } from "@/lib/growthMeasurement";

const SCRIPT_IDS = ["skor-ga", "skor-gtm", "skor-meta-pixel", "skor-tiktok-pixel", "skor-adsense", "skor-google-ads"];
const META_KEYS = {
  google_sc_verification: "google-site-verification",
  meta_verification: "facebook-domain-verification",
  bing_verification: "msvalidate.01",
  pinterest_verification: "p:domain_verify",
};

function addScript(id, src, code = "") {
  if (document.getElementById(id)) return;
  if (id === "skor-adsense" && document.querySelector('script[src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]')) return;
  const script = document.createElement("script");
  script.id = id;
  if (src) {
    script.async = true;
    script.src = src;
  }
  if (code) script.textContent = code;
  document.head.appendChild(script);
}

export default function TrackingIntegrations() {
  const [consentVersion, setConsentVersion] = React.useState(0);
  const { data: records = [] } = useQuery({
    queryKey: ["tracking-site-settings"],
    queryFn: () => skor.entities.SiteSetting.list(),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const changed = () => setConsentVersion(v => v + 1);
    window.addEventListener("skor:consent-changed", changed);
    return () => window.removeEventListener("skor:consent-changed", changed);
  }, []);

  useEffect(() => {
    const settings = Object.fromEntries(records.map(record => [record.key, String(record.value || "").trim()]));
    window.__SKOR_TRACKING_SETTINGS__ = settings;
    const consent = getConsentPreferences() || { analytics: false, marketing: false };

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
    window.gtag("consent", "default", {
      analytics_storage: consent.analytics ? "granted" : "denied",
      ad_storage: consent.marketing ? "granted" : "denied",
      ad_user_data: consent.marketing ? "granted" : "denied",
      ad_personalization: consent.marketing ? "granted" : "denied",
      wait_for_update: 500,
    });

    for (const [key, name] of Object.entries(META_KEYS)) {
      const value = settings[key];
      let meta = document.querySelector(`meta[name="${name}"]`);
      if (!value) {
        meta?.remove();
        continue;
      }
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("name", name);
        document.head.appendChild(meta);
      }
      meta.setAttribute("content", value);
    }

    const defaultTitle = settings.site_title;
    const defaultDescription = settings.meta_description;
    const defaultImage = settings.og_image;
    if (defaultTitle && ["Skôr Africa", "Skor Africa"].includes(document.title)) document.title = defaultTitle;
    if (defaultDescription) {
      const description = document.querySelector('meta[name="description"]');
      if (description) description.setAttribute("content", defaultDescription);
    }
    if (defaultImage?.startsWith("https://")) {
      const image = document.querySelector('meta[property="og:image"]');
      if (image) image.setAttribute("content", defaultImage);
    }

    const gaId = settings.ga_measurement_id;
    if (consent.analytics && /^G-[A-Z0-9]+$/i.test(gaId || "")) {
      addScript("skor-ga", `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`);
      window.gtag("js", new Date());
      window.gtag("config", gaId);
    }

    const gtmId = settings.gtm_id;
    if ((consent.analytics || consent.marketing) && /^GTM-[A-Z0-9]+$/i.test(gtmId || "")) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      addScript("skor-gtm", `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`);
    }

    const metaPixelId = settings.meta_pixel_id;
    if (consent.marketing && /^\d{5,30}$/.test(metaPixelId || "")) {
      addScript("skor-meta-pixel", "", `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${metaPixelId}');fbq('track','PageView');`);
    }

    const tiktokId = settings.tiktok_pixel_id;
    if (consent.marketing && /^[A-Z0-9]{5,30}$/i.test(tiktokId || "")) {
      addScript("skor-tiktok-pixel", "", `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie'];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var i='https://analytics.tiktok.com/i18n/pixel/events.js',o=d.createElement('script');o.type='text/javascript';o.async=!0;o.src=i+'?sdkid='+e+'&lib='+t;var a=d.getElementsByTagName('script')[0];a.parentNode.insertBefore(o,a)};ttq.load('${tiktokId}');ttq.page()}(window,document,'ttq');`);
    }

    const adsId = settings.google_ads_conversion_id;
    if (consent.marketing && /^AW-\d+$/.test(adsId || "")) {
      addScript("skor-google-ads", `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(adsId)}`);
      window.gtag("js", new Date());
      window.gtag("config", adsId);
    }

    window.gtag("consent", "update", {
      analytics_storage: consent.analytics ? "granted" : "denied",
      ad_storage: consent.marketing ? "granted" : "denied",
      ad_user_data: consent.marketing ? "granted" : "denied",
      ad_personalization: consent.marketing ? "granted" : "denied",
    });
  }, [records, consentVersion]);

  useEffect(() => () => {
    SCRIPT_IDS.forEach(id => document.getElementById(id)?.remove());
  }, []);

  return null;
}
