# v268: AI crawler policy, player name links, multi-sport score entry, subdomains switched on

- AI policy: search engines and AI search assistants (Google, Bing, ChatGPT search, Claude, Perplexity, ...) welcome and
  now get the server-rendered page (they do not run JavaScript). AI training scrapers (GPTBot, ClaudeBot, CCBot,
  Google-Extended, Bytespider, Meta, Diffbot, ...) refused in robots.txt and with 403 in .htaccess. New /llms.txt.
- Player links: /athlete/<name> for every player (7,144). Old /athlete/<name-code>, /players/<name> and /player?id=
  links redirect (browsers and crawlers). Database: 20261118160000_player_name_links.sql (live). social-preview-v1 v8.
- Match Centre for other sports (simple mode): organisers record basketball by quarter (+overtime) and volleyball,
  table tennis, badminton, squash and tennis by set/game, with rules checked live and on the server
  (skor_record_sport_score, 20261118170000_sport_score_entry.sql, live). Result, table and score-by-period update.
- Basketball play-by-play recorder: server functions now answer browser CORS (recordBasketballEvent v18,
  basketballGameAction v19, deleteBasketballEvent v18).
- Subdomains: <name>.skor.africa opens the competition/club site at "/" once wildcard DNS + SSL exist.
