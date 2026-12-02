# SKOR Africa v279: SKOR is multi-sport, and now it shows

## Sport engine pages (for people and for Google)
- /sports: every sport engine with live counts; /sports/{football|basketball|basketball-3x3|volleyball|beach-volleyball|
  tennis|table-tennis|badminton|squash|athletics|scrabble}: what the console does, statistics recorded, official reports,
  formats, live numbers, leaders, competitions, latest results and FAQs.
- Crawlers get full server-rendered pages (seo-render.php) with FAQPage + breadcrumb structured data; pages are in the
  sitemap and llms.txt; "Sports" in the navbar and a Sports column in the footer link every page.
- One content file (src/data/sportEngines.js -> public/sport-engines.json at build) feeds the app, crawlers and sitemap.

## About page
- Rebuilt for a multi-sport platform: live platform numbers, the sports, how it works, mission / vision, features and
  who SKOR is for. Crawler copy updated.

## Discover page
- Rebuilt around sports: sport chips with counts, a spotlight per sport (numbers, leaders, latest results, link to the
  sport page), live now across all sports, competitions by status with sport icons, friendlies, and the sport engines.

## Players, rankings and clubs in every sport
- Player pages: new "Sports" tab with basketball (PPG, RPG, APG, FG%, 3P%), volleyball (points, kills, blocks, aces, digs),
  tennis / table tennis / badminton / squash (wins, losses, sets), team ties and athletics (events, medals, best marks).
  Shown on the overview for players with no football record.
- Rankings: sport switch; football rankings as before, leaderboards for basketball / 3x3 (PPG), volleyball (points),
  racket sports (wins) and athletics (best mark per event).
- Club pages: a Sports strip with the club's competitions in each sport.

Database: 20261118310000_multisport_showcase.sql (skor_sports_summary, skor_sport_overview, skor_player_sport_stats,
skor_sport_leaders, skor_club_sports) in SKOR-run-in-supabase-sql-editor.sql.
