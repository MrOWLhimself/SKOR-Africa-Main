# v269: advanced point-by-point scoring (volleyball, beach volleyball, table tennis, badminton, squash, tennis)

Organiser / match official on Match Day: "Point by point" (default) or "Quick result".
- Setup: best of, who serves first, tennis deciding-set match tiebreak.
- One tap per rally under the side that played it: winning actions (Kill, Ace, Block / Winner, Service ace / Smash /
  Ace, Winner, ...) or errors by that side (Service error, Attack error, Net/fault, Double fault, Unforced error, ...),
  with an optional player. Undo last point.
- The database replays every rally with the rules: set/game end (volleyball 25/15, table tennis 11, badminton 21 cap 30,
  squash 11), tennis 15-30-40, deuce/advantage, 7-point tiebreak at 6-6, optional 10-point match tiebreak, serve
  (rally scoring; table tennis every 2 points then every point from 10-10; tennis alternate games and tiebreak order),
  match end. Score, live set and status are written to the match (standings update at full time).
- Public match page: live scoreboard with server, last rallies and player numbers (refreshes every 5 s while live).
Database: supabase/migrations/20261118180000_point_by_point.sql (apply before using; see /home/user/SKOR-point-by-point.sql).
