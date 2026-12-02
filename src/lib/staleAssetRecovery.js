// After a new release is uploaded, an open tab (or a page started from the service worker's saved copy on a slow
// network) points at the old build's JS files, which no longer exist (404). Remove the saved page copies, then reload
// once to get the new build. A 20-second guard stops reload loops if a file is genuinely missing.
const KEY = 'skor-stale-asset-reload-at';
const STALE = /dynamically imported module|Loading chunk|Importing a module script failed|error loading dynamically|Unable to preload CSS/i;

export function isStaleAssetError(error) {
  return STALE.test(String(error?.message || error || ''));
}

/** Deletes saved page shells from Cache Storage (works whatever service worker version is running). */
export async function purgeSavedShells() {
  const store = globalThis.caches;
  if (!store) return;
  try {
    const keys = await store.keys();
    await Promise.all(keys.filter((k) => /^skor-.*-(shell|pages)$/.test(k)).map(async (k) => {
      if (k.endsWith('-pages')) { await store.delete(k); return; }
      const cache = await store.open(k);
      await cache.delete('/');
    }));
  } catch { /* storage blocked */ }
  try { globalThis.navigator?.serviceWorker?.controller?.postMessage({ type: 'PURGE_SHELL' }); } catch { /* no worker */ }
}

export function reloadForNewBuild() {
  let last = 0;
  try { last = Number(globalThis.sessionStorage.getItem(KEY) || 0); } catch { /* storage blocked */ }
  if (Date.now() - last < 20000) return false;
  try { globalThis.sessionStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ }
  const reload = () => globalThis.location.reload();
  // Never wait more than 1.5 s for the cache clean-up.
  Promise.race([purgeSavedShells(), new Promise((r) => globalThis.setTimeout(r, 1500))]).then(reload, reload);
  return true;
}

/** Manual "Reload" from the error screen: always clean saved shells first. */
export function hardReload() {
  const reload = () => globalThis.location.reload();
  Promise.race([purgeSavedShells(), new Promise((r) => globalThis.setTimeout(r, 1500))]).then(reload, reload);
}

let installed = false;
export function installStaleAssetRecovery() {
  if (installed || typeof globalThis.window === 'undefined') return;
  installed = true;
  globalThis.addEventListener('vite:preloadError', (event) => { if (reloadForNewBuild()) event.preventDefault(); });
  globalThis.addEventListener('unhandledrejection', (event) => { if (isStaleAssetError(event.reason)) reloadForNewBuild(); });
}
