const RELEASE = 'v74.6.355';
const SHELL_CACHE = `skor-${RELEASE}-shell`;
const PAGE_CACHE = `skor-${RELEASE}-pages`;
const RUNTIME_CACHE = `skor-${RELEASE}-runtime`;
const ACTIVE_CACHES = new Set([SHELL_CACHE, PAGE_CACHE, RUNTIME_CACHE]);
const SENSITIVE_PATH_PREFIXES = ['/api/', '/auth/', '/dashboard', '/admin', '/organizer', '/club-dashboard', '/referee', '/match-operator', '/analyst/'];
const CORE_ASSETS = [
  '/',
  '/offline.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/favicon.png',
  '/fonts/dm-sans-latin-wght-normal.woff2',
  '/fonts/bebas-neue-latin-400-normal.woff2',
];

function cacheableAsset(request, response) {
  if (!response || !response.ok) return false;
  const path = new URL(typeof request === 'string' ? request : request.url, self.location.origin).pathname;
  const type = response.headers.get('content-type') || '';
  if (path.endsWith('.js')) return /(?:javascript|ecmascript)/i.test(type);
  if (path.endsWith('.css')) return /text\/css/i.test(type);
  return true;
}

async function cachedResponse(request, options) {
  try { return await caches.match(request, options); } catch (_) { return undefined; }
}

async function cacheResponse(cacheName, request, response) {
  // Cache Storage may be full or disabled. A valid network response must still load.
  if (!cacheableAsset(request, response)) return response;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  } catch (_) {}
  return response;
}

// The saved page shell names hashed JS files. After a new upload those files are deleted from the server, so a shell
// saved before the upload can no longer start the app. Remove saved shells/pages so the next load waits for the network.
async function purgeSavedShells() {
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => /^skor-.*-(shell|pages)$/.test(k)).map(async (k) => {
      if (k.endsWith('-pages')) { await caches.delete(k); return; }
      const cache = await caches.open(k);
      await cache.delete('/');
    }));
  } catch (_) {}
}

async function fetchNavigation(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try { return await fetch(request, { cache: 'no-store', signal: controller.signal }); }
  finally { clearTimeout(timer); }
}

async function warmProductionShell() {
  let cache;
  try { cache = await caches.open(SHELL_CACHE); } catch (_) { return; }
  await Promise.allSettled(CORE_ASSETS.map((asset) => cache.add(asset)));

  // On a production Vite deployment, discover the current hashed JS/CSS from
  // the current HTML and warm them during SW installation. This makes the app
  // launchable offline after installation rather than only after every chunk
  // happens to have been visited once.
  try {
    const response = await fetch('/', { cache: 'no-store' });
    if (!response.ok) return;
    const html = await response.clone().text();
    await cache.put('/', response);
    const assets = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)]
      .map((match) => match[1]);
    await Promise.allSettled([...new Set(assets)].map((asset) => cache.add(asset)));
  } catch (_) {}
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await warmProductionShell();
    // Updates wait for the existing update prompt; first installs activate normally.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Retain one previous release for other tabs still using its hashed chunks.
    const older = keys.filter(key => /^skor-v[0-9.]+-(shell|pages|runtime)$/.test(key) && !ACTIVE_CACHES.has(key));
    const previousRelease = older.length ? older[older.length - 1].replace(/-(shell|pages|runtime)$/, '') : 'none';
    await Promise.all(keys
      .filter((key) => key.startsWith('skor-') && !ACTIVE_CACHES.has(key) && !key.startsWith(previousRelease + '-'))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'WARM_SHELL') event.waitUntil(warmProductionShell());
  if (event.data?.type === 'PURGE_SHELL') event.waitUntil(purgeSavedShells());
});

