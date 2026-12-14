# Release 354: Reports library, speed, premium app

Version 74.6.354, 14 December 2026. Builds on release 353 (upload 354 instead of 353; it contains 353).

## Fixes
- `/fixtures` now redirects to `/match-centre` and `/explore` to `/discover`, both in `.htaccess` (301) and in the app.
  Before, both fell through to the institution page and showed "This sports destination could not load".
- Unknown institution slugs show the 404 page instead of an error page.

## Speed
- Fonts are self-hosted (`/fonts/`, DM Sans and Bebas Neue, OFL licence files included) and preloaded.
  Google Fonts is no longer on the critical path. Home page LCP on a throttled phone: 4.5 s to 3.2 s
  (measured on the local build before Hostinger compression).
- Newsroom layout shift 0.338 to 0: the score ticker keeps its 86 px slot while loading, and the loading state
  holds the page height so the footer does not jump.
- Prediction, poll, streak, celebration, analytics and install-sheet code loads after the page is idle
  (at most 4 s), not on first paint.
- `.mjs` files are served as JavaScript (needed by the PDF viewer worker).

## Reports library (new)
- Database (live already): table `report_documents`, public storage bucket `competition-reports` (PDF up to 30 MB),
  RPCs `skor_report_save`, `skor_report_delete`, `skor_report_track`. Only organisers who manage a competition
  can upload, edit or delete its reports; drafts are visible only to them.
- `/reports`: library of published reports with search and type filters.
- `/reports/<slug>`: report page with the PDF rendered page by page in the browser (zoom, fullscreen, page counter),
  Download PDF and Share buttons, reads and downloads counted, more reports from the same competition.
- Organiser hub, new **Reports** tab: upload a PDF (page count and cover are taken from page 1 automatically,
  or upload your own cover), title, type, season, summary; publish, save as draft, edit, unpublish, delete.
- Competition pages: the REPORT tab shows the competition's PDF reports.
- Search: `/reports` and each report page are rendered for crawlers by `seo-render.php` and listed in the sitemap
  (`site-sitemap-live-v34` v24). Footer and the mobile More menu link to Reports.

## Premium app (PWA)
- Manifest: store-style screenshots for the install dialog (phone and desktop), shortcuts to Live scores,
  Newsroom, Reports and My SKOR, multi-sport description, opens in the existing window.
- New launch screen in the installed app, install sheet redesigned, frosted bottom navigation with an active pill.
- New offline page: self-hosted fonts, reloads by itself when the connection returns, no ad script.
- Installed app: no tap flash or edge bounce. Fonts are pre-cached by the service worker.

## After uploading
1. Upload the dist zip to Hostinger as usual.
2. Open `skor.africa/organizer-hub?section=reports` as the IHFL organiser and publish `IHFL-6.0-Technical-Report.pdf`.
