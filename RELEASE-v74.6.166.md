# SKOR Africa v74.6.166

Public player leaderboard rows now have scoped player/team identities and are deduplicated before rendering. Repeated total snapshots are never summed. Official season snapshots take precedence over match-center or legacy rows. Legacy profile/registration aliases now produce one public player and scorer entry. Season-statistic coverage is scoped to the player's team.

Each statistics tab renders a fresh panel with category-specific keys. Cards display card counts, penalties display penalties scored and missed, and assists remain on the assist tab. Rankings omit players without a recorded result in that category; a missed penalty still qualifies for the penalties list. Numeric string card counts are normalized before adding. This fixes duplicate rows being retained by React across category changes without altering stored player statistics.

The existing match-event refresh and substitution improvements in v165 are included.

## Data captured separately on the live backend

Physics against Childhood Edu, 22 October: half-time changes are approved and publicly readable. #20 Feranmi Samson replaced #8 Job Famous; #23 Nifemi Abraham replaced #9 Opeyemi Olamide. The pairings follow the organizer's supplied order. Both are HALF_TIME events at the configured 25-minute boundary. Shirt numbers are saved to squad and match lineup. The existing Nobil Abefe/Divine Gift event is preserved unchanged at the reported 67 minutes and remains flagged for time review. The match stayed completed and locked at 5–0.

Social Studies against Human Kinetics, 21 October: an official incident records two unidentified second-half player dismissals. The organizer explicitly selected “Names unknown”. No exact minute, player identity or suspension was invented. These are not yet individually attributed timeline red-card events or player card totals.

No database functions, grants, policies or results changed. The unapplied v165 walkover/coach-card database proposal remains pending and must not be run as part of a Hostinger upload.

## Validation

Unit checks cover duplicate snapshots, profile/registration aliases, numeric card counts and category filtering. Browser regression checks repeatedly switch all seven categories at 320, 390 and 1280 pixels, checking row counts, labels, console errors and mobile overflow. All seven unit checks, the 105 browser tab-switch checks, component lint and the complete production build passed.

Upload the dist contents to Hostinger for the statistics display fix to take effect.
