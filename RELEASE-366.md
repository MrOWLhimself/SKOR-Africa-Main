# Release v366: new player page (/athlete/<slug>)

## Page
- Rebuilt full-width player page (1320px container; main column + right rail on desktop, rail under the main column
  on tablet, single column on phone). Inter for text, Bebas Neue for display; design tokens in src/styles/athlete.css.
- Hero: shirt-number watermark, responsive WebP photo (cut-out first, then photo, then an initials silhouette),
  "SKOR verified record" and top-honour badges, title-cased name, facts (position, shirt, team, competition, W·D·L),
  Follow · count, Share card, Player CV, Manage (icon, owners/editors only), 150px rating ring with best match.
- Tabs are real addresses: /athlete/<slug>/matches, /career, /stats, /honours, /media, /news (sticky, lime underline).
- Overview: season filter (All time / each season) driving the stat strip, form chart, recent matches and scout
  snapshot; 8-tile stat strip (position-aware: defenders get clean sheets and tackles, goalkeepers get CS, saves,
  conceded, pens saved); form chart of the last 5 rated matches with a text alternative; recent matches with word
  contributions ("Hat-trick · 1 assist · MOTM"), W/D/L letters and rating chips; career by competition with a
  weighted Total row (row cards on phone); match analysis tiles (hidden when there is none).
- Rail: scout snapshot (rules in src/lib/athleteTraits.js), honours (side-scroll cards on phone), lime Player CV card,
  rail_top 300×250 ad with reserved height, WhatsApp share on phone.
- Matches tab with competition and season filters; Career tab with table and team timeline; Stats tab per season
  with Totals / Per 90; Honours grouped by season; Media; News tagged with the player.
- Rating colours: 9.0+ lime, 7.0–8.9 green, under 7.0 amber; one decimal, "–" when unrated. No emoji.
- The "No lineup yet" style notification pop-ups and the daily-streak pill no longer show on player pages.

## Share and previews
- Share card menu: square 1080×1080 and story 1080×1920 (src/lib/athleteCard.js), or copy link.
- Link previews: title "Name · Position · Team | SKOR Africa"; dedicated 1200×630 player image in social-card.php
  (photo, name, position/shirt/team, top honour, four stats, average rating). social-preview-v1 v20 (deployed).
- JSON-LD: ProfilePage → Person (memberOf SportsTeam, affiliation school) + BreadcrumbList. Canonical URL.
- Crawler pages: same title format; tab pages are noindex (the main page is the one in search); UUID and /players/
  links 301 to /athlete/<slug>.

## Privacy
- Manage → "Player page & privacy": cut-out photo, show age (off by default), Player CV on/off, hide from search
  engines (noindex). The CV page respects the switch (owners still see it). No phone, email, DOB or address shown.
- Every profile edit is logged in player_profile_edits (admins can read).

## Database (applied)
- 20261216100000_athlete_profile_page.sql: player_profiles.show_age / search_hidden / cv_enabled / cutout_url,
  player_profile_edits + trigger, display_person_name(), athlete_profile(p_ref) (one call for the whole page).
- 20261216110000_athlete_seo_title.sql: seo_athlete_content title format and search_hidden noindex.
