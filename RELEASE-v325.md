# v325: playoffs with more than one round

Each table in "League or campus tables, playoffs and knockout" now has a Playoff rounds setting (1, 2 or 3).
With 2 rounds, round-1 winners meet in order (winner of playoff 1 v winner of playoff 2, 3 v 4, 5 v 6, ...) and only
the round-2 winners reach the knockout. Example: 5 direct + positions 6-17 (6 games) -> 3 second-round games -> 5 + 3 = 8
in the quarter-finals. Winners move on automatically as results are published.

- Database (already applied): 20261126090000_playoff_rounds.sql patches create_progression_bracket_v188.
  One playoff round behaves exactly as before. Tested in a rolled-back transaction (16 fixtures created correctly).
- Front end: bracketPlan.js (playoff rounds, knockout rounds numbered after them), PlayoffRulesEditor (setting and
  a plain explanation of each round), ProgressionBracketModal (count and manual draw use the last playoff round),
  knockoutRounds.js / PublicKnockoutBracket ("Playoffs round 1", "Playoffs round 2" shown as separate columns).
- Tests: new bracketPlan test for two rounds; all bracket tests pass.
