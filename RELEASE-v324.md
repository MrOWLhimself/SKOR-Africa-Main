# v324: league → playoff → knockout progression, athletes and officials for every sport, rankings and Player of the Week

## Database (already applied to the live database)
- 20261124090000_bracket_league_table_names.sql: a bracket made from a league looked for an unnamed table, but league
  tables are called "League" (IHFL), so playoff and quarter-final places would never fill. Table names now match loosely
  ("League"/"Overall"/blank, "Group A"/"A"/"Pool A"). Tested: IHFL league → 3 playoffs → quarter-finals (incl. a penalty winner).
- 20261124091000_players_officials_directories.sql:
  - skor_players_directory: athletes of every sport on the server (the page used to load 5,000 rows per source, so
    non-football athletes mostly never showed and every card said "Footballer").
  - skor_competition_officials / skor_officials_directory: referees and officials per competition and overall, from
    appointments, the referee pool and the referee named on each match (crews typed "A; B; C" are split).
  - skor_latest_potw: the official Player of the Week chosen with the Team of the Week.
  - Team of the Week: knockout rounds have their own round numbers (they were mixed into league matchdays and never got
    a team); repeated "Round 2" names become "Matchday N"; competitions ended 2+ days ago get no new automatic rounds.
  - Player rankings: minimum 2 appearances and 45 minutes (was 1 and 1, so 1-minute cameos topped "goals per 90").

## Front end
- Players page → Athlete directory for all sports: sport filter with counts, sport-aware card numbers, search, paging, official Player of the Week.
- Referees page → Match officials for all sports, with sport filter; officials without a profile listed separately.
- Competition page: new OFFICIALS tab (any sport) when officials exist; Player of the Week card on Overview;
  Statistics tab links to Player rankings (that page was not linked from anywhere).
- Player rankings page: competition name and back link, team names, Goals per 90 tab, the ranking rule shown.
- Menu: Athletes and Match officials links.
