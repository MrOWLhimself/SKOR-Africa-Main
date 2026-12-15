# Release v365: SKOR News polish

## Hub
- Blocks now follow news categories (Football, Match reports, Campus sport, Grassroots, Athletics, Features, Analysis),
  not competitions. Each block: one lead story and four more, "See all" to the section page.
- The live/stories/matches counter is removed from the masthead.
- Image frames are fixed: a portrait or oversized photo no longer changes the size of the hero or any card.

## Match report visuals
- Match report cards and report pages show a match graphic (both crests, the score, round and competition, and the
  best-rated player when a photo exists) instead of a small competition logo. New RPC public.news_match_minis.

## Article
- Wider reading column (up to 760px) and full typography: paragraph spacing, headings, lists, tables with header
  row and zebra rows, images and captions.
- Headline and standfirst no longer compete: bigger headline, lighter standfirst with a lime rule.
- Quotes are set as highlighted cards with a large quote mark.
- Feature photos sit in a fixed 16:9 frame and are shown whole, on a blurred copy of the photo.
- "Source: ..." lines and closing italic notes ("This report is based on interviews with ...") move to a Sources box
  under the story. The story's source name/link (non-SKOR sources) is listed there too.
- Author box shows the writer's photo properly (72px round).
- Player names in widgets (line-ups, Player of the Match, top scorers, player card, Team of the Week) link to the
  player's SKOR profile (/athlete/<slug>). Players without a profile are not linked. Fixes the broken /player?id= links.

## Mobile / PWA
- The article's fixed share bar is removed (sharing stays in the byline), so only the app's bottom menu is fixed at
  the bottom. The mobile anchor ad sits above the bottom menu instead of over it.

## Database (applied)
- 20261215200000_news_player_links.sql: profile links added to news_match_bundle, news_competition_strip,
  news_player_card and news_totw_build.
- 20261215210000_news_match_minis.sql: news_match_minis(text[]).
