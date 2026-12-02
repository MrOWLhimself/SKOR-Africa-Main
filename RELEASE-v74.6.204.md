# v74.6.204 — Engagement pack (share images, awards, fan profile, feed, weekly recap, H2H, sponsors, highlights, accumulators)

## Run in the Supabase SQL Editor
`20261104090000_engagement_pack.sql`. It can run before or after uploading this app; the new screens show errors until it runs. It is safe to run again.
If not done yet, also run `20261103200000_hide_contacts_from_public.sql`, but only after this app (or v222) is uploaded.

## New for fans
- **Share images (1080×1350):** match result with scorers (match page), league table and top scorers (Fan Zone), award winners (Awards page).
- **Awards page** `/awards/<competition>`: Golden Boot, Playmaker, Golden Glove, Player of the Season, Most Man of the Match, Fair Play. All live from match records.
- **Player of the Month:**
  - top 5 shortlisted (at least 2 appearances);
  - the fan vote opens automatically on the 1st for 3 days, then the winner is published (50% stats, 50% fans);
  - alerts go to followers, and "You are Player of the Month" to the winner.
- **Fan profile** `/fan` ("Fan profile" in the menu): level, XP, badges, personal stats.
- **My feed:** results, fixtures, goals, Team of the Week, Player of the Month and highlights from the competitions, clubs and players you follow.
- **Weekly recap:** a Monday alert with last week's Predict and Fantasy points and your clubs' results.
- **Head-to-head** (Predict, H2H tab): challenge a friend for the week in Predict or Fantasy by WhatsApp link.
- **Accumulators** (Predict, Acca tab):
  - 2 to 6 matches, picking 1/X/2;
  - all right pays 9, 18, 30, 45 or 63 points; a miss costs nothing;
  - postponed matches drop out;
  - results appear on the leaderboard, with an alert when settled.
- **Video highlights** on match pages (YouTube plays inline; TikTok, Instagram, Facebook and video links open), optionally tied to a goal. There's a highlights reel in the Fan Zone.

## New for organisers
- **Fan feature sponsors** (More tabs → "Fan feature sponsors"):
  - "Presented by" spots on Team of the Week, Fan MOTM, Fantasy, Awards or the whole Fan Zone;
  - logo, link, tagline and dates;
  - impressions and clicks reported.
- **Player of the Month controls** on the Awards page: open last month's vote or publish now.
- Organisers and both clubs can **add highlights** on the match page.
