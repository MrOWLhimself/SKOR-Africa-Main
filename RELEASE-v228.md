# Release v228 (app 74.6.209)

Match-day shirt numbers (kit changes).

- Lineup page, "Roles and bench" step: a "Kit for this match" choice (Home, Away, Alternate, Bibs / changed numbers). With any kit other than Home, every player gets a number box pre-filled with the registered number. Changed numbers show "reg. #8" underneath. The registration is never changed.
- Checks: numbers must be whole numbers from 0 to 99, and no two players can share a number in the lineup. A warning (not a block) appears when a player wears another squad member's registered number.
- Organiser lineup review: shows the kit and "(reg. #8)". After a lineup is submitted or locked, the organiser can change a player's number with the pencil button (for example, a player arrives in another shirt). Each change is logged with who, when, old number, new number and reason.
- Start list and match sheet print "Name (reg. #8)" when the numbers differ, plus the kit next to the team status. The Match Desk shows "reg. #8" under the player.
- Stats are unaffected: goals, cards and ratings attach to the player's registration, not the shirt number.
- SQL to run: supabase/migrations/20261104130000_matchday_shirt_numbers.sql (kit column, registered number on lineup rows, number checks, kit and number-change functions). Until it runs, teams can still enter changed numbers, but the kit, the "reg. #" note and the organiser pencil need it.
