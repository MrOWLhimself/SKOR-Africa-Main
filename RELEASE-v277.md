# SKOR Africa v277

## Volleyball league tables: FIVB points system
- 3-0 or 3-1 win (and 2-0 in best of 3): winner 3 points, loser 0.
- 3-2 win (and 2-1 in best of 3): winner 2 points, loser 1.
- Walkover: 3 points to the team awarded the match.
- Ranking: match points, then matches won, set ratio (sets won / sets lost), point ratio (rally points won / lost).
- Applies to volleyball and beach volleyball only; every other sport keeps its table rules.
- Works on every recalculation (match completed, result corrected, manual refresh): the original table function is
  kept as private.recalculate_standings_core_base and the volleyball points are applied after it.
- Existing volleyball tables (not Games fixtures) are recalculated when the SQL is run.
  Example, GATIG 2026 Volleyball - Male: OOU 9 -> 8 points and OSPOHAS 3 -> 4 (OOU beat OSPOHAS 2-1).
- Tables show P, W, L, Sets (won-lost), SR (set ratio), PR (point ratio) and the points rule for volleyball;
  football and other sports keep P W D L GF GA GD.

Database: supabase/migrations/20261118250000_volleyball_fivb_standings.sql (added to SKOR-run-in-supabase-sql-editor.sql).
