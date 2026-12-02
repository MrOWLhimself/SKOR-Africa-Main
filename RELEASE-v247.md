# SKOR Africa v247: auto-generate fixtures from the Competition dashboard

Competition dashboard → Matches → "Auto-generate fixtures" (also on the Season page, which was calling a missing function).

- **Format:**
  - League: every approved team plays every other team.
  - Groups: random draw into N groups, or use groups already drawn.
  - Knockout: opens the knockout bracket builder.
- **Rounds:** play once, or home & away (the return leg reverses home and away).
- **Schedule (optional):**
  - first match day, match days of the week, kick-off times and venues;
  - max matches per day (default: times × venues).
  - Each round is played on its own match day(s), and no team plays twice on the same day.
  - Leave the date empty to create fixtures without dates.
- **Preview first:** teams, fixtures, rounds, date range, groups and every fixture by round. "Reshuffle order" or "Redraw
  groups" changes the draw. Nothing is saved until you tap "Create N fixtures".
- **Safety:**
  - only approved/confirmed teams are used;
  - a tournament that already has fixtures needs "Replace fixtures that have not started";
  - fixtures can't be rebuilt once any match has started or has events.

**Database:** run supabase/migrations/20261115090000_fixture_generator.sql (SKOR-fixture-generator.sql).
