# SKOR Africa v233 (app 74.6.214, service worker v74.6.230)

## Match Centre (/matches/:id): new scoreboard and duplicates removed
- New scoreboard:
  - live clock;
  - status pill: Live and period, Half time, Full time, Upcoming;
  - scorers with OG, P and FK marks, and red cards;
  - penalty result, round, date and venue.
- Share buttons on the scoreboard:
  - WhatsApp: sends the score line and link;
  - Share scoreboard: a 1080×1350 image for Status, Instagram or X, with live minute, scorers, red cards, penalties, Man of the Match and sponsor;
  - Copy link.
- Removed duplicates:
  - the share button in the top bar (copied the link only);
  - the four shortcut tiles (Record event, Lineups, Match stats, Match setup), which repeated the tab bar;
  - the loose "Fixture documents" and "Gate check-in" buttons, now in the Match control header as Documents and Gate.
- "Official console" is renamed "Match control". Event recording, the timeline and the clock controls are unchanged.

## One club dashboard: Club Manager Dashboard
- /my-club now opens the Club Manager Dashboard (same ?club=). Menu, Dashboard and "Switch dashboard" links point there.
- New header: club logo, name, role, player and competition counts, club switcher (dropdown) and Public page button.
- Navigation: Home, Squad, Matches, Matchday and Competitions as main tabs. Everything else is under More. The selected section is kept in the link (?section=matches).
- Home is now short:
  - next match, with Submit lineup and Match page buttons;
  - a To-do list: squads to submit, lineup due, profile not complete, no players yet;
  - counters that open their section;
  - quick actions: Manage squad, Register players, Invite players (WhatsApp), Staff access.
- Full panels (profile editor, fixtures and standings, competition registrations, transfers, roster) now appear only in their own section instead of all on Home.
- The player join link appears on the Squad tab, with WhatsApp, Copy and Preview.
- "Turn on phone alerts" prompt added for club managers.
