const RELEASE = 'v74.6.384';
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
  '/badge-96.png',
  '/favicon.png',
  '/fonts/dm-sans-latin-wght-normal.woff2',
  '/fonts/bebas-neue-latin-400-normal.woff2',
];

// A SKOR page is HTML. A page address answered with anything else (December 2026: a CDN served a PHP file as
// image/jpeg for "/") must never be saved as the app shell or shown as the page.
const isHtml = (response) => !!response && /text\/html/i.test(response.headers.get('content-type') || '');
const isPageAddress = (url) => url.origin === self.location.origin && !/\.[a-z0-9]{1,12}$/i.test(url.pathname);

function cacheableAsset(request, response) {
  if (!response || !response.ok) return false;
  const url = new URL(typeof request === 'string' ? request : request.url, self.location.origin);
  const path = url.pathname;
  const type = response.headers.get('content-type') || '';
  if (path.endsWith('.js')) return /(?:javascript|ecmascript)/i.test(type);
  if (path.endsWith('.css')) return /text\/css/i.test(type);
  if (isPageAddress(url) || path.endsWith('.html')) return isHtml(response);
  return true;
}

// Ask again past any shared cache: a unique query string is a different cache key at the CDN.
function freshUrl(input) {
  const url = new URL(typeof input === 'string' ? input : input.url, self.location.origin);
  url.searchParams.set('_skor', String(Date.now()));
  return url.toString();
}

// Remove any saved page that is not HTML (left by an earlier release that did not check).
async function dropNonHtmlPages() {
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => /^skor-.*-(shell|pages)$/.test(k)).map(async (k) => {
      const cache = await caches.open(k);
      for (const req of await cache.keys()) {
        const url = new URL(req.url);
        if (!isPageAddress(url) && !url.pathname.endsWith('.html')) continue;
        const res = await cache.match(req);
        if (!isHtml(res)) await cache.delete(req);
      }
    }));
  } catch (_) {}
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
  try {
    const response = await fetch(request, { cache: 'no-store', signal: controller.signal });
    // A page address that comes back as something other than HTML is a bad cached copy upstream: ask again past it.
    if (response.ok && !isHtml(response) && isPageAddress(new URL(request.url))) {
      try {
        const retry = await fetch(freshUrl(request), { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
        if (retry.ok && isHtml(retry)) return retry;
      } catch (_) {}
    }
    return response;
  }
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
    let response = await fetch('/', { cache: 'no-store' });
    if (response.ok && !isHtml(response)) response = await fetch(freshUrl('/'), { cache: 'no-store' });
    if (!response.ok || !isHtml(response)) return;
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
    await dropNonHtmlPages();
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'WARM_SHELL') event.waitUntil(warmProductionShell());
  if (event.data?.type === 'PURGE_SHELL') event.waitUntil(purgeSavedShells());
  if (event.data?.type === 'skor-unread') event.waitUntil(saveUnread(event.data.count));
});

