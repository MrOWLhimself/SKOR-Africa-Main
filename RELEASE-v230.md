# Release v230 (app 74.6.211)

- Free-kick goal. New Match Desk button ("Free-kick goal") and a new choice in the organiser's add-event panel. It is stored as a normal goal tagged goal_type "free_kick", so the score, table, top scorers, player stats, fantasy and awards all count it. Timelines show it as "Free-kick goal". Tested end to end (score 1-0, player goals +1, match record and table updated).
- Full time follows the match length (database, live): "Set result" no longer forces 90'. It uses halves x minutes per half, so 30-minute halves end at 60'; stoppage time on the clock is kept.
- Also live already: Match Desk duplicate guard (one kick-off, half-time, second-half start and full time per match; a second goal for the same team within 30 seconds is refused); lighter analytics; session_id index; player totals rebuild scoped to the match's competition.
