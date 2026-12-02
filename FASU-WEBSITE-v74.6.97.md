# FASU website and operations, v74.6.97

The FASU public website has been rebuilt around the published Cairo 2026 Games records. Public setup, prototype and database connection messages have been removed. The homepage now presents the concluded Games, latest results, medals, sports, athletes and universities.

## Public pages

- /fasu and /fasu/cairo-2026: Games homepage.
- /fasu/cairo-2026/results: searchable results with sport filters and detailed performances.
- /fasu/cairo-2026/games: programme filters by sport, date and status. Times display in Cairo time.
- /fasu/medals-records: university and country medal tables.
- /fasu/profiles: searchable athlete directory, with country filters and incremental display.
- /fasu/athletes/:id: athlete identity and explicitly linked performance records.
- /fasu/universities and /fasu/universities/:id: institution directory, athletes and medals.
- /fasu/cairo-2026/sports/:key: sport results and programme.

No athlete performances are inferred from university medals or name similarity. Missing marks and names are labelled as not supplied. No timetable is invented when a source timetable has not been received.

## Operations

Sign in with an existing SKOR account and open /fasu/admin. Platform administrators and assigned FASU operators use the same authenticated session and existing database permissions. Director roles remain read-only.

1. Select the Games edition.
2. Add or edit delegations and universities. Linked fields use named selectors.
3. Add or edit athletes and link their university and delegation. Review eligibility and verification before public display.
4. Configure sports, venues and events. Enter athlete or team event entries.
5. Add programme items, their event, venue and times. Change visibility to published when ready. Programme entry uses the device's local time zone and public pages use Cairo time.
6. Add a result against its event. Enter a score or performances and reference the supplied result sheet. Link performances to an athlete where the identity is known.
7. Submit the result, verify it and publish official. Only permitted transitions are shown. Official results must enter dispute before correction.
8. Select a verified or official result in Medals, add the awarded athletes, institutions or delegations, and save. Medal totals become public when the result is official.
9. Use Import data for new CSV records. Download a template, enter existing linked record names or IDs, preview and import up to 500 rows. New participants enter draft/pending review; programme imports remain draft. Duplicate identifying references are rejected. CSV import does not overwrite existing records.
10. Use Audit history to inspect recorded activity. Data rights and sponsors links to the existing governance workspace.

## Backend changes already applied

- public.fasu_public_website(text) provides an allowlisted published edition projection. It does not return birth dates, contacts, eligibility decisions or operator records. Inactive, archived, pending, rejected and draft participant records remain excluded as applicable. Only official results feed public results and medal tables.
- private.sync_fasu_record_governance() maps draft results to provisional provenance and withdrawn results to disputed provenance. This fixes the constraint violation that prevented draft result creation. Medal provenance follows its parent result's current review status at save time.
- Existing base-table RLS and operator permissions remain in force.

The reproducible SQL is in scripts/fasu-public-website-v74.6.97.sql and scripts/fasu-provenance-status-v74.6.97.sql. It does not need to be run again for the current SKOR project.

## Validation and limits

Thirty automated tests, eight public-page render checks, lint, production build and asset integrity checks passed. Authenticated database tests passed result insert, edit, submit, verify, medal replacement, official publication, dispute and withdrawal. All validation writes were rolled back. Unassigned operator writes were rejected and private athlete and role queries returned zero rows.

The public projection was checked as an anonymous visitor: 1,780 eligible athletes, 88 institutions, 38 official results, 114 medals in both the institution and country aggregates. Pending participants remain private. No registration contact or birth date fields were returned. Unknown or unpublished edition requests return no edition.

Device/browser interaction testing could not be completed in this workspace because the preview server failed with uv_interface_addresses. After Hostinger upload, check mobile layout and sign in to exercise the actual operator forms. The published timetable is currently empty; individual athlete result links depend on further supplied identity-level results.

## Hostinger upload

Extract all contents of the dist ZIP into public_html, including .htaccess, replacing index.html, assets and sw.js together. Upload the full build rather than individual hashed assets. Keep a backup of the previous build. The frontend changes become live only after upload. Future published records populate these pages without another frontend build.
