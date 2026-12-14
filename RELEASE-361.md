# Release v74.6.361: agent-ready

Makes skor.africa easier for AI agents and crawlers to read correctly.

- Real 404s: addresses that match no page now return HTTP 404 (with the normal SKOR "not found" page) instead of 200.
  `public/spa-fallback.php` serves the app for every non-file request: 200 for known app routes and institution
  pages (checked with `resolve_public_institution_slug`), 404 for everything else. If the lookup is unavailable it
  answers 200 so a real page is never hidden. `tests/unit/spaFallback.test.mjs` fails the build if a new top-level
  route in `src/App.jsx` is missing from the list.
- robots.txt: `Content-Signal: search=yes, ai-input=yes, ai-train=no`. Removed the old `Disallow: /reports`, which
  was blocking the public reports library.
- Homepage HTML before JavaScript runs: one `<h1>`, a one-line description, links to About, Contact, Newsroom,
  Reports, Terms and Privacy, and a `mailto:hello@skor.africa` link. React replaces it once the app loads.
- Structured data: Organization now has `email`, a `contactPoint`, `areaServed` and `description` (homepage and
  server-rendered crawler pages). No phone number or street address, by choice.
- Homepage `Link` header pointing to `/llms.txt` and `/sitemap.xml`.

Not done, on purpose: WebMCP tools (experimental, unsupported by browsers) and an MCP server card (SKOR has no MCP server).
