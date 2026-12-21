# SKOR Africa v74.6.377 — one home per role, Get the app, easier organiser start

Includes everything in v376.

## Duplicate dashboards removed
- /dashboard was an old all-in-one page that repeated the organiser, club and player screens. It is now
  the front door: it opens the workspace you use (or used last). If you have several, it shows a short
  chooser: Organiser, each club, Player, plus Referee, Coach or Newsroom where that applies.
  /dashboard?choose=1 always shows the chooser.
- /operations ("Your SKOR workspaces", which listed raw IDs) is merged into that chooser, including match
  assignments. /operations and /operations/assignments redirect there; "Match Operations" is removed
  from the menus.
- Organiser home = /organizer-hub. Player home = /player-hub. Club home = /club-manager-dashboard.

## Organiser hub
- Quick actions row: New competition, Single match, Match day, Share cards, Graphics, Certificates,
  Earnings, Campaign links.
- "Get ready to play" checklist for each competition that has not started: season → at least 2 teams →
  fixtures → first match, with a progress bar and one button for the next step.
- Single matches now appear in the organiser hub (home and Matches). They were only on the old dashboard.
- Single-match organisers are now recognised as organisers (database).

## Player hub
- Tools row: SKOR ID card, Player CV, Share cards, Certificates, Open trials, Account.
- Dashboard switcher shown when the player also runs a club or competitions.

## Get the app (PWA)
- New page skor.africa/app (also /download and /install): one-tap Install where the browser allows it,
  step-by-step guides for Android, iPhone and computer, and a QR code on computers to open it on a phone.
- "Get the app" button in the header (desktop), in the mobile menus, in the footer, and a section on
  the home page. All are hidden inside the installed app.
- Fixed: the browser's install prompt was often missed because the install code loaded late, so the
  Install button on Android could do nothing. It is now captured at start-up.
- Removed the unused old install banner components.

## Database
- Migration `20261222090000_workspace_home_single_matches.sql` (applied; tested first in a rolled-back
  transaction). Reverse from audit_logs row `WORKSPACE_HOME_FIX`.
