# SKOR Africa v74.6.380: live homepage and app feel

Includes v376 to v379.

## Already live (applied to production in this session)
- Migration `20261222150000_public_latest_goals.sql`: `get_public_latest_goals(limit)`, read-only, approved goals on public matches and public competitions from the last 21 days. Reverse: `drop function public.get_public_latest_goals(integer);`

## Homepage: more live
- Live score ticker under the menu: live matches (with minute), latest results and next kick-offs, scrolling; pauses on hover; still on reduced motion.
- Featured match card beside the headline: a live match with score and minute, else the next kick-off with a ticking countdown (days, hours, minutes, seconds), else the latest result.
- New "The pulse of the game" section:
  - "Just in: goals": newest goals with minute, scorer, team, score and competition; refreshes every 30 seconds and new goals slide in.
  - "Players in form": top scorers with goals and appearances.
- Homepage data refreshes every 15 seconds while a match is live (45 seconds otherwise).
- Installed app: compact hero so live content is near the top. Phone: the intro paragraph hides when there is a match to feature.

## Get the app promo (premium card)
- Redesigned app promo: brand panel with three phone previews drawn from today's real scores (results and table, live match, player card); no extra images to download.
- Buttons: "Download now" / "Install now" (one-tap install where the browser allows, Add to Home Screen steps on iPhone, the /app page elsewhere) and "Don't show again" (permanent). Closing asks again after a week.
- Now shows on computers too (centred card); phones get a bottom sheet.
- Waits until the cookie choice is made, never on admin, match desk, print, app, plans or pricing pages.
- Signed-in visitors who already installed are offered goal alerts instead.

## App feel
- "A new version of SKOR is ready · Update" prompt: installed apps now pick up each upload with one tap. (Before, the update was detected but nothing showed it, so the app stayed on the old version until every SKOR window was closed.)
- Pull to refresh in the installed app: pull down at the top of a page to refresh its data without reloading (off on match desk, referee and print screens).
- Soft fade when moving between pages.
- Light tap feel on the bottom bar on Android.

## Checks
- Rolled-back SQL test of the goals feed as an anonymous visitor.
- Build PASS, 287 tests pass, mocked screenshots of the homepage and the promo on phone and desktop with no page errors.
- Not testable here: pull to refresh and the tap feel need the installed app on a real phone.
