# Release 374 · Skor Cast complete

Includes everything from v373.

## On the overlay (OBS)
- Banners for yellow cards, red cards and substitutions (6 seconds), as well as goals (9 seconds). Events that
  arrive close together queue, so each one is seen.
- New full-screen cards: Standings (the match's group, top 6, both teams highlighted in their colours) and
  Player of the Match.
- "Powered by SKOR" mark. Organisers on the custom branding plan can add their own logo and hide the mark.
  The free plan shows up to 2 sponsor logos; sponsor placement shows all of them. The server enforces both.
- A small Reconnecting dot shows when the live connection drops. The last score stays on screen and the
  overlay checks every 30 seconds only while realtime is down.
- Basketball scorebug: score, quarter, game clock counting down, team fouls with BONUS at the limit.
- Link options for one stream: &layout=top-center|top-left|top-right|bottom|bottom-left|bottom-right,
  &theme=light, &accent=FF8A3B, &template=football|basketball.

## On the match desk (Cast panel)
- QR code for the overlay link.
- Clock nudge −10s / +10s.
- Quick goal: tap the team, pick the scorer. It is saved through the normal goal flow (assist and confirm
  steps included), so the official record and rules are unchanged.
- Standings and Player of match buttons.
- The basketball console has a Cast button too (link, QR, cards, watch link).

## For organisers
- Competition dashboard → Publicity → Skor Cast (live overlay): scorebug position, accent colour, sponsor
  rotation, logo and watermark (branding plan), and a watch link with Go LIVE for every upcoming or live match.

## Telegram
- Kick-off and goal posts get a second "Watch live" button when the match has a live https stream link.
  (Edge function telegram-channel-worker redeployed, version 11.)

## Database (already applied)
- Migration 20261220090000_cast_phase1_complete.sql: new cards, centre layouts, overlay logo, plan rules,
  standings / Player of the Match / basketball data in the overlay, +/-10s clock nudge, Telegram watch link.
  Previous function definitions are saved in audit_logs (CAST_PHASE1_COMPLETE) for rollback.

## Checks
- Rolled-back database test: standings for a 1xCup 2026 group match with both teams highlighted; Player of
  the Match; basketball block; free plan keeps the mark and 2 sponsors; −10s stops at zero.
- 280 unit and reliability tests pass (new: overlay banners, link options, basketball clock, Telegram button).
- Browser check of every banner, card, basketball and layout demo; a wrong overlay key is refused.
