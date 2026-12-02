# SKOR Africa v293: 7-a-side ready (IHFL Season 6)

Run `supabase/migrations/20261118420000_team_size_everywhere.sql` (appended under "v293"; also SKOR-v293-only.sql).

## IHFL Season 6 settings
- Players on the field: 7 (it was blank, which meant 11). Lineups: 7 starters including the keeper, matchday squad 7 to
  15, up to 8 substitutes, keeper required. Kick-off check expects 7 starters.
- 2 x 25-minute halves (match clock, auto full time); unstarted fixtures follow it. No extra time: level knockout games
  go straight to penalties (the knockout setting was already "direct penalties").

## Works for any team size now (5, 6, 7, 8, 9, 11-a-side)
- Fantasy: squad = players on the field. 7-a-side: 1 GK, 1-3 DEF, 1-3 MID, 1-2 FWD, max 2 per team (server + app).
- Team of the Week: formations for the team size (7-a-side: 2-3-1, 3-2-1, 2-2-2, 3-1-2, 1-3-2), auto rounds open once
  there are 7 candidates, publishing checks the right size. The TOTW share card picks 7.
- Lineup card shows "Starting 7"; Graphic Studio squad builder has 7-a-side and 5-a-side formations.
- Referee crews: only the slots you fill are used (a single referee is fine for 7-a-side).
