# Release 351: Write for SKOR and Campus Reps

Version 74.6.351, 14 December 2026. Builds on release 350 (upload 351 instead of 350; it includes everything in 350).

## New public pages
- `/write-for-skor`: what the newsroom publishes, who should apply, what writers get, how it works,
  standards, and an application form (beats, competitions, experience, writing samples, author bio, X handle).
- `/campus-reps`: what Campus Reps do, who should apply, what they get, how it works, and an application
  form (institution, faculty, level, campus competitions, role in campus sport, motivation, socials).
- Page copy lives in `src/data/recruitment.js`. Crawlers get the same content from `seo-render.php`
  (`public/recruitment.json`, generated at build). Both are in the footer, the sitemap and `llms.txt`.

## Applications (database, applied live)
- `20261214140000_skor_applications.sql`: `skor_applications` table (no direct access), `skor_apply`
  (anyone; validates fields, one open application per email per type, hourly flood limit),
  `skor_applications_list` and `skor_application_review`.
- Newsroom publishers review writer applications; platform admins review both.
- Approving a writer creates their author page (`/newsroom/author/<name>`) and writer access, linked to the
  SKOR account with the same email. If there is no account yet, approval explains that they must sign up first.
- Each application also emails the SKOR inbox through the contact form service.

## Where to review
- Writers: `/admin/newsroom` > Staff > Writer applications (also `/admin/applications?type=writer`).
- Campus Reps: `/admin/applications`.

## Checks
- Database flow tested in a rolled-back transaction: anonymous apply, duplicate refused, missing fields
  refused, anonymous list and table access refused, publisher approval created author page and writer access.
- `npm run build` exit 0, PASS line. `verify-release-339` passed. Unit and reliability tests: 224 pass,
  2 known failures (#94, #226).
- Pages render in the browser at desktop and phone width with no errors or sideways scrolling.
