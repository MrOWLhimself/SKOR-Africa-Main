/* global navigator */
// Red count on the installed app's icon (Home Screen / dock / taskbar).
// Supported by installed PWAs on iPhone/iPad (iOS 16.4+ with notifications allowed), Windows, macOS and ChromeOS.
// Android launchers draw their own dot from the notifications that are showing, so this is a quiet no-op there.
export function setAppBadgeCount(count) {
  try {
    if (typeof navigator === "undefined") return;
    const n = Math.max(0, Number(count) || 0);
    if (n > 0 && navigator.setAppBadge) navigator.setAppBadge(n).catch(() => {});
    else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
  } catch { /* not supported */ }
}

export const clearAppBadge = () => setAppBadgeCount(0);

// Tell the service worker the real unread count so pushes that arrive later count up from the right number.
export function shareUnreadWithServiceWorker(count) {
  try { navigator.serviceWorker?.controller?.postMessage({ type: "skor-unread", count: Math.max(0, Number(count) || 0) }); } catch { /* no worker */ }
}

// Close SKOR alerts still sitting in the phone's notification tray. Android draws the red dot on the app icon
// while any are there, so opening the inbox clears it, the way chat apps do.
export function clearTrayNotifications() {
  try { navigator.serviceWorker?.getRegistration().then((r) => r?.getNotifications()).then((list) => (list || []).forEach((n) => n.close())).catch(() => {}); } catch { /* not supported */ }
}
