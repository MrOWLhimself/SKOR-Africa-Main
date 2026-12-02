# SKOR Africa v274

## Basketball stat console (Match Desk, advanced mode)
A FIBA-standard stat console for basketball, built like the football Match Desk.

Where:
- Admin Match Desk: opening a basketball match opens the stat console automatically.
- Organisers / match officials: game page -> "Open the stat console" (/match-desk/basketball/:matchId).
- The quick +1/+2/+3 scorer stays available under "Quick scoring".

What it records (every action saved with the game clock):
- 2PT / 3PT / FT made and missed, optional shot location on a court diagram (auto 2PT/3PT and paint).
- After a make: assist (one tap), fast break / paint / and-one tags.
- After a miss: blocked by, offensive/defensive rebound (player or team).
- Steals (who lost the ball), blocks, turnovers (player or team), fouls (personal, shooting, offensive,
  technical, unsportsmanlike, disqualifying) with the fouled player, substitutions, timeouts.
- Starting five and changing the five at any time; game clock start/stop (Space bar), +/-1 s, set time;
  next quarter / overtime, full time, reopen. Team fouls per quarter with a PENALTY marker.
- Undo last and delete any line in the log.

What it produces (live, replayed from the log):
- FIBA box score: No (* starters), Min, FG/2P/3P/FT M/A and %, OR/DR/TOT, AS, TO, ST, BS, PF, FD, +/-, EF, PTS,
  DNP, fouled out, Team row and Totals.
- Scoring by 5-minute intervals, score by quarter.
- Points from turnovers, points in the paint (made/attempts %), second chance points, fast break points, bench points.
- Biggest lead, biggest scoring run, points per possession, time with lead, lead changes, times tied.
- Printable FIBA box score sheet / PDF: /basketball/box-score?id=MATCH.
- Public game page shows the live FIBA box score.
- Player stats are saved to basketball_player_stats (leaders, player pages); minutes and +/- saved every 90 s
  while the clock runs, at the end of each period and at full time.

Database: supabase/migrations/20261118210000_basketball_stat_console.sql (included in SKOR-run-in-supabase-sql-editor.sql,
which needs the v269/v270 parts above it).
Tests: tests/unit/basketballBox.test.mjs (minutes across subs and quarters, +/-, efficiency, advanced team stats, flow, shot zones).
