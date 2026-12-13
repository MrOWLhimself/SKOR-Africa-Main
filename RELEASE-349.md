# Release 74.6.349: newsroom redesign, social publishing and media library

Combines five source packages and the Article SEO full source, all built on 74.6.348. The newsroom packages were built on top of the Article SEO source. When packages contained the same file, the newest version was used:

| Package | Files taken |
|---|---|
| Social Publishing | Facebook and Instagram publishing: `NewsroomSocial.jsx`, `lib/newsroom.js`, `newsroom-social` Edge Function and schedule, migration `20261211230232`, worker test, `scripts/social-test-tools` |
| Newsroom (revision 1) | Superseded by revision 2 and the magazine spacing package |
| Newsroom revision 2 | `BlogPost.jsx`, `public/article-render.css` |
| Magazine spacing | `Newsroom.jsx`, `editorial.css`, `NEWSROOM-REDESIGN-README.md` |
| Media Library | `MediaLibrary.jsx`, `mediaLibrary.js`, media and upload changes, `NewsroomPostEditor.jsx` and `AdminNewsroom.jsx` (built on the social publishing versions), three migrations `20261213090000`-`20261213092000`, test |

## Article SEO source

Taken from the Article SEO source: the server-rendered article page for every visitor (`public/article-render.php`, `public/article-html.php`, routed from `/blog/<slug>` in `.htaccess`), the article editor with tables, links and image dialogs (`NewsroomArticleEditor.jsx`, `newsroomTable.js`), table styles (`newsroomArticle.css`), the stricter `sanitizeHtml.js`, `/author/<slug>` redirects, preview pages kept out of search, the news sitemap moved to `/sitemap-news.xml` (the old address redirects) and published-only news sitemap entries.

Kept from the newsroom packages where both changed a file, because they already contain the Article SEO changes: `NewsroomPostEditor.jsx`, `BlogPost.jsx` (light article page) and `public/article-render.css` (light server-rendered page). The service worker merge adds the rule that article and preview pages are never served from cache.

Additions in this release:
- `newsroomArticle.css` imports `editorial.css`, so an article opened directly gets the redesign's `.editorial-article` styles.
- `/sitemap.xml` now stops at `[END]` in `.htaccess`, so crawlers are not passed on to the page renderer.

## Not yet applied

- Database migrations: `20261211230232_newsroom_social_publishing.sql`, `20261213090000_reusable_media_library.sql`, `20261213091000_media_library_labels.sql`, `20261213092000_newsroom_publisher_gallery_access.sql`.
- Edge Function `newsroom-social` and its schedule (`supabase/functions/newsroom-social/schedule.sql`).
- Meta account connection: see `SOCIAL-PUBLISHING-SETUP.md`. Media library: see `MEDIA-LIBRARY-SETUP.md`.

## Checks

`npm run build` passed (PASS line present). `scripts/verify-release-339.mjs` passed. Unit and reliability tests: 224 of 226 pass; the two failures are the same pre-existing ones as in earlier releases. New tests `mediaLibrary` and `newsroomSocialWorker` pass (12). The social queue database test (`scripts/social-test-tools/queue-test.mjs`, PGlite) passes.
