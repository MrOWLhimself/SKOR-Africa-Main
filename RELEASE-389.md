# SKOR Africa v74.6.389: family ad banners on every main page

## New ad slots (each shows a SKOR-family banner until a paid campaign takes it)
| Page | Slot | Shape |
|---|---|---|
| Home `/` | `home_feed_inline`, after "The pulse of the game" | Leaderboard (phone banner) |
| Live Centre `/match-centre` | `match_centre_list_inline`, above the match list | Leaderboard |
| Live Centre (computers) | `match_centre_rail`, top of the right column | Rectangle 300×250 |
| Live, Results, Athletes, Schedule, Rankings, Leaders, Trending, Opportunities, My SKOR | `network_inline`, under the page header | Leaderboard |
| Clubs `/clubs` | `clubs_directory_inline`, under the header | Leaderboard |
| Club pages `/club/:slug` | `club_profile_inline` (paid campaigns only on premium clubs) | Inline |
| Predict `/predict` | `predict_inline`, under the header | Leaderboard |
| Fan Zone `/fan-zone` | `fan_zone_inline`, under the header | Leaderboard |
| Sports `/sports` | `sports_hub_inline`, above "Choose a sport" | Leaderboard |

## News
- `article_mid_2` now also falls back to a family ad, so every in-article slot is filled.
- A news slot showing a family ad no longer keeps its reserved Google-ad height, so there's no empty band under phone banners.
- The phone bottom anchor stays off.

## Rotation
- One rotation for the whole visit (kept in session storage): each banner takes the next brand, so slots on a page differ and the next page continues the cycle. Each brand alternates its two messages.

## Fix
- Leaderboards in mid-width columns (e.g. the Live Centre middle column) drop the picture so it no longer spills out.

Order is unchanged: paid campaign, then Google ad (news), then family ad. Ad-free plans see none. No database changes. The new slot keys show family ads now; to sell them to sponsors later they need rows in `commercial_placements` (a migration).
