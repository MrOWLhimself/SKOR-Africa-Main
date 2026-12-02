# SKOR Africa v235 (app 74.6.216, service worker v74.6.232)

Database changes are already applied live: football_small_sided, street_set_tables, street_set_functions.

## 7-a-side and 5-a-side competitions (e.g. Inter-hostel)
- Each tournament has "players on the pitch": 11, 7 (6 + keeper) or 5 (4 + keeper).
- Lineups follow it: Starting 7 or Starting 5; squad up to 15 (7-a-side) or 12 (5-a-side). The same applies to server validation, the kick-off check (at least 5 or 4 starters) and lineup submission.
- New football rule profiles: "7-a-side (6 + keeper)" and "5-a-side (4 + keeper)".
- Competition wizard: new templates "Inter-hostel 7-a-side" (2×20) and "5-a-side tournament" (2×15), and a "Players on the pitch" choice in Match rules.
- Tournament Settings → Rules: new Match format card (players on the pitch, minutes per half, halves) for existing competitions.

## Street Set (/street)
- Create a Set: name, pitch, day, time, 4v4–11v11, game length (5–20 minutes or unlimited), teams (fresh, permanent or both), public or private, open/approval/invite joining.
- Players join from a link; organisers can add guests who aren't on SKOR yet. Roles: owner, admin, scorekeeper, player.
- Playing day: players tap "I'm in". The organiser builds each game: tap players into two sides, pick captain and keeper, Shuffle, Rematch, Winner stays, or a permanent team.
- Live recorder:
  - continuous clock, no half-time;
  - tap the scorer, then goal type and assist;
  - own goals, saves, cards, keeper changes;
  - undo, End game.
- Every game is final once ended. Finishing twice counts once, and retried taps are ignored.
- Admins can reopen or void a game, and every correction is logged.
- Stats from finished games only: games, W/D/L, goals, assists, G+A, saves, clean sheets, win %, goals per game, provisional Street Set rating, Player of the Match.
- Awards for the day, month and all time:
  - individual: King of the Set, Golden Boot, Playmaker, Golden Glove, MVP, Winning Machine;
  - team: Best Team, Highest Scoring, Best Defence, Longest Winning Streak.
  - Rate awards need a minimum number of games.
- Close the day to save the day report. History lists every playing day with its report. Awards and tables can be shared as images.

## Graphic Studio
- Pro Studio at the top of /graphics:
  - Matchday, Result and Fixtures grid;
  - styles: Cinematic (MATCH DAY with name tags), Script (MATCH with a handwritten "Day" and crest circles) and a club Fixtures grid (home tiles in the brand colour, away tiles dark);
  - sizes: Post 4:5, Story 9:16, Square;
  - brand colour picker, optional photo from the device (never uploaded), live preview, WhatsApp, Share and Save.
- Team logos and colours come from the teams; initials are used when there's no logo. A stadium or grass background is drawn when no photo is added.
- Competition page Fixtures and Results tabs: a Share button on every match opens the poster sheet.
- The older studios are kept under "More design tools".
