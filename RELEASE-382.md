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

## Player stats rebuild for imported matches (database, applied)
Migration `20261222120000_imported_match_stats_rebuild.sql` (applied as `imported_match_stats_rebuild`).
- Appearance rule now counts players named in a substitution (on or off) or who took a shoot-out kick. Imported 1xCup squads have no starters marked, so these events are the only proof they played.
- Rebuilt player records for 56 matches (54 × 1xCup 2026, 1 × TASFUED Fresher's Cup 7.0, 1 × Ijebu Premier League) whose approved events had never reached player stats.
- Result: records 285 → 764; goals in those matches 95 → 187. 61 players gained goals, 281 gained appearances, nobody lost an appearance. 3 players lost one goal each: stale records from before the 1 Nov 1xCup correction (event totals now match final scores).
- No approved goal, assist or card is now missing from player stats.
- Backup in `private.backup_pmr_20261222` / `private.backup_totals_20261222`; undo with `select private.restore_imported_stats_rebuild_20261222();`. Audit rows `APPEARANCE_RULE_SUBSTITUTIONS` and `IMPORTED_MATCH_STATS_REBUILD`.
