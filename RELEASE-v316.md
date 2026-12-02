# v316: referees show up, lineup alerts, suspensions follow competition rules, fair-play table

Database (run SKOR-v316-only.sql):
- Referees and officials: assigned officials had no referee profile (0 on SKOR), so assignments were hidden on match pages, referee dashboards and stats. Every assigned official now gets a profile from their account automatically; the 12 XMAS Cup assignments are linked.
- Lineup alerts: 3 hours and 1 hour before kick-off, teams without a submitted lineup are told (only that team, with a link to submit); at 1 hour the organiser is told who is missing. Runs every 10 minutes.
- Suspensions: cards already create suspensions and suspended players are already blocked from lineups; seasons without their own rules now use the competition's card settings (IHFL: 3 yellows, red = 1 match) instead of "2 yellows".
- Public fair-play table function.

App:
- Competition page: new "Fair play" tab (fewest cards first; yellow 1, red 3).

Data done directly: Achiever FC, Ballon D'or FC and Shine FC team managers made club managers (can bid, answer offers, list players).
