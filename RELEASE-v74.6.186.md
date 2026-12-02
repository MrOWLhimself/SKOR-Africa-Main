# v74.6.186 – My Club hub and club flow fixes

## New: My Club (`/my-club`)
One simple screen for club managers and coaches, linked from the account menu ("My Club").
- **Home:** next match with a "Prepare lineup" button and lineup status, recent results, a to-do list (missing lineup, squad under 11, players without WhatsApp, missing shirt numbers, competitions with no registered players) and quick actions.
- **Squad:** grouped by position, search, add player (name, WhatsApp, position, number; "add another" mode; shirt clash warning), edit number/position, release and restore.
- **Competitions:** every entry with status, registered player count and table position; "Open for entry" list with one-tap Join.
- **Matches:** all upcoming fixtures with lineup status and Prepare/Lineup button; results with W/D/L.
- **Staff:** manager, coaches and pending invites, plus links to the advanced Club OS tools.
- Club switcher for people who run more than one club. Works on phone (no sideways scroll).

## Fixes
- **40 clubs' managers could not see or edit their club.** The access rule (`private.can_manage_club`, used by 11 security policies) ignored `clubs.manager_user_id`, `owner_email` and approved claims. Now included. The old club dashboard and competition registration also use the full rule.
- **Club managers could not add squad players.** The old form created a `players` row first, which only admins may do. New `skor_club_add_player` / `skor_club_update_player` functions check club access and validate name, WhatsApp number and shirt number, and block duplicates.
- **Club squad showed each player once per competition.** The hub now shows one row per player with combined goals and appearances.
- Competition registration listed clubs by case-sensitive email match from a capped full club list; it now uses the server rule.

## Database (applied)
- `20261101180000_club_hub.sql`: `can_manage_club` broadened, `skor_my_clubs()`, `skor_club_hub(club_id)`.
- `20261101180100_club_squad_actions.sql`: deduplicated squad, `skor_club_add_player`, `skor_club_update_player`.

## Known issue (not changed in this release)
`team_players` and `tournament_players` are publicly readable, including `player_phone` and `player_email`.
