# Release v74.6.177

Frontend release: upload the contents of `dist/` to Hostinger. Backend changes made the same day are listed in `BACKEND-CHANGES-2026-11-01.md`.

## Knockout fixture visibility fix
- **Problem:** public tournament pages showed knockout fixtures from a knockout the organizer had only prepared (a draft stage, or fixtures not attached to any published knockout stage) while group matches were still unfinished. Unconfirmed brackets could appear publicly.
- **Fix:** `src/lib/stageVisibility.js` applies the following while groups are unfinished:
  - A draft knockout stage and its fixtures stay private.
  - A published knockout stage still shows its saved bracket early with placeholders, as intended by v190.
  - Tournaments with `qualification_rules.early_bracket = true` keep the full early bracket.
- **Tests:** `src/lib/publicTournamentProjection.js` passes the tournament's early-bracket setting. Both `stageVisibility` and `earlyBracketVisibility` tests pass (2 tests added).
- **Server copy:** the public API (`tournament-public-api`) applies its own stricter rule and hides all knockout fixtures until groups finish. It was left unchanged.

## Email
- Removed `api.resend.com` from the site's Content-Security-Policy (`index.html`, `vercel.json`). The site never called it.
- The security audit script now treats `MAILTRAP_API_TOKEN` as a server-only secret.

## Verification
- `npm run build` passes, including all audits, and `npm run lint` passes.
- Unit tests: 147 of 148 pass. The 1 failure (`waugGamesDay`) is pre-existing and unrelated.
- Apache browser smoke test across 17 routes: no errors; toasts render; security headers present.
- Service worker release bumped to `v74.6.193`, so cached clients pick up the new files.

## Broken database queries fixed (from production logs and a schema check)
Each of these requested a column that does not exist, so it failed with HTTP 400 on every load:
- **Team player-list PDF download** (`lib/squadDocumentService.js`) requested `tournament_players.player_name`. This broke every download, and it is the 400 seen in the browser console.
- **Players page** (`pages/Players.jsx`) requested `match_events.tournament_player_id`. It now reads `player_id`.
- **Rankings Centre, filtered by competition or season** (`pages/RankingsCentre.jsx`) requested `display_name`, `team_name` and `appearances`. It now reads `player_name` and `appearance`; there is no team name column.
- **Player profile** (`pages/PlayerProfile.jsx`) filtered `fan_reactions` by `target_type`/`target_id`, which do not exist. The query is now skipped.
- **Sport engine manager** now reads `teams.short_code`, **Gatig sport statistics** now reads `game_sports.gender_mode`, the **graphics studio** no longer requests team logo columns that `matches` does not have, and the **admin integrity page** now uses the real column names.
- **Match result queries panel** now loads only for signed-in users. Logged-out visitors were getting "permission denied".
