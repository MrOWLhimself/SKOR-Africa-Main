import { supabase } from "@/lib/supabase";
import { getOrCreateSession, getUTMData, getVisitorId } from "@/utils/analytics";

const CONSENT_KEY = "skor_consent_preferences";
const REFERRAL_KEY = "skor_referral_code";

export function getConsentPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    if (saved && typeof saved === "object") return { necessary: true, analytics: Boolean(saved.analytics), marketing: Boolean(saved.marketing) };
  } catch { /* unavailable storage */ }
  const legacy = localStorage.getItem("skor_analytics_consent");
  return legacy ? { necessary: true, analytics: legacy === "accepted", marketing: false } : null;
}

export function saveConsentPreferences(preferences) {
  const value = { necessary: true, analytics: Boolean(preferences.analytics), marketing: Boolean(preferences.marketing), updated_at: new Date().toISOString() };
  localStorage.setItem(CONSENT_KEY, JSON.stringify(value));
  localStorage.setItem("skor_analytics_consent", value.analytics ? "accepted" : "rejected");
  window.dispatchEvent(new CustomEvent("skor:consent-changed", { detail: value }));
  return value;
}

export async function growthAction(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke("growth-measurement-v1", { body: { action, ...payload } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function captureGrowthAttribution() {
  const params = new URLSearchParams(window.location.search);
  const referral = (params.get("ref") || params.get("referral") || localStorage.getItem(REFERRAL_KEY) || "").trim().toUpperCase();
  if (referral) localStorage.setItem(REFERRAL_KEY, referral);
  const utm = getUTMData();
  if (!referral && !utm.utm_campaign && !utm.utm_source) return null;
  const path = `${window.location.pathname}${window.location.search}`;
  const session = getOrCreateSession(path);
  return growthAction("track_attribution", {
    visitor_id: getVisitorId(),
    session_id: session.sessionId,
    referral_code: referral,
    landing_path: path,
    utm_source: utm.utm_source,
    utm_medium: utm.utm_medium,
    utm_campaign: utm.utm_campaign,
    utm_content: params.get("utm_content") || "",
  }).catch(() => null);
}

export async function recordGrowthConversion(eventName, { valueMinor = 0, currency = "NGN", ...metadata } = {}) {
  const referral = localStorage.getItem(REFERRAL_KEY) || "";
  const result = await growthAction("conversion", {
    event_name: eventName,
    value_minor: valueMinor,
    currency,
    visitor_id: getVisitorId(),
    referral_code: referral,
    metadata,
  }).catch(() => null);
  window.gtag?.("event", eventName, { value: Number(valueMinor || 0) / 100, currency, ...metadata });
  const tracking = window.__SKOR_TRACKING_SETTINGS__ || {};
  const adsId = tracking.google_ads_conversion_id;
  const label = eventName === "subscribe"
    ? tracking.google_ads_conversion_label_subscription
    : ["registration_completed","competition_created","organizer_created"].includes(eventName)
      ? tracking.google_ads_conversion_label_registration
      : "";
  if (/^AW-\d+$/.test(adsId || "") && label && getConsentPreferences()?.marketing) {
    window.gtag?.("event", "conversion", { send_to: `${adsId}/${label}`, value: Number(valueMinor || 0) / 100, currency, transaction_id: metadata.payment_reference || metadata.entity_id || "" });
  }
  window.fbq?.("trackCustom", eventName, { value: Number(valueMinor || 0) / 100, currency, ...metadata });
  window.ttq?.track?.(eventName, { value: Number(valueMinor || 0) / 100, currency, ...metadata });
  return result;
}

export function trackedWhatsAppUrl({ url = window.location.href, text = "", source = "whatsapp", campaign = "organic_share" } = {}) {
  const target = new URL(url, window.location.origin);
  target.searchParams.set("utm_source", source);
  target.searchParams.set("utm_medium", "social_share");
  target.searchParams.set("utm_campaign", campaign);
  const referral = localStorage.getItem(REFERRAL_KEY);
  if (referral) target.searchParams.set("ref", referral);
  return `https://wa.me/?text=${encodeURIComponent(`${text}${text ? "\n\n" : ""}${target.toString()}`)}`;
}
