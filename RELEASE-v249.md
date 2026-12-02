# SKOR Africa v249: Fan League by SKOR Africa (core): first deployment IHFL Season 6

A Fan League any competition can activate. Each league has its own fans, points, check-ins, predictions and leaderboards.
One SKOR account can join many leagues. Global fan XP is separate and doesn't count.

## Organisers (Competition dashboard → Fan League)
- **Four-step setup:**
  - basics: name, description, what supporter groups are called (Hostel / Team / ...), group optional or required;
  - activities;
  - points & check-in: attendance 10, exact score 10, right result 5; check-in until N minutes into the 2nd half (default 15);
    location flag-only, with an optional venue point and radius;
  - review → save as draft or publish.
- **Manage:**
  - stats (fans, check-ins, unique and repeat attendees, flagged, predictions, points);
  - the reusable QR, a printable poster (PNG), and copy links for check-in and joining;
  - attendance by match (who, when, QR or staff, flags) and attendance CSV export;
  - fan search with ± points (reason required), staff check-in, hostel correction (reason required; earned points stay with
    the old hostel), suspend or reinstate;
  - leaderboard CSV export;
  - pause or resume.
  - Every action is in the audit log.

## Fans
- **/fan-league/<slug>:**
  - join with display name, optional hostel and rules acceptance;
  - "my card" (points, rank, matches attended, exact predictions);
  - predict (scores lock at kick-off, no edits after, penalties excluded);
  - leaderboards: fans or hostels, this week (Mon–Sun) or season;
  - my points history.
- **/fan-league/<slug>/check-in (the QR target):**
  - shows the live matches; with several live, the fan picks theirs;
  - check-in is open from kick-off through half-time to 15 minutes into the second half;
  - one per fan per match; location is asked for and only flags.

## Engine (database: SKOR-fan-league-core.sql)
- **Data:** fan_leagues, fan_league_members, fan_league_points, fan_league_checkins, fan_league_predictions,
  fan_league_audit. RLS is on and all writes go through functions.
- **Points log:**
  - one live reward per fan per activity per match;
  - a reversal adds a negative entry and keeps the original;
  - points carry the fan's hostel at the time they were earned;
  - the hostel locks at the first points.
- **Automatic scoring:**
  - predictions are scored at full time, re-scored if the result is corrected, and voided if the match is cancelled or
    abandoned;
  - the second-half start is recorded to close check-in.
- **Leaderboard ties:** fans by exact predictions, then attendance, then who reached the total first. Hostels by supporters,
  then check-ins.
