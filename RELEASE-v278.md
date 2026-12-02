# SKOR Africa v278

## Squash in the competition wizard
- Squash had no scoring engine or default rules, so the wizard skipped it. Added (World Squash: best of 5, games to 11,
  win by 2, point-a-rally). The squash stat console already works.

## 3x3 basketball console
- Same Match Desk stat console and FIBA box score: 1PT (inside the arc) / 2PT (beyond) / FT 1, 3 on court (squad 4),
  one 10-minute period, team penalty from the 7th foul, automatic full time at 21, overtime won by the first team to
  score 2. "FIBA 3x3 Box Score" report. Quick scorer shows +1 / +2.

## Individual athlete registration (singles and doubles)
- /register/athlete?tournament=ID for tennis, table tennis, badminton, squash, combat and board sports: singles,
  doubles and mixed doubles (with partner), photo, club / school, category. Contact details, gender and date of birth
  are private to organisers. The old team "join" link sends individual sports here; athletics goes to its own
  registration.
- Each entry becomes a one-athlete (or pair) entry, so draws, fixtures, consoles, tables and player profiles work as usual.
- Organiser review: /organizer/athlete-entries?tournament=ID (approve / reject with reason, copy entry link); linked
  from the competition dashboard.

## Doubles and team ties (tennis, table tennis, badminton, squash)
- Doubles: each side names two players in the console.
- Team ties: one fixture between two teams made of several rubbers. Formats: Davis Cup style, 2S+1D (tennis);
  5 singles, Olympic, Corbillon (table tennis); Thomas / Uber Cup, mixed team (badminton); 3 or 5 strings (squash).
  Pick players and enter set scores per rubber, walkover / not played; tie score = rubbers won, the fixture result and
  the table follow automatically. Player records across the tie, public tie view and SKOR-branded tie report.
  Console: /match-desk/tie/:matchId (button on the match page for organisers).

## Athletics engine
- Fixed: times over a minute were ranked wrongly ("1:52.34" read as 152.34 s). Marks now parse h:mm:ss.xx.
- Ties share a place; horizontal jumps / throws break ties on the next best attempt.
- Qualification across all heats: Q by place plus q fastest losers (advance_fastest).
- "Add qualifiers from previous round" with a lane draw (best seeds in lanes 4, 5, 3, 6...).
- Meet records saved automatically (wind-legal only), personal bests updated, MR / PB / Q / q / wind "w" shown.
- Fixed: the event page compared the user's email with the creator's user id, so only admins could enter results.
- Competition managers and moderators can now run the meet (database permissions were creator-only).
- New: SKOR-branded start lists and results report with medal table and points (/athletics/report?id=ID), linked from
  the meet manager and the competition dashboard; "Copy registration link".

Database (in SKOR-run-in-supabase-sql-editor.sql): 20261118260000_squash_engine, 20261118270000_basketball_3x3,
20261118280000_athlete_entries, 20261118290000_team_ties, 20261118300000_athletics_permissions.
Tests: athleticsResults, teamTies, basketballBox (3x3), setSportBox.
