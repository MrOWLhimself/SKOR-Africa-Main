# Release v74.6.176: performance and cleanup audit fixes

Frontend-only release. No database or Edge Function changes. Upload the contents of `dist/` to Hostinger, including the new `.htaccess`.

## User-facing fixes
- **Toast messages now appear.** About 200 files call `toast()` from `sonner`, but no sonner `<Toaster />` was mounted, so roughly 490 error and 390 success messages never showed. It is now mounted in `App.jsx` (`components/ui/sonner.jsx`). `GatigAwardsAdmin` was moved from `react-hot-toast`, which also had no toaster, to sonner.
- **Faster page changes.** Removed the keyed `AnimatePresence mode="wait"` wrapper in `App.jsx`. It remounted the whole layout and added about 600 ms of exit and enter animation to every navigation.
- **Fixed damaged login/register image.** `skor-auth-stadium-v1.png` (1.07 MB) was truncated, so the bottom 28% rendered black. It is replaced by `skor-auth-stadium-v2-800.webp` (12 KB) and `-1600.webp` (38 KB), cropped to the intact area. **Action:** re-export the original artwork and replace these two files.
- **Admin analytics debug panel no longer crashes.** It referenced the undefined variables `cutoffMs` and `sessions`.

## Load-time improvements (gzipped JS per page, before → after)
| Page | Before | After |
|---|---|---|
| Player profile | 614 KB | 289 KB |
| Competition site | 504 KB | 283 KB |
| Gatig predictions | 438 KB | 236 KB |
| Homepage | 287 KB | 258 KB |
| Login | 264 KB | 235 KB |

- `jspdf` and `html2canvas` now load only when a document or image is generated. This covers `lib/documentPdf.js`, `lib/squadDocuments.js`, `lib/officialReportPdf.js`, `lib/cardDownload.js` and every graphics or download component. `buildSubstitutionRequestPdf` and `buildRecordedAnalysisPdf` are now `async`.
- `CompetitionSiteGraphics` loads when the Graphics tab opens. The chart panels on the player profile load separately.
- `framer-motion` has been removed from first load.
- The WAUG logo was a 900 KB, 1613×1764 PNG shown at 40 px. Headers now use `logo-128.webp` (9 KB), and `logo.png` was resized to 512 px (123 KB).
- Main CSS shrank from 227 KB to 196 KB.
- Total `dist/` size dropped from 15 MB to 11 MB.

## Duplicate pages and SEO
- `/help-centre` → `/help`, `/clubs/:slug` → `/club/:slug` and `/site/club/:slug` → `/club/:slug`. These are 301s in `.htaccess` plus in-app redirects, and query strings such as `?team=` are kept.
- The club page canonical now matches the sitemap (`/club/:slug`). Before, it declared `/clubs/:slug` while the sitemap listed `/club/:slug`. Internal links were updated to match.
- Unknown single-segment URLs, which fall into the `/:institutionSlug` route, are now `noindex`.
- `<meta charset>` is now the first tag in `<head>`, and the dark-mode script runs before first paint.

## Security headers (`.htaccess`)
- Added `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'` and `Permissions-Policy`. The headers in `vercel.json` never applied on Hostinger.
- `/embed/*`, `/club-embed/*` and `waug-widget.php` are exempt from the framing block so partner iframes keep working.
- Tested on Apache 2.4.

## Accessibility
- Auth pages now have a `<main>` landmark.
- Fixed every colour-contrast failure that axe-core found on `/`, `/login` and `/register`: cookie banner, footer, register role cards, and the Telegram and WhatsApp buttons. Telegram blue changed from `#229ED9` to `#1A7BB0`.

## Cleanup
- Deleted 138 source files that nothing imports, including 3 exact duplicate components, 28 unused `components/ui` primitives and 9 unrouted pages. The full list is in `deleted-files.txt` in the delivery zip.
- Removed 7 unused `React.lazy` page declarations from `App.jsx`.
- Removed the stale `src/package.json` (v74.6.52).
- Removed unused public files: `public/waug/` (duplicate, and unreachable because of the `/waug` redirect) and `gatig-2026-flyer.jpeg`.
- Removed 36 unused npm packages: `three`, `moment`, `lodash`, `react-leaflet`, `@stripe/*`, `zod`, `framer-motion`, `react-hot-toast`, `next-themes` and 16 unused Radix packages, among others.
- ESLint auto-removed 14 unused imports.

## Kept on purpose (please review)
- `src/supabase/functions` and `supabase/functions` have diverged: 6 shared functions differ and 14 exist only under `src/`. Neither copy was touched because it is unclear which one is deployed.
- `WaugLineups`, `WaugTimeline`, `WaugMatchCentre`, `WaugGamesLink`, `lib/knockoutPreparation.js` and `lib/canonicalMatchPeriod.js` are not used by the app but have their own tests or verify scripts.
- `src/functions/` (39 legacy files) was left untouched.
- 224 unused-variable lint warnings remain. They are warnings only and need case-by-case review.

## Verification
- `npm run build` passes, including every audit step, `verify-dist-assets` and `verify-startup-assets`. `npm run lint` passes.
- `verify-match-documents-v156` and `verify-squad-documents` pass and generate real PDFs.
- Unit tests: 144 of 146 pass. The 2 failures (`stageVisibility`, `waugGamesDay`) fail the same way on the untouched v74.6.175 code.
- Browser smoke test of 17 routes through Apache with this `.htaccess`: no page errors, the layout persists across navigation, and toasts render.
- The sandbox could not reach Supabase, so pages were tested without live data.
