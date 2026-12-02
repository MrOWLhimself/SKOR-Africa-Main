# v312: quieter notifications, security pass, organiser Today view, card counter, captain badge

Database (run SKOR-v312-only.sql):
- Match alerts: one alert per match per follower, updated as the match goes on (was one per kick-off, goal, half time and full time: 162k a month, 1.8% opened, 158 unread per person). Email only at full time; Telegram for goals and full time. Old unread match alerts (about 159,000) marked read.
- Security: 9 functions that changed data with no caller check closed to visitors and logged-in users (internal use only); 51 trigger functions tidied. Visitor-callable functions 558 -> 498, all of which were reviewed (caller checks, public data, or public counters/links by design). Every table already has row-level security.
- Organiser Today: skor_org_today returns today's matches with lineup status, lineups and squads to approve, players waiting, matches with no result, unpaid cards and transfers to approve.
- Share card counter: every save, share, copy, social post and send from Card Studio and the club lineup button is counted (share_card_usage), with stats for the organiser.
- Squad cards know the captain (from the team's latest lineup).

App:
- Notification inbox: "Needs action" first (lineups, squads, cards, transfers, roles), then match updates, then others; tabs to filter. Stronger chime for card, transfer and role alerts.
- Competition dashboard Overview opens with the Today panel.
- Card Studio "Sent & stats" tab: totals, last 7 days, 14-day chart, how cards are used, most used cards and designs.
- Captain "C" badge on the Starting XI and Paper Sheet designs (pitch already had it).
- FW / DF / WB / SS positions now grouped correctly on cards.
