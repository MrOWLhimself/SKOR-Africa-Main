# SKOR Africa v74.6.383: squad links and scorer capture

## Team player link after joining
- The "Registration submitted" page now shows the team's player link (`/join/team?team=…&tournament=…`) with **Copy link** and **Send to players** (WhatsApp) buttons. It says the link works once the organiser approves the team and opens player registration.
- If a player opens the link before the team is approved, the page says "Not open yet" and asks them to try again later, instead of "registration closed".

## Warnings for teams with no players
- Fixture generator: the preview shows which approved teams have no registered players. Fixtures can still be created.
- Match desk: a banner shows when either team in the match has no registered players.
- Checks are best-effort and never block the organiser (`src/hooks/useSquadReadiness.js`, `src/lib/squadReadiness.js`).

## Typed scorer names on the match desk
- When a scorer's name is typed, the desk suggests close matches from the squad ("Already in the squad? Tap to use the registered player").
- New option, ticked by default: "Add this player to the squad so it counts in their stats". It creates the squad entry (`source: match_desk_late_add`) and credits the goal or card to that player. If the user can't add players, the name is saved as before and a warning explains that it won't count in stats.
- Background: 31 desk goals in 60 days were typed names. 30 of those scorers weren't in the squad, so their goals never reached player stats.

## Tests
- New `tests/unit/squad-readiness.test.mjs` (5 tests). Full suite: 292 pass.
