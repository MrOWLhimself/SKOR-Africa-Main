# SKOR Africa v276

## Pro stat console: volleyball, beach volleyball, tennis, table tennis, badminton, squash
Opened from Match Desk (admins: any match; organisers / match officials: "Open the stat console" on the match page,
/match-desk/sport/:matchId). WAUG fixtures stay on Games operations.

Volleyball / beach volleyball
- Starting six per set in rotation order (I-VI) + up to 2 liberos; beach: the pair. Prompted at the start of every set.
- Live court view (front row IV III II, back row V VI I); rotation follows side-outs; the server is known on every rally.
- Rally actions: Kill (+ setter assist), Block (1-3 blockers), Ace and Serve error (credited to the server automatically),
  Attack error, Net / ball handling / rotation / other fault, Point (no detail).
- Touches that do not end the rally: Reception (perfect / positive / negative / error = opponent ace), Dig,
  Attack kept in play or blocked (opponent block point), Set.
- Substitutions and timeouts per set. Undo last, delete any action from the log.
- Box score (FIVB style): sets played, points (attack / block / serve), attack kill-err-blocked-attempts-eff%,
  block points, serve ace-err-att, reception exc-err-att-eff%, digs, set assists, opponent errors, team totals,
  set scores with durations, timeouts and substitutions, longest runs. Saved to volleyball_player_stats.

Tennis
- Serve tracked: Fault (1st serve) -> second serve; fault again = double fault. Ace, Winner, Unforced / Forced error.
- Stats: aces, double faults, 1st serve in %, 1st / 2nd serve points won, break points won and saved (detected
  automatically from the score), service and return points won, winners, unforced and forced errors, longest run.

Table tennis, badminton, squash
- Points with winner / ace / error types, timeouts (table tennis); points won on serve and on receive, winners,
  errors, service aces and faults, longest run.

All: match details for the report (match number, 1st / 2nd referee or chair umpire, scorer, line judges, supervisor,
coaches, captain), SKOR Africa branded match report with QR code (/sport/report?id=MATCH), live box score on the
public match page.

## End-to-end flow check (competition -> report) and fixes
1. Competition / tournament creation: wizard offers volleyball, beach volleyball, tennis, table tennis, badminton and
   stores the sport name the consoles use. OK. (Squash is not in the sport catalog yet.)
2. Player registration: unchanged (team squads; individual sports use one-player entries).
3. Matchday lineup (club -> organiser): BROKEN for non-football - every tournament without "players on field" needed
   11 starters and a goalkeeper (app and database). FIXED: rules per sport (volleyball 6 / squad 14, beach 2,
   basketball 5 / 12, handball 7 + keeper, futsal 5 + keeper, tennis / table tennis / badminton 1-2 ...);
   goalkeeper button only where the sport has one.
4. Lineup -> console: the consoles now pre-fill the starting six / five from the lineup the club submitted.
5. Game start / scoring: organisers could NOT reach scoring on the match page for non-football sports (the page always
   showed the public view with editing off). FIXED: the match page now detects the organiser and shows the scoring
   panel and the stat console button. First rally / clock start sets the match Live.
6. Match centre: score and set scores update from the console (matches.home_score / away_score / games_score_units).
7. Match events: live box score + rally log on the public page.
8. Report: SKOR branded report page; standings recalculate when the match is completed.
   NOT CHANGED: the table gives 3 points for a win, 0 for a loss in every sport. Volleyball's 3-2 rule (2 / 1 points)
   is not applied yet.

Database: 20261118230000_set_sport_pro_console.sql, 20261118240000_sport_aware_lineups.sql (in SKOR-run-in-supabase-sql-editor.sql).
Tests: tests/unit/setSportBox.test.mjs (rotation, server credit, kills/assists/blocks, reception, tennis serve and break points).
