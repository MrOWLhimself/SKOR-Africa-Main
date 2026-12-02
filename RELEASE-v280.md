# SKOR Africa v280: showcase the platform

## New pages
- /demo and /demo/:sport: sample games built with the real engines. Basketball (FIBA box score), volleyball (FIVB stats), tennis (serve stats, break points, tie-break), a table tennis team tie, athletics (lanes, wind, reaction, countback, meet records). Includes a screen/official report toggle and share cards. The data is marked as sample data.
- /case-studies: WAUG 2026, GATIG 2026, 1xCup, TASFUED Fresher's Cup and Ijebu Premier League, with live counts (skor_showcase_stats) and November 2026 figures as a fallback.
- /records: sport switch. Football keeps its existing records; other sports show single-game highs, meet records, best marks, most wins and champions (skor_sport_records).
- /widgets: widget builder with a live preview and copyable iframe code.
- /embed/sport: keyless widget for partner sites (live, results, upcoming, leaders, table; dark/light; accent; limit). No navbar, cookie banner or install sheet.
- /developers: public data functions, embed parameters and a partner access request (Contact form now has "API and data access" and "Widgets" subjects, prefilled by ?subject=).

## Updates
- Pricing: "Run every sport", plus an "Every sport included" section. Plans and checkout are unchanged.
- Share cards: player of the game on the live basketball box score; top scorer or winner card on volleyball/racket box scores.
- Sport engine pages link to their demo and records. The Sports hub links to the demo.
- Footer: demo, case studies, pricing, widgets, developers, records.
- SEO: seo-render titles and descriptions for the new pages, sitemap entries, llms.txt section.
- CSP frame-src allows 'self' (needed for the widget preview).

## Database (run in the SQL editor)
- 20261118320000_showcase_records_stats.sql: skor_sport_records(text), skor_showcase_stats(text[], text[]). Read-only, public.
