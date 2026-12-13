# SKOR Africa newsroom revision 3

Built on 12 December 2026 from the supplied v74.6.348 source, including the earlier Facebook and Instagram publishing work. This package has not been installed on the live site.

## What changed

The newsroom now uses a charcoal sports editorial layout, clean sans-serif headlines, the restored live scores and fixtures strip, a lead story and supporting stories, latest dispatches, magazine, analysis and match-report sections. Features, interviews and exclusives have dedicated navigation. Article pages have readable typography, responsive tables, photo captions, author details and related stories. Author pages provide a larger profile and a clear route to their articles. Existing article URLs, article content and NewsArticle metadata are retained. Article reading pages retain a light background with sans-serif typography, including the server-rendered stylesheet. The score strip uses the existing live, today and recent-result queries and links to match pages.

The magazine includes stories categorized or tagged as features, interviews, magazine, profiles or exclusives. The Exclusive label requires the exact Exclusive tag or category. Women Who Play appears when stories have that exact tag or a title beginning with Women Who Play. Featured rank controls the lead story when a story is marked featured. Collections currently filter the latest 300 published records, with incremental display of 18; this is not a complete historical archive search.

## Installation

Back up the current Hostinger website before installation. If the live source has changed since v74.6.348, merge the source changes into that newer source and rebuild instead of replacing it with this older baseline.

The Hostinger ZIP contains the complete compiled site at its root, including .htaccess and PHP article rendering files. Extract its contents into the site's document root using the existing deployment process. Preserve hosting secrets and configuration. Keep existing hashed assets during rollout so visitors with an older page can still load them. Clear site caches after installation and verify /newsroom, a published /blog/ URL and /newsroom/author/toyosola-amuludun on desktop and mobile.

The source ZIP contains the newsroom changes and the earlier social publishing changes at their project-relative paths. Merge into the supplied source, then run npm ci and npm run build. It is a patch package, not a standalone project. Social backend files and setup instructions are included for continuity; the Meta account connection and scheduled worker activation are separate setup steps.

## Validation

The full production build passed, including its existing render and asset-integrity checks. Browser tests using copies of published stories passed at 390px and 1440px: homepage, restored fixture strip, magazine navigation, empty search, table rendering, horizontal overflow, NewsArticle structured data and author navigation, with no runtime errors. These tests use mocked read responses, not production write operations. Hosting and live social delivery have not been tested by this package.

Google News inclusion is not guaranteed by a frontend redesign. Existing metadata is preserved; this work does not represent a full historical content or Search Console audit.

## Magazine spacing correction

The lead magazine story now occupies its own row with image and text side by side. Three supporting stories sit underneath in equal columns. Below 800px all cards stack. This removes the unused lower-left space caused by the former three-story sidebar. No story content or publication settings were changed.