async function networkFirstNavigation(request, event) {
  const savedShell = async () => (await cachedResponse(request, { ignoreSearch: true })) || (await cachedResponse('/'));
  // The offline page is only for a failed network, never as a shortcut for a slow one.
  const fallback = async () => (await savedShell()) || (await cachedResponse('/offline.html'));
  const network = fetchNavigation(request).then(async (response) => {
    if (response.ok && /text\/html/i.test(response.headers.get('content-type') || '')) {
      await cacheResponse(PAGE_CACHE, request, response);
      await cacheResponse(SHELL_CACHE, '/', response);
    } else if (response.status >= 500) {
      return (await fallback()) || response;
    }
    return response;
  }).catch(async () => (await fallback()) || Response.error());
  if (event) event.waitUntil(network.then(() => undefined).catch(() => undefined));
  // Reuse a known shell on slow mobile connections while the network refresh continues.
  const saved = await savedShell();
  if (!saved) return network;
  let timer;
  try { return await Promise.race([network, new Promise(resolve => { timer = setTimeout(() => resolve(saved), 3000); })]); }
  finally { clearTimeout(timer); }
}

async function cacheFirstAsset(request) {
  const cached = await cachedResponse(request);
  // Only immutable hashed asset paths use this strategy. Never accept HTML as JS.
  if (cacheableAsset(request, cached)) return cached;
  try {
    const response = await fetch(request);
    // A hashed asset that no longer exists means the page was started from an out-of-date saved shell.
    if (response.status === 404) await purgeSavedShells();
    return await cacheResponse(SHELL_CACHE, request, response);
  } catch (_) { return new Response('', { status: 408 }); }
}

async function networkFirstRuntime(request) {
  try {
    return await cacheResponse(RUNTIME_CACHE, request, await fetch(request, { cache: 'no-store' }));
  } catch (_) {
    return (await cachedResponse(request)) || new Response('', { status: 408 });
  }
}

async function networkOnlySafe(request) {
  try {
    return await fetch(request, { cache: 'no-store' });
  } catch (_) {
    return new Response('', { status: 503, statusText: 'Network unavailable' });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Server files (sitemaps, robots.txt, llms.txt, PHP endpoints, feeds) are never the app: let the server answer.
  if (/\.(?:xml|php|txt|json|webmanifest|csv|pdf|rss|atom)$/i.test(url.pathname)) return;

  // News status and editorial access are decided by the live server. Never
  // cache an article response that could still be served after unpublication.
  if (request.mode === 'navigate' && /^\/(?:blog\/|newsroom\/preview\/)/.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request, event));
    return;
  }

  // Never persist authenticated or operational data in the service-worker cache.
  // Offline resilience for match operations is handled by SKOR's dedicated
  // idempotent/offline queue, not by replaying stale API responses.
  const hasAuthorization = request.headers.has('authorization');
  const sensitivePath = SENSITIVE_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
  if (hasAuthorization || sensitivePath) {
    event.respondWith(networkOnlySafe(request));
    return;
  }

  if (url.pathname.startsWith('/assets/') && /\.(?:js|css)$/i.test(url.pathname)) {
    event.respondWith(cacheFirstAsset(request));
    return;
  }

  if (url.pathname.startsWith('/assets/') || /\.(?:woff2?|png|jpe?g|webp|svg|ico)$/i.test(url.pathname)) {
    event.respondWith(cacheFirstAsset(request));
    return;
  }

  event.respondWith(networkFirstRuntime(request));
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data;
  try { data = event.data.json(); }
  catch (_) { data = { title: 'Skôr Africa', body: event.data.text() }; }

  event.waitUntil(self.registration.showNotification(data.title || 'Skôr Africa', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [200, 100, 200],
    data: { url: data.url || '/' },
    tag: data.tag || 'skor-notification',
    renotify: true,
    actions: [
      { action: 'view', title: 'View Match' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('navigate' in client && client.url !== target) await client.navigate(target);
      if ('focus' in client) return client.focus();
    }
    return clients.openWindow ? clients.openWindow(target) : undefined;
  })());
});
