import { useState, useEffect, useCallback } from "react";

let pendingInstallPrompt = null;
const INSTALL_EVENT = 'skor-install-availability';
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pendingInstallPrompt = event;
    window.dispatchEvent(new Event(INSTALL_EVENT));
  });
  window.addEventListener('appinstalled', () => {
    pendingInstallPrompt = null;
    window.dispatchEvent(new Event(INSTALL_EVENT));
  });
}

const storage = {
  get: key => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* Storage may be blocked. */ } },
};
const DISMISSED_KEY = "skor_pwa_dismissed";
const VISIT_COUNT_KEY = "skor_visit_count";
const DISMISS_DURATION_DAYS = 7;

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isAndroid() {
  return /android/i.test(navigator.userAgent);
}

function isMobile() {
  return isIOS() || isAndroid();
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
}

function wasDismissedRecently() {
  const ts = storage.get(DISMISSED_KEY);
  if (!ts) return false;
  const days = (Date.now() - parseInt(ts, 10)) / (1000 * 60 * 60 * 24);
  return days < DISMISS_DURATION_DAYS;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(pendingInstallPrompt);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [platform, setPlatform] = useState("unknown"); // "ios" | "android" | "desktop"

  // Increment visit count on mount
  useEffect(() => {
    const count = parseInt(storage.get(VISIT_COUNT_KEY) || "0", 10) + 1;
    storage.set(VISIT_COUNT_KEY, String(count));
  }, []);

  // Detect platform
  useEffect(() => {
    if (isStandalone()) setIsInstalled(true);
    if (isIOS()) setPlatform("ios");
    else if (isAndroid()) setPlatform("android");
    else setPlatform("desktop");
  }, []);

  // All install surfaces share the browser's single-use prompt.
  useEffect(() => {
    const sync = () => setDeferredPrompt(pendingInstallPrompt);
    const installed = () => { setIsInstalled(true); setShowPrompt(false); };
    sync();
    window.addEventListener(INSTALL_EVENT, sync);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener(INSTALL_EVENT, sync);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  // Auto-show after 60 seconds on mobile if eligible
  useEffect(() => {
    if (isInstalled || !isMobile() || wasDismissedRecently()) return;
    if (platform === 'android' && !deferredPrompt) return;
    const timer = setTimeout(() => { setShowPrompt(true); }, 60_000);
    return () => clearTimeout(timer);
  }, [isInstalled, platform, deferredPrompt]);

  // Show after 2+ visits on mobile
  useEffect(() => {
    if (isInstalled || !isMobile() || wasDismissedRecently()) return;
    if (platform === 'android' && !deferredPrompt) return;
    const count = parseInt(storage.get(VISIT_COUNT_KEY) || "0", 10);
    if (count >= 2) {
      const timer = setTimeout(() => setShowPrompt(true), 3000);
      return () => clearTimeout(timer);
    }
  }, [isInstalled, platform, deferredPrompt]);

  const triggerPrompt = useCallback(() => {
    if (isInstalled || !isMobile() || wasDismissedRecently()) return;
    setShowPrompt(true);
  }, [isInstalled]);

  const dismiss = useCallback(() => {
    setShowPrompt(false);
    storage.set(DISMISSED_KEY, String(Date.now()));
  }, []);

  const installAndroid = useCallback(async () => {
    const prompt = pendingInstallPrompt;
    if (!prompt) return "unavailable";
    pendingInstallPrompt = null;
    window.dispatchEvent(new Event(INSTALL_EVENT));
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      setShowPrompt(false);
      return outcome;
    } catch {
      return "unavailable";
    } finally { setDeferredPrompt(null); }
  }, []);

  return {
    showPrompt,
    setShowPrompt,
    platform,
    isInstalled,
    isStandalone: isStandalone(),
    triggerPrompt,
    dismiss,
    installAndroid,
    canInstallAndroid: !!deferredPrompt,
  };
}