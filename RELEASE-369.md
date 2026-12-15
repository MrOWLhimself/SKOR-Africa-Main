# Release 369 · Match data, rating coverage and Skor Cast

Includes everything from v368 (Instagram card rotation). If v368 was not uploaded yet, upload this one instead.

## Match desk
- **Assisted by** step after every open-play goal: big "No assist" button, teammates on the pitch first, "Skip" link.
  The answer is saved with the goal (`skor_set_goal_assist`), so assists are counted once.
- Capture log shows each goal's assist with **Add assist / Change assist** (locked matches ask for a reason).
- **Full-time lineup sheet**: when a team has no lineup at full time, the desk asks for the starting players
  (pre-ticked from the match events) and saves them with `skor_record_late_lineup`. Ratings and an unpublished
  Team of the Week round refresh straight away.
- **Cast** button: Skor Cast controls (see below).

## Organisers: new "Match data" tab
- Assist coverage % for the last 28 days (target 70%).
- Settings: require lineup before full time, Team of the Week period / formation / auto / fan vote, fan Man of the Match.
- Goals still waiting for an assist answer, with Fix.
- Matches missing a lineup, with Add lineup and Remind.
- Team of the Week panel now defaults to the saved formation.

## Ratings
- **Basic** badge on ratings from matches that only logged goals, assists and cards; **est.** badge when minutes were
  estimated (no lineup). Badges link to /news/how-skor-ratings-work, which now explains Basic/Advanced data,
  estimated minutes and confidence.
- Rating engine split into basic and advanced parts (stored per rating). The live model (v1) gives the same numbers as
  before. A new **v3 draft** (MOTM bonus, clean sheets for keepers/defenders in Basic matches, saves, goals-conceded
  penalty, advanced cap) is ready but **not active** until approved.

## Team of the Week
- Auto Team of the Week respects the "fan vote" setting: off = published straight away, on = 48h fan vote first.
- Card Studio uses the official published round (same XI as the competition page); a custom date window is still there.

## Skor Cast (new)
- `/cast/<match>?k=<key>`: transparent 1920×1080 overlay for an OBS Browser source. Scorebug with clock and added time,
  automatic GOAL banner (scorer, minute, assist), full-screen cards (stats, lineups, goals, half-time, full-time,
  up next, sponsor), rotating sponsor logo, SKOR CAST mark. Live updates plus a 30s check; no banners or pop-ups on it.
- Match desk **Cast** panel: copy/open/new link, clock (start, pause, reset, period, added time, fix time),
  scorebug on/off, cards, optional preview, watch link with **Go LIVE**.
- Match page shows the stream and LIVE badge from the Cast panel.
- `/help/skor-cast`: OBS setup guide with a live demo.

## Database (already applied)
assist_prompt, rating_fairness_engine, match_data_tools, rating_coverage_fields, skor_cast, totw_fan_vote_setting.

## Still pending
- After v368/v369 upload: apply `20261216120000_instagram_news_card.sql`.
- v3 rating model: waiting for approval of the before/after report.
