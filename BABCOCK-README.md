# Babcock Sports on SKOR Africa

The institution hub is built into the existing SKOR React application, not an external embedded demo.

## Deploy

Upload the contents of `hostinger/` into Hostinger's `public_html`. Preserve your existing server configuration and ensure SPA route fallback remains enabled. Do not upload `source/` to the public web root.

After upload, open:
- /babcock
- /babcock/sports and /babcock/sports/football (all nine sports supported)
- /babcock/competitions
- /babcock/schedule
- /babcock/results
- /babcock/teams
- /babcock/athletes
- /babcock/records
- /babcock/facilities
- /babcock/news
- /babcock/history
- /babcock/office
- /babcock/demo

The main SKOR landing page links to Babcock in Beyond the pitch.

## Database

Setup already applied to project cqnvtzzenifzeojeotcx. One Babcock institution identity and nine sport activations exist. The existing institution public APIs, network results/schedule/athlete APIs and record centre provide real data. No new access policies, roles or privileged functions were introduced. Staff workspace remains /institution/babcock/command with existing appointment-based authorisation.

The profile is a proposal awaiting university approval. Sports are sourced from the university website. No academic session dates, team lists, student identities, competitions, medals or official results were invented. Registration needs the approved session and university officials before opening.

The historical BUNSA 3-1 BUCC reference is stored separately with source date 12/11/2023 and unverified status. It affects no records, standings or medals. Unrelated scholarship text has been excluded. The local university logo is downloaded unchanged from the university's website.

Meeting examples exist only within /babcock/demo. Result entry there previews a card locally and performs no database write.

## Validation

Full existing build checks passed, including competition sync, FASU and WAUG checks. Babcock render checks passed across 22 routes, record fields and demonstration isolation. Anonymous database reads verified. Browser visual QA was unavailable in this environment.

Source excludes dependencies, credentials and environment files. Configure the existing VITE_SUPABASE_URL and publishable/anon key when rebuilding. No server secret belongs in browser environment variables.
