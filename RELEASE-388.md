# SKOR Africa v74.6.388: SKOR family ads in every empty ad slot

## Ad space found (37 slots, 7 sizes)
| Size | Where |
|---|---|
| Billboard 970×250 (320×100 on phones) | Top of competition, tournament, season, match, institution pages; news hub |
| Leaderboard 728×90 (320×100 on phones) | Fixtures, standings, lineups, stats, Discover, home feed, news header and article end |
| Inline 600×300 (300×250 on phones) | Match, competition, club, player, games, institution pages |
| Rectangle 300×250 | News articles and news side column |
| Half page 300×600 | Sticky news side column (computers) |
| Native 16:9 | Between stories in the news feed |
| Anchor 320×50 | Bottom of the screen on phones (news; not turned on) |

Only 9 slots had ever carried a paid campaign; the rest showed nothing.

## What's new
- **SKOR family ads** for SKOR Africa, TicketPass (ticketpass.ng, invite.ticketpass.ng), BlankRoom (blankroom.online) and Sellaris (sellaris.app), in all seven shapes, in each brand's own colours and voice. Copy comes from each platform's own site.
- Built from text and CSS plus the brands' tiny marks (under 12 KB in all), so they load instantly on weak networks.
- **Order in every slot:** paid campaign first, then Google ad (news), then a family ad. Ad-free plans see none.
- Each page shows different brands in different slots, rotating daily. Two headlines per brand, with short versions for phone banners.
- Outside links carry `utm_source=skor.africa&utm_medium=house_ad&utm_campaign=skor_family&utm_content=<slot>` so each platform can see the traffic. Views and clicks are logged as `family_ad_view` and `family_ad_click`.
- **Preview page:** `/ads/family` shows every brand in every size (not indexed by search engines).
- Discover's ad slot moved below the page header so the page opens with SKOR's own content.

No database changes.
