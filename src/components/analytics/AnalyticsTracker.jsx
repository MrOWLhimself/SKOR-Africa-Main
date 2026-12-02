import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import {
  detectTrafficSource,
  getBrowserName,
  getDeviceType,
  getEntityFromPath,
  getMaxScrollDepth,
  getOrCreateSession,
  getOSName,
  getPageType,
  getUTMData,
  getVisitorId,
  hasAnalyticsConsent,
  incrementSessionPageViews,
  isReturningVisitor,
  setSessionRecordId,
} from "@/utils/analytics";
import { captureGrowthAttribution, getConsentPreferences } from "@/lib/growthMeasurement";
import { isOnline, subscribeNetworkState } from "@/lib/networkState";

// Device time zone and language let the server tell the visitor's country without location permission.
const deviceLocale = () => { try { return { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "", language: navigator.language || "" }; } catch { return { timezone: "", language: "" }; } };
const HEARTBEAT_SECONDS = 60;
let analyticsBlockedUntil = 0;
const analyticsAvailable = () => Date.now() >= analyticsBlockedUntil;
async function sendAnalytics(body) {
  if (!analyticsAvailable()) return { data: null, error: null };
  const result = await supabase.functions.invoke("public_analytics", { body });
  if (result.error?.context?.status === 429) analyticsBlockedUntil = Date.now() + 5 * 60_000;
  return result;
}

// Every file the site saves (cards, ZIPs, PDFs, sheets) goes through an <a download> link, either clicked
// by the visitor or clicked in code. Count each once as a "download" event with its file type and page.
function fileKind(name = "") { const m = String(name).toLowerCase().match(/\.([a-z0-9]{2,5})(?:$|\?)/); return m ? m[1] : "file"; }
function reportDownload(anchor) {
  if (!anchor || anchor.__skorDownloadCounted) return;
  anchor.__skorDownloadCounted = true;
  setTimeout(() => { anchor.__skorDownloadCounted = false; }, 1500);
  const name = anchor.getAttribute("download") || "";
  void trackCustomEvent("download", { file_type: fileKind(name || anchor.href), file_name: name.slice(0, 120) });
}
let downloadTrackingInstalled = false;
function installDownloadTracking() {
  if (downloadTrackingInstalled || typeof window === "undefined") return;
  downloadTrackingInstalled = true;
  const proto = window.HTMLAnchorElement?.prototype;
  if (proto) {
    const nativeClick = proto.click;
    proto.click = function trackedClick(...args) { if (this.hasAttribute?.("download")) reportDownload(this); return nativeClick.apply(this, args); };
    const nativeDispatch = proto.dispatchEvent;
    proto.dispatchEvent = function trackedDispatch(event) { if (event?.type === "click" && this.hasAttribute?.("download")) reportDownload(this); return nativeDispatch.call(this, event); };
  }
  document.addEventListener("click", (e) => { const a = e.target?.closest?.("a[download]"); if (a) reportDownload(a); }, true);
}

