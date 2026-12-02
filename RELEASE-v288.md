# SKOR Africa v288: Fans League phase 1

Run `supabase/migrations/20261118380000_fan_league_phase1.sql` after v286 and v287 (appended to
SKOR-run-in-supabase-sql-editor.sql under "v288"). Tests: `supabase/tests/fan_league_phase1_test.sql` (run inside
`begin; ... rollback;`).

## One prediction per fan per match
- The Fans League now uses the same prediction as the match page and /predict. Predict once, it counts everywhere;
  extras and confidence set on /predict are kept when a fan saves from the Fans League.
- A prediction counts in a Fans League for matches that kick off after the fan joined.
- The old Fans-League-only prediction table takes no new entries (it was empty; anything in it is copied over).

## Settlement
- Scored on the score after 90 minutes + stoppage: extra time and penalty shootouts don't count (shared /predict
  predictions also settle this way now).
- Points at full time. Results under review or protest are held. Optional per league: "Wait for result confirmation".
- Corrections, reopened matches and reviews reverse and re-score automatically; cancelled or abandoned matches void.
- Exact score 10, right result 5 (IHFL), not added together.

## Check-in: two methods, organiser picks
- Location only: inside the venue radius = checked in; clearly outside = refused.
- Location + matchday code: also a 4-digit code that changes every minute, shown to the organiser (Fan League →
  Check-ins) and to accepted match officials on their match console. 5 wrong codes per match locks the fan out.
- No location, weak GPS or at the edge of the venue: goes to the organiser's approval list; points only after approval.
- One match at a time per fan (no two check-ins within 100 minutes). Venue radius and weakest GPS accepted are settings.

## Points, rules and awards
- Fans League points (attendance, posts, challenges, awards, adjustments) also build the fan's lifetime SKOR fan level;
  reversals take it back. Predictions already add to it through the shared prediction.
- Scoring rules are versioned: each match uses the rules in force at its kick-off; mid-season changes are marked and logged.
- Weekly awards: Close week (after Sunday) picks provisional winners by the published tie-breaks, visible only to the
  organiser; Publish announces them. Announced winners can't be changed. Suspended fans and unapproved points never count.
- Shareable winner cards on the public Awards tab.

## Leaderboards and fan page
- Rank movement since Monday, points per active supporter ("fair" hostel ranking, 3+ active supporters), suspended fans
  excluded, tie-breaks shown.
- Matchday streak (consecutive matchdays with a check-in or prediction; days without matches never break it), pending
  points shown separately, "result under review" and "joined after kick-off" states on predictions.
- IHFL groups are now labelled "Hostel"; organisers can choose Team, Hostel, Department, Faculty, Club, Community or School
  (the wizard no longer resets it to "Team").

## Not in this phase
Missions, rewards and credits (funded by SKOR, organisers or sponsors), club supporter pages, achievements: phases 2 and 3.
The SKOR-wide daily fan streak is unchanged; matchday streaks apply inside Fans Leagues.
