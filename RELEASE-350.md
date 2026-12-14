# Release 350: editorial standards, honest update dates, AI search access

Version 74.6.350, 14 December 2026. Builds on release 349.

## Google News trust signals
- New page `/editorial-policy` (Editorial Standards): who publishes the newsroom, how stories are made
  (including automated and AI-assisted match reports), accuracy, independence, corrections and contact.
  The newsroom team is listed live from `newsroom_authors`. Crawlers get the same content from
  `seo-render.php` (content from `public/editorial-policy.json`, generated at build from
  `src/data/editorialPolicy.js`).
- Linked from the footer, every story (after the article body), About and Contact.
- Story structured data: publisher is now `NewsMediaOrganization` with `publishingPrinciples` and
  `correctionsPolicy`.
- About and Contact describe the newsroom and how to send tips and corrections.
- Contact page: removed the wrong address `support@gmail.com`.

## Honest "Updated" dates (database, applied live)
- `20261214120000_blog_posts_real_updated_at.sql`: page views and homepage flags no longer change
  `updated_at`; real edits still do.
- One-off data fix: 261 stories that showed a false "Updated" date were reset to their publish date
  (the one corrected story keeps its correction date).

## AI search and answers
- `robots.txt` and `.htaccess` now allow Google-Extended (Gemini), GPTBot, ClaudeBot, Applebot-Extended,
  Meta-ExternalAgent and other AI assistant crawlers. Bulk scrapers and data resellers stay blocked
  (CCBot, Bytespider, FacebookBot, Diffbot, DataForSeoBot and others).
- GPTBot, ClaudeBot and Meta-ExternalAgent receive the server-rendered pages, like search engines.
- `llms.txt` describes the newsroom, the news sitemap, corrections and how to cite stories.
- Sitemap function lists `/editorial-policy`.

## Upload
Upload the v350 dist to Hostinger. Read `/editorial-policy` once it is live and adjust anything that
does not match how the newsroom works (especially the automation/AI and sponsored-content paragraphs).

## Checks
- `npm run build` exit 0, PASS line. `verify-release-339` passed.
- Unit and reliability tests: 224 pass, 2 known failures (#94, #226), unchanged from 349.