export default function AnalyticsTracker() {
  const location = useLocation();
  const { user } = useAuth();
  const userRef = useRef(user);
  userRef.current = user;
  const pageStartedAt = useRef(Date.now());
  const maxScrollDepth = useRef(0);
  const currentPageViewId = useRef(null);

  useEffect(() => { installDownloadTracking(); }, []);

  useEffect(() => {
    captureGrowthAttribution();
  }, [location.pathname, location.search]);

  // Cookie-free count for visitors who have not accepted analytics: page, page type, source and device only.
  // Nothing is stored on the device and no visitor or session ID is sent.
  useEffect(() => {
    if (import.meta.env.DEV || hasAnalyticsConsent() || location.pathname.startsWith("/admin")) return;
    if (!isOnline() || !analyticsAvailable()) return;
    if (/bot|crawler|spider|slurp|headless|lighthouse/i.test(navigator.userAgent || "")) return;
    const entity = getEntityFromPath(location.pathname, location.search);
    const consent = getConsentPreferences();
    sendAnalytics({
      action: "anon_view",
      page_path: location.pathname,
      page_type: getPageType(location.pathname),
      entity_type: entity.entity_type || "",
      entity_id: entity.entity_id || "",
      traffic_source: detectTrafficSource(),
      device_type: getDeviceType(),
      consent_state: consent && consent.analytics === false ? "rejected" : "none",
      ...deviceLocale(),
    }).catch(() => null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    if (!hasAnalyticsConsent()) return;
    if (location.pathname.startsWith("/admin")) return;

    let mounted = true;
    let pageViewInFlight = false;
    let pageViewAttempted = false;
    const fullPath = `${location.pathname}${location.search}`;
    const visitorId = getVisitorId();
    const session = getOrCreateSession(fullPath);
    const pageViews = incrementSessionPageViews();
    const entity = getEntityFromPath(location.pathname, location.search);
    const utm = getUTMData();

    pageStartedAt.current = Date.now();
    maxScrollDepth.current = getMaxScrollDepth();
    currentPageViewId.current = null;

    const pageType = getPageType(location.pathname);

    const commonPayload = {
      session_id: session.sessionId,
      visitor_id: visitorId,
      user_id: userRef.current?.id || userRef.current?.email || "",
      page_path: fullPath,
      page_title: document.title || "Skôr Africa",
      page_type: pageType,
      entity_type: entity.entity_type,
      entity_id: entity.entity_id,
      entity_name: "",
      referrer: document.referrer || "",
      traffic_source: detectTrafficSource(),
      device_type: getDeviceType(),
      browser: getBrowserName(),
      os: getOSName(),
      ...deviceLocale(),
      country: "Unknown",
      region: "Unknown",
      city: "Unknown",
    };

    async function recordPageView() {
      if (!isOnline() || !analyticsAvailable() || pageViewInFlight || pageViewAttempted) return;
      pageViewInFlight = true;
      pageViewAttempted = true;
      try {
        // PageView: created_date is the CANONICAL timestamp for analytics calculations.
        // entered_at is set here and updated on exit. DO NOT use entered_at for date filtering in admin.
        const { data, error } = await sendAnalytics({
          action: "page_view",
          ...commonPayload,
          scroll_depth: maxScrollDepth.current,
          ...utm,
          screen_width: window.innerWidth,
          screen_height: window.innerHeight,
          is_returning: isReturningVisitor(),
          first_page: session.firstPage,
          started_at: new Date(session.startedAt).toISOString(),
          duration_seconds: Math.max(0, Math.round((Date.now() - session.startedAt) / 1000)),
          page_views: pageViews,
        });
        if (error) throw error;

        if (mounted) currentPageViewId.current = data?.page_view_id || null;
        setSessionRecordId(data?.session_record_id);
      } catch (error) {
        if (analyticsAvailable()) console.warn("Analytics tracking failed", error);
      } finally {
        pageViewInFlight = false;
      }
    }

    recordPageView();
    const unsubscribeNetwork = subscribeNetworkState(({ online }) => {
      if (online && mounted && !currentPageViewId.current) recordPageView();
    });

    const handleScroll = () => {
      maxScrollDepth.current = Math.max(maxScrollDepth.current, getMaxScrollDepth());
    };

    const heartbeat = setInterval(() => {
      if (session.sessionId && isOnline() && analyticsAvailable()) {
        sendAnalytics({
          action: "heartbeat",
          session_id: session.sessionId,
          visitor_id: visitorId,
          duration_seconds: Math.max(0, Math.round((Date.now() - session.startedAt) / 1000)),
          page_views: Number(localStorage.getItem("skor_session_page_views") || pageViews),
          last_page: fullPath,
        }).catch(() => null);
      }
    }, HEARTBEAT_SECONDS * 1000);

    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      mounted = false;
      clearInterval(heartbeat);
      window.removeEventListener("scroll", handleScroll);
      unsubscribeNetwork();

      const timeOnPage = Math.round((Date.now() - pageStartedAt.current) / 1000);
      if (!hasAnalyticsConsent() || location.pathname.startsWith("/admin")) return;

      // Mark page as engaged / not bounce on exit
      if (currentPageViewId.current && isOnline() && analyticsAvailable()) {
        sendAnalytics({
          action: "page_exit",
          page_view_id: currentPageViewId.current,
          visitor_id: visitorId,
          time_on_page_seconds: timeOnPage,
          scroll_depth: maxScrollDepth.current,
          is_bounce: timeOnPage < 10,
        }).catch(() => null);
      }
    };
  }, [location.pathname, location.search]);

  return null;
}

export async function trackCustomEvent(eventType, metadata = {}) {
  if (!hasAnalyticsConsent() || !isOnline() || !analyticsAvailable()) return null;

  const fullPath = `${window.location.pathname}${window.location.search}`;
  const visitorId = getVisitorId();
  const session = getOrCreateSession(fullPath);
  const entity = getEntityFromPath(window.location.pathname, window.location.search);
  const nowIso = new Date().toISOString();

  const { data, error } = await sendAnalytics({
    action: "custom_event",
    session_id: session.sessionId,
    visitor_id: visitorId,
    event_type: eventType,
    page_path: fullPath,
    page_title: document.title || "Skôr Africa",
    page_type: getPageType(window.location.pathname),
    entity_type: metadata.entity_type || entity.entity_type,
    entity_id: metadata.entity_id || entity.entity_id,
    entity_name: metadata.entity_name || "",
    referrer: document.referrer || "",
    traffic_source: detectTrafficSource(),
    device_type: getDeviceType(),
    browser: getBrowserName(),
    os: getOSName(),
    ...deviceLocale(),
    metadata: JSON.stringify(metadata),
    created_at: nowIso,
  });
  const consent = getConsentPreferences();
  if (consent?.analytics) window.gtag?.("event", eventType, metadata);
  if (consent?.marketing) {
    window.fbq?.("trackCustom", eventType, metadata);
    window.ttq?.track?.(eventType, metadata);
  }
  return error ? null : data;
}
