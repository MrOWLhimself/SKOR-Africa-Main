import { skor } from "@/api/skorClient";

function getOrCreateSessionId() {
  const key = "skor_session_id";
  let sid = localStorage.getItem(key);
  if (!sid) {
    sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(key, sid);
  }
  return sid;
}

function getReferrerSource() {
  const ref = document.referrer;
  if (!ref) return "direct";
  if (ref.includes("wa.me") || ref.includes("whatsapp.com")) return "whatsapp";
  if (ref.includes("instagram.com")) return "instagram";
  if (ref.includes("twitter.com") || ref.includes("t.co")) return "twitter";
  if (ref.includes("facebook.com")) return "facebook";
  return "other";
}

function getDeviceType() {
  const ua = navigator.userAgent;
  if (/tablet|ipad|playbook|silk/i.test(ua)) return "tablet";
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  return "desktop";
}

// Track time spent on a page view by recording start time and updating on unload
let _currentViewId = null;
let _startTime = null;

function attachTimeSpentTracker(viewId, sessionId) {
  _currentViewId = viewId;
  _startTime = Date.now();

  const handleUnload = () => {
    if (!_currentViewId || !_startTime) return;
    const seconds = Math.round((Date.now() - _startTime) / 1000);
    if (seconds < 2) return;
    // Use sendBeacon for reliability on unload
    // We can't call the SDK here so we patch via a simple beacon approach stored in localStorage
    // to be picked up on next load and flushed
    const pending = JSON.parse(localStorage.getItem("skor_time_spent") || "[]");
    pending.push({ id: _currentViewId, sessionId, seconds });
    localStorage.setItem("skor_time_spent", JSON.stringify(pending.slice(-20))); // keep last 20
  };

  window.removeEventListener("beforeunload", handleUnload);
  window.addEventListener("beforeunload", handleUnload);
}

async function flushPendingTimeSpent() {
  const pending = JSON.parse(localStorage.getItem("skor_time_spent") || "[]");
  if (pending.length === 0) return;
  localStorage.removeItem("skor_time_spent");
  for (const entry of pending) {
    await skor.supabase.rpc("update_public_tournament_page_view_time", {
      p_view_id: entry.id,
      p_session_id: entry.sessionId,
      p_seconds: entry.seconds,
    }).catch(() => null);
  }
}

export async function trackPageView(tournamentId, section, user) {
  // Flush any pending time-spent updates from previous session
  flushPendingTimeSpent().catch(() => null);

  try {
    const sessionId = getOrCreateSessionId();
    const { data: recordId, error } = await skor.supabase.rpc("track_public_tournament_page_view", {
      p_tournament_id: tournamentId,
      p_session_id: sessionId,
      p_page_section: section.toLowerCase(),
      p_referrer: getReferrerSource(),
      p_device_type: getDeviceType(),
      p_viewed_at: new Date().toISOString(),
    });
    if (error) throw error;
    if (recordId) {
      attachTimeSpentTracker(recordId, sessionId);
    }
  } catch {
    // Non-blocking — silently ignore tracking errors
  }
}