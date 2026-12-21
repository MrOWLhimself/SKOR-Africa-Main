// Captures the browser's one-time install prompt as early as possible.
// Chrome fires `beforeinstallprompt` once, soon after load. The install UI is lazy-loaded, so it
// used to miss the event and the Install button could do nothing. This module is imported by
// main.jsx before React renders; the hook and the install buttons read from here.
let pending = null;
let installed = false;
const EVENT = "skor-install-availability";

export function installPromptListeners() {
  if (typeof window === "undefined" || window.__skorInstallListening) return;
  window.__skorInstallListening = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pending = event;
    window.dispatchEvent(new Event(EVENT));
  });
  window.addEventListener("appinstalled", () => {
    pending = null;
    installed = true;
    window.dispatchEvent(new Event(EVENT));
  });
}

export const getInstallPrompt = () => pending;
export const wasJustInstalled = () => installed;

export function onInstallAvailability(fn) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

/** Shows the browser's install dialog. Returns "accepted", "dismissed" or "unavailable". */
export async function promptInstall() {
  const prompt = pending;
  if (!prompt) return "unavailable";
  pending = null;
  window.dispatchEvent(new Event(EVENT));
  try {
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    return outcome;
  } catch {
    return "unavailable";
  }
}

export function isStandaloneApp() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

export function detectPlatform() {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

/** iPhone browsers other than Safari cannot add to the Home Screen on older iOS. */
export function iosBrowser() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent || "";
  if (/CriOS/i.test(ua)) return "chrome";
  if (/FxiOS/i.test(ua)) return "firefox";
  if (/FBAN|FBAV|Instagram|Line\//i.test(ua)) return "in-app";
  return "safari";
}
