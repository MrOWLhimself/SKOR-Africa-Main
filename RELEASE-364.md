# Release v364: SKOR News (/news)

## Addresses
- The newsroom is now SKOR News at /news. Hub /news, stories /news/<slug>, sections /news/<section>,
  /news/competition/<slug>, /news/tag/<slug>, /news/author/<slug>, /news/magazine, /news/archive?page=N,
  /news/reports and /news/reports/<slug>, /news/search?q=, /news/how-skor-ratings-work.
- 301 redirects in .htaccess and React routes from /newsroom, /newsroom/*, /blog, /blog/<slug>, /author/<slug>,
  /reports and /reports/<slug> (except ?tournament= which still opens a tournament's reports), and old section names
  (campus-sports, women-s-sport, data-and-records, interviews).
- Changed story slugs are recorded in public.news_redirects (trigger) and redirected by the server and the app.
- Reserved slugs (section names, tag, author, archive...) are refused by the database and the editor.
- Matches have readable addresses /matches/<competition-round-home-vs-away-date>. UUID links 301 to them
  (public/match-redirect.php and in the app). Slugs live in public.match_public_slugs (2,222 assigned).
- /news/rss.xml (40 newest), /news/sitemap.xml (all /news pages), Google News sitemap now lists /news URLs.

## Design
- One dark theme for hub, lists and articles. Lime accent, 16px cards, no borders, 640px reading column.
- Sticky header with section pills. Score ticker: "Time TBA" instead of 00:00/TBC, FT + score, each chip links to its match.
- Responsive images (480/768/1024) through Supabase image transforms; lazy loading.

## Hub, article, lists
- Hub: masthead with live counter, hero (pinned, else newest high priority within 72h), top 4, Latest 8,
  competition blocks (bento, table, scorers), official reports, most read (7 days), magazine, Team of the Week, newsletter.
- Article: left data rail (match card, player card, latest), right ad rail, breadcrumb, kicker, standfirst,
  byline with share bar (WhatsApp first), widgets via shortcodes, READ NEXT near 40%, POTM box, tags,
  "More from <competition>", corrections block, "Updated" label.
- Widgets: match-card, lineups, timeline, team-stats, standings, top-scorers, player-card, form-guide, bracket,
  potm, team-of-week. Each hides itself without data and links "View on SKOR →".
- Lists: 12 per page with "Show more" (?page=N), tag mini profiles, author pages, CollectionPage JSON-LD.

## Engagement
- Fan Player of the Match vote stays open 48 hours (was 2); notification text updated.
- Ratings explainer page driven by the live rating model. Team of the Week drafts every Monday 05:20 UTC.

## Report generator (publish-match-report-v2)
- Headline "<Winner> <score> <Loser>: <decisive fact>", natural round phrasing ("in the final of ..."),
  title-case display names, venue formats like "7 aside" dropped, 5+ phrasings per sentence type,
  insight headings (no "Match details" / "Scoring charts" / "Form and head-to-head"), widgets embedded,
  "What it means" and Player of the Match sections, no undefined/null/raw IDs.
- Finals, derbies and title deciders are saved as Draft with a review flag for an editor.

## Ads
- News slots: header_leaderboard, rail_top, rail_sticky, left_rail, article_after_lead, article_mid_1/2,
  article_end, hub_between_blocks, feed_native, mobile_anchor. Each: manual campaign -> AdSense -> house promo -> collapse.
- Labelled, reserved height, lazy. Short articles (<300 words) get only after-lead and end. No ads on thin tag/author pages or search.
- /admin/ads: AdSense publisher ID, per-slot unit IDs, ads.txt editor, delivery report with CSV. Auto ads off.
- Manual campaigns: 300KB creative limit, ad category, frequency caps; family-safe competitions block gambling/alcohol categories.

## CMS
- Pin as hub hero (with expiry), priority, SEO title (60) and description (155) limits, "In review" status label,
  review flag badge, reserved slug check, standfirst prompt.

## Database (migration 20261215100000_skor_news.sql, applied)
- Tables: news_redirects, news_sections, match_public_slugs.
- Columns: blog_posts.is_pinned, pinned_until, priority, review_flag; competitions.display_name, family_safe;
  commercial_campaigns.ad_category.
- RPCs: resolve_match_slug, news_tag_stories, news_most_read, news_competition_strip, news_match_bundle,
  news_player_card, news_top_scorers, news_rating_model, news_totw_build, news_ad_report.

## Deploy after uploading this build
- Edge functions site-sitemap-live-v34, social-preview-v1 and publish-match-report-v2 are updated in source and
  deployed after v364 is live (they point to /news and slug addresses that v363 cannot serve).
