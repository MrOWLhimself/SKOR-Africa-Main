import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));
const manifest = JSON.parse(read('public/manifest.json'));
const sw = read('public/sw.js');
const main = read('src/main.jsx');
const index = read('index.html');
const manager = read('src/lib/pwaManager.js');
const installHook = read('src/hooks/usePWAInstall.jsx');
const offline = read('public/offline.html');

const checks = [
  ['manifest linked', /rel=["']manifest["']/.test(index)],
  ['standalone display', manifest.display === 'standalone'],
  ['stable PWA id', manifest.id === '/'],
  ['root scope', manifest.scope === '/'],
  ['PWA start URL', typeof manifest.start_url === 'string' && manifest.start_url.startsWith('/')],
  ['theme color', Boolean(manifest.theme_color)],
  ['background color', Boolean(manifest.background_color)],
  ['192 icon exists', exists('public/icon-192.png') && manifest.icons?.some(i => i.sizes === '192x192')],
  ['512 icon exists', exists('public/icon-512.png') && manifest.icons?.some(i => i.sizes === '512x512')],
  ['apple touch icon', /apple-touch-icon/.test(index)],
  ['iOS standalone metadata', /apple-mobile-web-app-capable/.test(index)],
  ['central SW registration', /registerSkorPWA\(\)/.test(main)],
  ['single SW registration owner', !/navigator\.serviceWorker\.register/.test(index)],
  ['release-aware SW cache', /const RELEASE = ['"]v[0-9][^'"]+['"]/.test(sw) && /`skor-\$\{RELEASE\}-shell`/.test(sw)],
  ['shell warming', /warmProductionShell/.test(sw) && /\/assets\//.test(sw)],
  ['offline navigation fallback', /networkFirstNavigation/.test(sw) && /shellCache\.match\('\/'\)/.test(sw)],
  ['visited route cache', /PAGE_CACHE/.test(sw) && /pageCache\.put\(request/.test(sw)],
  ['hashed asset cache', /cacheFirstAsset/.test(sw)],
  ['controlled update activation', /SKIP_WAITING/.test(sw) && /SKIP_WAITING/.test(manager)],
  ['critical match update deferral', /match-day/.test(manager) && /criticalRoute/.test(manager)],
  ['update checks on resume', /visibilitychange/.test(manager) && /registration\.update/.test(manager)],
  ['Android install prompt', /beforeinstallprompt/.test(installHook)],
  ['installed-state detection', /display-mode: standalone/.test(installHook)],
  ['offline document exists', exists('public/offline.html') && /YOU ARE OFFLINE/.test(offline)],
  ['push notifications', /addEventListener\('push'/.test(sw)],
  ['notification navigation', /notificationclick/.test(sw) && /clients\.openWindow/.test(sw)],
  ['sensitive runtime responses are not cached', /SENSITIVE_PATH_PREFIXES/.test(sw) && /hasAuthorization/.test(sw) && /fetch\(request\)/.test(sw)],
  ['manifest forced to revalidate on Apache', /manifest\\.json/.test(read('public/.htaccess')) && /no-cache, no-store, must-revalidate/.test(read('public/.htaccess'))],
];

const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
console.log(`\nPWA certification: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) process.exit(1);
