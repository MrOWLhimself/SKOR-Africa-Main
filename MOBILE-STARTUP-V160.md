# Mobile startup corrections, v74.6.160

## Findings and changes

A live HTTP header check on 21 October found `/sw.js` returned `Cache-Control: public, max-age=31536000, immutable`. The generic JS rule followed and overrode its earlier no-store exception. The Hostinger exception now comes last and clears Expires. Upload `.htaccess` with this release.

Cache Storage failure could discard a successful network download or navigation. Cache reads/writes now fail safely, returning the successful response even if storage is blocked or full. Hashed JS/CSS use cache-first loading, and HTML is never accepted as a cached JS/CSS response. Navigation can reuse a saved shell after three seconds on a slow network; its network attempt is bounded at eight seconds and retained with event.waitUntil while refreshing. First-time offline visits still require a previously downloaded shell.

New workers wait for the existing update prompt instead of automatically forcing activation. The first worker installation no longer reloads the launch. One previous release cache is retained for tabs using older hashed modules. Explicit update activation still uses the existing SKIP_WAITING message.

Splash and newsletter session-storage failures no longer crash the public UI or reset a valid authenticated state. The startup recovery script handles unavailable session storage and permits one automatic initial recovery, not a 30-second reload loop. It does not automatically reload an already-rendered operational form. Initial HTML and slow route/account loading now show a readable status and retry option. Older MediaQueryList.addListener is supported alongside addEventListener.

Public tournament, player, directory and live/match-list routes can render while authentication is checked in the background. Organizer/admin routes, including the legacy `/competition` organizer redirect, remain gated.

The original startup HTML preloaded 2,131,439 bytes of JS/CSS, including entire PDF and chart libraries through shared helpers. Explicit manual chunk assignment and separate runtime/UI helpers remove those feature libraries from initial loading. Route-level lazy loading remains enabled.

## Validation and limits

- `verify-mobile-startup-v160.mjs`: blocked/full cache, successful network response preservation, immutable asset reuse, cached HTML rejection, slow-navigation fallback, first-install behavior, one-shot recovery under blocked storage, and Hostinger rule precedence.
- `verify-android-browser-v160.mjs`: production build in Pixel 5 Chromium emulation with 4x CPU slowdown; normal/blocked-session-storage/200ms-network conditions, offline cached relaunch, first-install navigation count, no horizontal overflow, and authenticated storage failure regression. External API responses are controlled for this test. This is not a test on a physical Android phone or the deployed Hostinger release.
- Existing production build audits and asset-integrity checks; startup asset budget prevents eagerly loading PDF/chart/3D feature chunks.

The exact Android symptom was not supplied. These changes address reproduced loading, storage and caching failures; they do not establish that every phone-specific issue is resolved.

## Hostinger upload

Extract the entire dist ZIP into public_html, including .htaccess, index.html and sw.js. Merge the assets folder so existing hashed files remain available to older tabs during the update. Interface and server-header changes are packaged, not deployed to Hostinger by the assistant. A browser already using an installed worker can accept the normal update prompt.
