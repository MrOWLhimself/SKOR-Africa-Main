# Release 353: Content quality for AdSense and search

Version 74.6.353, 14 December 2026. Builds on release 352 (upload 353 instead of 352).

## Why
AdSense reported "low value content". Its crawler saw a site that was 80% thin, templated pages:
2,571 athlete pages of about 44 words and 633 match pages of about 75 words, plus demo pages with made-up data.

## Database and sitemap (live already, no upload needed)
- `20261214180000_seo_rich_athlete_match_pages.sql`:
  - Athlete pages are listed and indexable only with 3+ appearances or a real bio (160+ characters).
    Match pages only when finished with 4+ recorded goals/cards or a newsroom story. Every page stays
    visible to visitors; thin ones are `noindex` and out of the sitemap.
  - Athlete crawler pages now have a written career summary (appearances, teams, goals and assists per game,
    discipline, awards, best campaign), goals by match, clubs, competitions and newsroom stories that mention them.
  - Match crawler pages now have a written match report (result, first goal, half-time score, scorers,
    cards and red cards, current table position of both teams, head to head), plus stories about the match,
    other results from the same round and links to the competition and clubs.
  - Venues need 3+ matches and coaches a real bio to be listed.
- `site-sitemap-live-v34` v23: EKO 2026 and NUGA 28 demonstration portals are left out.
- Result: sitemap from 3,939 to about 1,650 URLs (479 athletes, 448 matches, 285 clubs, 258 stories, hubs).

## This upload
- `seo-render.php`: `/demo`, `/eko2026` and `/nuga28` pages are `noindex`.
- `sitemap.php`: demo pages removed from the sitemap.
- App: demo centre, EKO 2026 and NUGA 28 portal pages set `noindex` for browsers too.

## After uploading
Wait about two weeks for Google to recrawl, then request the AdSense review again.
