# SKOR Africa v330 — one consistent league table

## Database (already applied to the live project)
`supabase/migrations/20261130120000_standings_one_table.sql`
- League phases split into tables (e.g. FUOYE's two campuses) are now ranked table by table. Before, the overall copy ranked all 36 FUOYE teams together and counted knockout results in the league table.
- The stage copy (shown on the public Standings tab) now breaks ties with the overall table's rules (head-to-head, fair play) instead of alphabetically.
- Live competitions recalculated: FUOYE Champions League (36 rows), TCC Cup (12 rows). Ended competitions keep their published tables.

## Website
- Share graphics, the Live Centre mini table, Competition Intelligence and the printed leaderboard no longer list a team twice.
- Graphics Studio standings card: it sorted by a column that does not exist and came back empty; fixed.

## Data fix
- DSL: OBAZZ FC 1-6 SUPER ACCURATE FA — own goal moved to the team whose player scored it, so the goals now match the score.

## Upload
Extract `SKOR-Africa-dist-v330.zip` into `public_html`. Service worker version v74.6.323.
