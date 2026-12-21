# SKOR Africa v74.6.382 — fair fixtures and competition settings fixes

## Fixture generator (database, already applied)
Migration `20261222090000_fair_fixture_order.sql` (applied to production as `fair_fixture_order`).
- Odd team counts: the bye now rotates through every team, so home games are balanced (11-team league: every team 5 home / 5 away, was 4–6).
- Kick-off order within each matchday is now shared out fairly. Before, one team played the first match in 10 of 11 rounds. Now each team opens 3–5 times per 11 rounds, chosen by a seeded shuffle so it is fair but repeatable.
- Audit row `FIXTURE_GENERATOR_FAIR_ORDER` stores the old and new function definitions. DOWN section in the migration restores them.
- Existing fixtures are not changed; it applies the next time fixtures are generated.

## Competition settings
- Draw points of 0 were being replaced by the default when the settings page loaded (`||` bug). Fixed for win/draw/loss points.
- Changing win/draw/loss points now recalculates the standings table straight away (before, the table kept the old points until a repair was run).
- Removed the "Card Counting Scope" and "Game Count" selects: nothing on the server used them, so changing them did nothing.

## Competition documents
- Leaderboard PDF: group competitions now show each team's position within its group plus a Group column (before, rows were numbered 1–N straight through all groups).

## Checks
- Player ranking PDF checked against match records: 0 mismatches across 711 scorers (last 120 days).
