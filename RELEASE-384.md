# SKOR Africa v74.6.384: homepage cache hotfix

## What happened
Some Hostinger CDN servers had a copy of `https://skor.africa/` cached about 9½ days earlier (around 14 Dec) that was the **source of `social-meta.php` labelled `image/jpeg`**. Chrome showed it as a broken image, so the homepage was blank for visitors whose requests reached one of those servers. Other servers returned the correct page, so it came and went. No secrets were in that file.

Likely cause: social crawlers that request `/` are routed to `social-meta.php`. During one request around 14 Dec the file was served as a plain file instead of being run by PHP. It went out labelled as a JPEG, and the existing `ExpiresByType image/jpeg "access plus 1 year"` rule let the CDN keep it for the homepage. The CDN doesn't tell crawlers and people apart, so everyone was served that copy.

## Fixes
- `.htaccess`: every page address (no file extension, outside the static folders) is sent with `Cache-Control: private, no-store…` and no `Expires`. This applies even if PHP fails and a file is sent as-is, so a bad response can no longer be stored as the homepage. The rule matches the original request line, so rewrites can't get around it.
- `sw.js`:
  - A page address answered with something other than HTML is fetched again with a unique `?_skor=` query, which skips the CDN's stored copy.
  - If that also fails, the saved app shell is shown instead.
  - Non-HTML responses are never saved as the shell or as pages, and any already saved are removed when the new worker activates.
  - Install only saves `/` if it is HTML.
- Tested locally with a server that imitates the bad copy. Returning visitors get the full page and the bad copy is never saved. A brand-new visitor without the service worker still gets the bad copy until the CDN cache is cleared.

## Required action on hosting
Clear the Hostinger CDN cache (hPanel → Websites → skor.africa → Performance → CDN → Flush cache) after uploading.
