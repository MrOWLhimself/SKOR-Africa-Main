# SKOR Africa v257: Newsroom rebuild (SEO, sports desk, editorial workflow)

## Already live (database and functions, no upload needed)
- Migration `20261117090000_newsroom_desk.sql`:
  - New story fields: image alt and credit, breaking news (with end time), live blog, corrections, author byline, linked match.
  - Canonical sections; existing stories cleaned up (sections normalised, house byline unified, 4 lowercase drafts fixed, 86 stories linked to their matches, missing SEO titles, descriptions and alt text filled).
  - Newsroom team roles (writer, editor, publisher; platform admins are publishers), author profiles, role-checked save and delete.
  - Live-blog updates table.
  - Scheduled publishing job every 5 minutes, which also expires breaking banners.
  - Crawler content for /newsroom, section pages, competition news hubs, author pages and richer article data.
- Sitemap function: /newsroom pages added, `?type=news` Google News sitemap added, club URLs fixed (/club/ not /clubs/).
- Match report function: longer reports (table position, form, head-to-head, scorer tallies), readable slugs for new reports, batch "Refresh match reports" for editors.

## In this upload
- /newsroom is the single news address; /blog and /news redirect to it (301). Story URLs are unchanged.
- New pages: /newsroom/<section>, /newsroom/competition/<slug>, /newsroom/author/<slug>.
- New front page: live scores strip, breaking banner, sticky section nav, scoreline graphics for match reports, results rail, section blocks, competition hubs, most read, load more.
- Article page: reading progress, breadcrumbs, match scorecard header, full byline with author page, updated time, correction box, sticky share bar (WhatsApp first), live blog timeline, related stories by competition, eager hero image, alt text and credit, NewsArticle/LiveBlogPosting + BreadcrumbList schema with publisher logo. Unpublished stories are visible only to the newsroom team.
- Desk: access for newsroom staff, In review tab, return to writer, role-aware publish, Team & authors panel, Refresh match reports.
- Editor: section picker, byline picker, alt text and credit, publishing checklist that blocks publishing, scheduling, breaking news, live updates, corrections, competition and match links.
- seo-render.php: full NewsArticle schema for crawlers, CollectionPage for newsroom pages, /newsroom in static paths.
- news-sitemap.php, robots.txt sitemap line, .htaccess redirects.

## After upload
Submit https://skor.africa/news-sitemap.xml in Google Search Console (Sitemaps), and apply to Google News Publisher Center if not done.
