# WAUG 2026 premium public experience

Version 74.6.146 · 10 October 2026

The redesign covers the Games landing page, sport directory and sport centres, university and athlete directories and profiles, results, live events, schedule, medal insights, records, event reports, navigation and footer. It preserves the existing Supabase result publication and prediction services.

## Design and behaviour

- SKOR lemon accents, deep green headers, warm neutral backgrounds and consistent sporting scorecards.
- Responsive layouts for desktop, tablet and mobile; tables and draws scroll within their own containers.
- Dynamic landing-page scores, programme, medal-table leader and edition statistics.
- Sport centres connect the programme, knockout draw, group standings, results, entries, athletes and honours.
- University profiles include linked athlete rosters; athlete profiles retain statistics, fixtures, performances and awards.
- Share controls use the device share sheet or copy the page URL.
- Football penalty winners use the recorded winner identity; live games do not show a premature winner.
- Sport and university filters survive linked navigation through URL parameters.
- Live and event pages refresh every 20 seconds; other public data refreshes every 60 seconds while visible.
- Basketball event reports display recorded player box scores, with missing values shown as unknown rather than zero.

## Validation

The existing public-section render checks, result verification checks and penalty-winner regression checks pass. Additional render checks used current public WAUG data for the landing page, sports, university, athlete and medal layouts. Modified React files pass ESLint. The production build includes the existing platform checks and generated-asset integrity validation.

Browser screenshot and device interaction QA were unavailable in this environment. The redesign is packaged for deployment; it has not been deployed to skor.africa from this workspace.

## Hostinger upload

The Hostinger archive contains the contents of dist/ at its root. Extract those files into the existing website directory, preserving your server's existing routing configuration. The full source archive contains src/, public/, scripts/, tests/, package.json, package-lock.json, supabase/, database-operations/ and the production dist/ folder.

Database operation files are reference and recovery scripts. Do not execute all files indiscriminately. Earlier unapplied Scrabble operations remain separate from this UI release. A source archive does not include a complete database backup, private uploaded reports or server credentials.
