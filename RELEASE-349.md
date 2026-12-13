# Release 74.6.349: newsroom redesign, social publishing and media library

Combines five source packages built on 74.6.348. When packages contained the same file, the newest version was used:

| Package | Files taken |
|---|---|
| Social Publishing | Facebook and Instagram publishing: `NewsroomSocial.jsx`, `lib/newsroom.js`, `newsroom-social` Edge Function and schedule, migration `20261211230232`, worker test, `scripts/social-test-tools` |
| Newsroom (revision 1) | Superseded by revision 2 and the magazine spacing package |
| Newsroom revision 2 | `BlogPost.jsx`, `public/article-render.css` |
| Magazine spacing | `Newsroom.jsx`, `editorial.css`, `NEWSROOM-REDESIGN-README.md` |
| Media Library | `MediaLibrary.jsx`, `mediaLibrary.js`, media and upload changes, `NewsroomPostEditor.jsx` and `AdminNewsroom.jsx` (built on the social publishing versions), three migrations `20261213090000`-`20261213092000`, test |

## Files the packages referenced but did not include

- `src/components/newsroom/newsroomArticle.css` (imported by `BlogPost.jsx`). Added as an import of `editorial.css`, which already holds the `.editorial-article` rules.
- `src/components/newsroom/NewsroomArticleEditor.jsx` (imported by `NewsroomPostEditor.jsx`). Added as a stand-in that keeps the existing ReactQuill editor and toolbar. Replace it with the original component when available.
- `public/article-render.css` is included but nothing links it yet; the server-rendered article page (`seo-render.php`) change was not in the source packages.

## Not yet applied

- Database migrations: `20261211230232_newsroom_social_publishing.sql`, `20261213090000_reusable_media_library.sql`, `20261213091000_media_library_labels.sql`, `20261213092000_newsroom_publisher_gallery_access.sql`.
- Edge Function `newsroom-social` and its schedule (`supabase/functions/newsroom-social/schedule.sql`).
- Meta account connection: see `SOCIAL-PUBLISHING-SETUP.md`. Media library: see `MEDIA-LIBRARY-SETUP.md`.

## Checks

`npm run build` passed (PASS line present). `scripts/verify-release-339.mjs` passed. Unit and reliability tests: 224 of 226 pass; the two failures are the same pre-existing ones as in earlier releases. New tests `mediaLibrary` and `newsroomSocialWorker` pass (12). The social queue database test (`scripts/social-test-tools/queue-test.mjs`, PGlite) passes.
