# SKOR Africa v260: Match analysis in stats, profiles and rankings

## Already live (database)
- `20261117130000_paper_sheet_shot_location.sql`: paper-sheet shots no longer need a pitch location.
- `20261117140000_analysis_stats_public.sql`: per-player analysis totals and score; public functions for match analysis, player analysis profile and analysis rankings.
- `20261117150000_stats_queue_restart.sql`: match-statistics refresh job switched back on (every 2 minutes, 50 matches); it had been off since 2 September with 427 matches waiting (backlog cleared by hand); 7 match events with links to deleted player profiles repointed.

## In this upload
- Match statistics page: "Detailed match analysis" (team comparison bars + player contributions) when a match has an analysis sheet.
- Player page: "Match analysis" card with career analysis totals.
- Rankings Centre:
  - Scout Watch / SKOR Score: normal score for everyone, plus an analysis bonus for players with analysis sheets (shown as "+N analysis").
  - New Analysis tab: analysis score, defensive actions, chances created, duels won.
- Sheet entry page: accurate description of where saved entries go.

Official goals, cards, standings and player ratings are unchanged.
