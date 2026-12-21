/* global window, navigator, document, CustomEvent, console */
const UPDATE_EVENT = 'skor:pwa-update-ready';
const INSTALLED_EVENT = 'skor:pwa-installed';
const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
let lastUpdateCheckAt = 0;
const CRITICAL_ROUTE_PATTERNS = [
  /^\/match-day(?:\/|$)/i,
  /^\/analyst\/matches(?:\/|$)/i,
  /^\/referee(?:\/|$)/i,
  /^\/match-operator(?:\/|$)/i,
];

function isCriticalMatchRoute(pathname = window.location.pathname) {
  return CRITICAL_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
}

let pendingUpdate = null; // kept so a listener that mounts after the event still hears about the waiting build

function emit(name, detail = {}) {
  if (name === UPDATE_EVENT) pendingUpdate = detail;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function requestActivation(worker) {
  if (!worker) return;
  worker.postMessage({ type: 'SKIP_WAITING' });
}

export function registerSkorPWA() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);

  let refreshing = false;
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // First installation is not a release change and must not reload the launch.
    if (!hadController) { hadController = true; return; }
    if (refreshing) return;
    refreshing = true;
    // Never force-refresh an active match operation screen. The next natural
    // navigation/reload will pick up the new build.
    if (!isCriticalMatchRoute()) window.location.reload();
  });

  return navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then((registration) => {
      const handleWaitingWorker = (worker) => {
        if (!worker) return;
        emit(UPDATE_EVENT, {
          registration,
          criticalRoute: isCriticalMatchRoute(),
          activate: () => requestActivation(worker),
        });

        // Never activate a new build merely because the tab became visible.
        // Activation is explicit through the update-ready event so returning to
        // SKOR after switching apps does not reload the current page.
      };

      if (registration.waiting) handleWaitingWorker(registration.waiting);

      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            handleWaitingWorker(worker);
          }
        });
      });

      // A brief app/tab switch must not trigger an update cycle. At most,
      // check after a long absence, and keep any discovered build waiting until
      // the user explicitly activates it.
      const checkForUpdate = () => {
        const now = Date.now();
        if (now - lastUpdateCheckAt < UPDATE_CHECK_INTERVAL_MS) return;
        lastUpdateCheckAt = now;
        registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
      window.addEventListener('online', checkForUpdate);
      emit(INSTALLED_EVENT, { registration });
      return registration;
    })
    .catch((error) => {
      console.error('[SKOR PWA] Service worker registration failed', error);
      return null;
    });
}

export function listenForPWAUpdate(callback) {
  if (pendingUpdate) setTimeout(() => callback(pendingUpdate), 0);
  const handler = (event) => callback(event.detail);
  window.addEventListener(UPDATE_EVENT, handler);
  return () => window.removeEventListener(UPDATE_EVENT, handler);
}

export { isCriticalMatchRoute };
