# SKOR Africa media library

## What is deployed

The three database migrations in this update are already applied to project cqnvtzzenifzeojeotcx. The frontend ZIP must still be installed on Hostinger. It is not a WordPress plugin.

Upload the contents of the Hostinger ZIP into the site's existing public_html directory. Keep the existing server configuration and unrelated files. Replace matching build files and retain old hashed assets during rollout for visitors with an older page open. The source ZIP contains the changed source files and tests for merging into the existing project. Do not upload JSX source into public_html.

## Open the library

Sign into SKOR Africa with your newsroom account. Go to /admin/newsroom?section=media, or choose Media library in the newsroom navigation. Search filenames, captions and credits, filter by upload month or storage location, and open a photo to view its URL and edit its metadata. Dates display in Africa/Lagos time.

Existing public images are indexed directly from Supabase Storage. No file-copy migration is needed. Gallery thumbnails are excluded from the photo grid. Private documents are excluded. Editors can browse editorial photos; other signed-in users see their own files when using a photo picker. File owners and newsroom publishers can edit metadata. Publishers can manage competition galleries; existing organiser and club permissions remain in place.

Use Choose from media library in the article cover field or article-body Image dialog. The selected URL reuses the stored photo. Existing articles are not rewritten when library descriptions change. Article alt text remains editable in the article editor.

## IHFL 6.0 photos

Open https://skor.africa/tournament/inter-hostel-football-league-2026-5u95 and select Overview. Scroll to Tournament media, then Add media. Add a caption and photographer credit, then choose Add photos, up to 30 per batch. In the new frontend, Choose from media library can attach an existing photo without creating another file. Load more photos reveals additional gallery items.

Photos uploaded through the library and shared image uploader are optimised to at most 2000 pixels on the longest edge and under 1 MB for normal raster images. New uploads use a SHA-256 hash of the original file bytes in the uploader's own folder. Re-uploading the exact same original under the same account reuses its existing file, even when the previous form was abandoned. Different crops, edits or accounts can produce separate copies. Existing historical duplicates are not automatically deleted or matched to new uploads.

Removing a gallery item removes that placement, not its underlying file. The library retains it for reuse. This release deliberately does not provide bulk file deletion because articles, profiles and other pages may share the same URL.

## Export and migration

Export catalogue (JSON) downloads every record matching the current filters, with URLs, filenames, stored sizes, upload dates, alt text, captions, credits and gallery placements. This JSON is an inventory, not a file backup.

Select photos, including across pages, then Download ZIP to download the actual stored files and a manifest.json mapping filenames to their metadata and original URLs. Batches are limited to 100 photos and 100 MB for browser memory. Export larger libraries in batches. Downloaded files are the stored web versions, not untouched camera originals. Keep your originals in a separate archive. Moving storage later also requires importing files and updating the site's URL references; exporting does not change live URLs.

## WordPress status checked on 13 December 2026

The wp-media-sync-15m job is active. Recent runs found 28 WordPress images, skipped all 28 already imported and recorded zero failures. These images were copied into the skor-media bucket. Direct uploads on the main site are already supported; use that route for new IHFL photos to avoid keeping copies in both WordPress and SKOR storage. The sync job has not been disabled.

The initial library audit found 3,593 eligible images totalling 2,920,293,276 bytes. The general uploads bucket contains other file types as well, so its full storage usage is not identical to this image-only total. External S3 storage providers are not configured. This library does not move storage to WordPress or an external provider.

## Validation

Five unit tests cover content-hash reuse, upload failures, metadata failure recovery and export size limits. Browser checks at 390 px and 1440 px cover pagination, search, detail editing, picker selection, complete catalogue export and ZIP file downloads. Database checks confirm anonymous access is denied, an unrelated account sees no photos, private buckets return no files, and attaching an already-placed photo does not duplicate its gallery entry.
