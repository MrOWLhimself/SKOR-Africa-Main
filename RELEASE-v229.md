# Release v229 (app 74.6.210)

## New landing page
Rebuilt to be premium and simple, and to work for brands. Hero: "AFRICAN SPORT / LIVES HERE." The sections, in order:
- Hero (live chip when matches are live)
- Platform numbers
- Matchday tiles
- Competitions
- For brands: presented-by moments, shared images, verified reporting, safe context
- For organisers
- Telegram band: personal-alerts bot and the channel
- Stories
- Newsletter

Sections with no data hide themselves, and broken images fall back neatly. Tested at desktop and phone width with live data, with no horizontal scroll.

## AdSense "low-value content" fixes
1. The AdSense crawlers (Mediapartners-Google, AdsBot-Google) now get the server-rendered page. Before, they received the empty app shell. File: public/.htaccess.
2. The crawler pages now carry the real content. Competitions show tables per group, results, fixtures, top scorers and teams. Matches show a written result, goals and cards, and lineups. Players show their record per competition, clubs their results and squad, and articles their full text. Fixed pages (home, about, how it works, partnerships, competitions, match centre, predict, contact, help) have written copy. Files: public/seo-render.php, plus the SQL function public.seo_page_content (applied live).
3. Pages that exist but have nothing on them yet are marked noindex. Missing pages return 404.
4. The sitemap lists only pages with content (public.seo_sitemap_lists, plus the site-sitemap-live-v34 edge function, both deployed live). That's 28 competitions, 375 match reports, 267 clubs, 1,616 players and 75 articles. It no longer lists about 5,200 empty player profiles, 73 duplicate tournament URLs or empty institution sub-pages.
5. Ads show only on articles of 150 words or more.

Request the AdSense review 2 to 3 weeks after this is live, once Google has crawled the new pages.
