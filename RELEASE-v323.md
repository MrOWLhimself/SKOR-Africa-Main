# v323: results stay published after full time; group winners go into the knockout

## Problem
When a match was ended with Full Time, the result was published and then a "full_time" event was recorded.
Any change to match events marked the result "correction required", so the full-time marker un-published the result at once.
Group-to-knockout qualification only uses published results, so it never filled the bracket. The Ability Cup
quarter-finals stayed empty even though all 24 group games were played (22 of them were stuck).
In total 54 finished matches across 5 competitions were affected.

## Fix (database only: supabase/migrations/20261123120000_full_time_keeps_published.sql)
- Match-clock markers (kick-off, half time, second half, full time, periods, extra time, shoot-out start) and saves that change
  nothing no longer re-open a result. Real corrections (goals, cards, substitutions, etc.) still do.
- Results stuck only because of the full-time marker are restored to published (automatic-approval competitions only).
  Old knockout games whose next round was already played are left as they are.
- Brackets are refreshed. Ability Cup quarter-finals:
  QF1 Educational Technology v Educational Management, QF2 Geography & Environmental Management v Computer Sciences,
  QF3 English v Mathematics fc, QF4 Human Kinetics v Political Science.
