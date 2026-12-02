# v74.6.187 – Match Desk mobile layout, correct "Next match", competition/season/tournament repair

## Match Desk on phones
Header rebuilt phone-first: clock and period on top, full-width scoreboard (team names no longer cut to "JUSTJO..."),
one large Kick off / Half time / Full time button with Undo beside it, a 3-button tool row (match length, Stats, Report),
a full-width Simple/Advanced switch, and possession as three equal buttons (home / Dead ball / away). The two notices
are merged into one card.

## "Next match" was wrong (FUOYE Champions League)
Fixtures were sorted as text, so fixtures without a date (blank) came first. LSS v NAPSS (Round 2, no date) showed as
next while FINSA v NADSAS (Round 1, 4 Nov 14:45) was first in the fixture list. New `src/lib/fixtureOrder.js`:
dated fixtures first by date and time (9:00 sorts before 14:45), undated after, by round. Used for "Next match" and the
upcoming list on the competition page.

## Competition / season / tournament repair (applied)
`20261102090000_competition_linkage_repair.sql`:
- Created the missing NPFL 2026/27 season (the live tournament, the competition and 380 fixtures pointed at it).
- Linked SPARTAN's tournament back to its season.
- 2 FUOYE teams had no season; copied from the tournament.
- 12 completed competitions (GATIG sports, COSPED, COSMAS) had no current season; set to the latest one.
- 27 seasons had settings different from their tournament (registration shown open on ended competitions, wrong fees,
  match length, points); synced from the tournament. 3 champions copied to NPFL tournaments.
- 14 fixtures (GATIG Volleyball, COSMAS Dean's Cup) pointed at deleted team records; remapped by name to the current
  teams, together with their events, lineups and stats rows (25 team links).

`20261102090100_sync_tournament_settings_to_season.sql` (prepared; not yet applied): keeps season settings in step
when an organiser edits the tournament.