async function networkFirstNavigation(request, event) {
  const savedShell = async () => (await cachedResponse(request, { ignoreSearch: true })) || (await cachedResponse('/'));
  // The offline page is only for a failed network, never as a shortcut for a slow one.
  const fallback = async () => (await savedShell()) || (await cachedResponse('/offline.html'));
  const network = fetchNavigation(request).then(async (response) => {
    if (response.ok && /text\/html/i.test(response.headers.get('content-type') || '')) {
      await cacheResponse(PAGE_CACHE, request, response);
      await cacheResponse(SHELL_CACHE, '/', response);
    } else if (response.status >= 500 || (response.ok && !isHtml(response) && isPageAddress(new URL(request.url)))) {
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

// ---- Phone alerts -------------------------------------------------------------------------------------------
// The unread count lives in a small cache (not a 'skor-' one, so release clean-up keeps it). The app sends the real
// number whenever it checks; each push adds one so the red count on the app icon is right while the app is closed.
const BADGE_STORE = 'skorbadge-meta';
async function readUnread() {
  try { const r = await (await caches.open(BADGE_STORE)).match('/__unread'); return r ? Number(await r.text()) || 0 : 0; }
  catch (_) { return 0; }
}
async function saveUnread(count) {
  const n = Math.max(0, Number(count) || 0);
  try { await (await caches.open(BADGE_STORE)).put('/__unread', new Response(String(n))); } catch (_) { /* storage full */ }
  try {
    if (n > 0 && self.navigator?.setAppBadge) await self.navigator.setAppBadge(n);
    else if (self.navigator?.clearAppBadge) await self.navigator.clearAppBadge();
  } catch (_) { /* badge not supported */ }
}

// Work out what kind of alert this is from the payload, its tag (skor-<event key>) or its link, so older senders
// that only send title/body/url still get the right look and buttons.
function alertKind(data) {
  const key = String(data.type || data.tag || '').toLowerCase();
  const title = String(data.title || '').toLowerCase();
  const url = String(data.url || '');
  if (/goal/.test(key) || /^goal\b/.test(title)) return 'goal';
  if (/fulltime|full_time/.test(key) || /^(full time|walkover)/.test(title)) return 'fulltime';
  if (/halftime|half_time/.test(key) || /^half time/.test(title)) return 'halftime';
  if (/follower:live|match_live/.test(key) || /^kick-?off/.test(title)) return 'kickoff';
  if (/card|discipline/.test(key) || /(red|yellow) card/.test(title)) return 'card';
  if (/lineup|squad|registration|team_registered|assignment|match_desk|club_claim|club_role|transfer/.test(key)) return 'action';
  if (/reminder/.test(key)) return 'reminder';
  if (/totw|potm|motm|award|certificate/.test(key)) return 'award';
  if (/^\/news\//.test(new URL(url || '/', self.location.origin).pathname) || /news|story/.test(key)) return 'news';
  if (/\/match(es)?\//.test(url)) return 'match';
  return 'general';
}
const KIND = {
  goal: { mark: '⚽', label: 'GOAL', button: 'Watch live', vibrate: [120, 60, 120, 60, 320] },
  kickoff: { mark: '🟢', label: 'KICK-OFF', button: 'Follow live', vibrate: [160, 80, 160] },
  halftime: { mark: '⏸', label: 'HALF TIME', button: 'Open match', vibrate: [160, 80, 160] },
  fulltime: { mark: '🏁', label: 'FULL TIME', button: 'See result', vibrate: [200, 100, 200] },
  card: { mark: '🟨', label: 'CARD', button: 'Open match', vibrate: [160, 80, 160] },
  match: { mark: '⚽', label: 'MATCH', button: 'Open match', vibrate: [160, 80, 160] },
  reminder: { mark: '⏰', label: 'COMING UP', button: 'Open match', vibrate: [200, 100, 200] },
  action: { mark: '📋', label: 'ACTION NEEDED', button: 'Open', vibrate: [220, 90, 220, 90, 320], sticky: true },
  award: { mark: '🏆', label: 'AWARDS', button: 'See it', vibrate: [160, 80, 160] },
  news: { mark: '📰', label: 'SKOR NEWS', button: 'Read story', vibrate: [120, 60, 120] },
  general: { mark: '', label: '', button: 'Open', vibrate: [160, 80, 160] },
};
// One alert per match: the kick-off is replaced by the goal, the goal by half time, and so on.
function alertTag(data, kind) {
  const m = String(data.url || '').match(/\/match(?:es)?\/([0-9a-f-]{36})/i);
  if (m && ['goal', 'kickoff', 'halftime', 'fulltime', 'card', 'match'].includes(kind)) return 'skor-match-' + m[1];
  return data.tag || 'skor-notification';
}

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data;
  try { data = event.data.json(); }
  catch (_) { data = { title: 'SKOR Africa', body: event.data.text() }; }

  const kind = alertKind(data);
  const look = KIND[kind];
  const rawTitle = data.title || 'SKOR Africa';
  const title = look.mark && !rawTitle.startsWith(look.mark) ? `${look.mark} ${rawTitle}` : rawTitle;
  const options = {
    body: data.body || '',
    icon: data.icon || '/icon-192.png',
    badge: '/badge-96.png',
    vibrate: look.vibrate,
    timestamp: Number(data.timestamp) || Date.now(),
    data: { url: data.url || '/', kind },
    tag: alertTag(data, kind),
    renotify: true,
    requireInteraction: !!look.sticky,
    actions: [
      { action: 'view', title: data.actionTitle || look.button },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };
  if (data.image) options.image = data.image;
  if (look.label && !options.body.startsWith(look.label)) options.body = options.body ? `${look.label} · ${options.body}` : look.label;

  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    readUnread().then((n) => saveUnread(n + 1)),
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(readUnread().then((n) => saveUnread(Math.max(0, n - 1))));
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
