# SKOR Africa v74.6.376 — platform audit fixes

Fixes from the full platform audit of 21 Dec 2026.

## 4-a-side and small-sided football
- Competitions kept the 11-a-side match timing (45-minute halves, 15-minute half-time, 15-minute extra time)
  whatever format was chosen, because the competition's own timing always overrode the format. The match
  clock ran 45-minute halves and the match desk tagged second-half events as first half.
- Setting a format on the server (`skor_set_competition_format`) now also sets the halves, half-time,
  number of periods and extra time from the format, as long as the timing is still the default or the
  previous format's timing. Timing an organiser set by hand is kept.
- SAN SIRO TOURNAMENT (4-a-side, no matches played yet) now has 10-minute halves, 5-minute half-time
  and 5-minute extra time. Audit row `FORMAT_TIMING_FIX` keeps the old values.

## Records
- /records "Football records" counted every sport: 310 Scrabble games added 229,350 "goals" (233,944
  shown). The platform-wide records now count football competitions only: 1,316 matches, 3,064 goals.
  Competition and tournament record pages are unchanged. Audit row `RECORDS_RPC_FIX`.

## Pages that did not work
- /admin/security and /admin/production-readiness called backend functions that were never deployed.
  Both now open /production-security (the working security and readiness page); admin menus link there.
- /manager (manager game) called five backend functions that were never deployed. The route now goes to
  the home page; the page source is kept for when the game is finished.
- /season-review without a competition showed only "Tournament required." It now lists finished
  competitions to pick from.
- /fan-missions and /rewards were empty for visitors who were not signed in (401 from the edge
  function). Active missions and rewards are now read directly (they are public) and visitors are asked
  to sign in to take part.

## Clean-up
- Removed unused pages AthletePublicProfileV39 and MyClub, and the two dead admin pages with their libs.

## Database
- Migration `20261221180000_format_timing_and_football_records.sql` (applied; tested first in a
  rolled-back transaction). Reverse from the audit_logs rows `FORMAT_RPC_FIX`, `RECORDS_RPC_FIX`
  and `FORMAT_TIMING_FIX` (old_value).
