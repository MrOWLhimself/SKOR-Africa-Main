# WAUG blue and white release

WAUG blue (#0756c9), navy (#071a3b) and white across the new Games layout. SKOR lemon remains the winning-team indicator. Result and record cards carry WAUG and SKOR identity, larger values, source context, verification status and the public web address for screenshots.

The public university directory and selection lists use the organiser's confirmed 23 accredited institution IDs. Non-listed university profiles are unavailable through the directory lookup, and the home university count is 23. Source results and medal evidence remain archived. Accreditation changes require updating src/lib/waugAccreditation.js; the list is deliberately pinned to the organiser's final list.

Checks: modified-file ESLint, record card/date/tie/pagination checks, accredited directory regression, 11 public page render checks, production build and dist integrity. Visual browser QA is not available in this environment. No live deployment has been performed.

Upload the Hostinger ZIP contents to the document root, including routing files. The full source includes the build, source, tests and existing SQL reference files. Do not run every SQL file.
