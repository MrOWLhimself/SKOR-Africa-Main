# SKOR Africa platform connection update, v74.6.94

## Changes ready for Hostinger

The competition dashboard and public competition registry now prefer the configured current_season_id. An explicit historical season still selects its linked tournament. Fixture, tournament-management and analytics links follow the same workspace routes. Legacy season links remain compatible; incomplete season setup remains available as configuration.

Removed the dashboard's five/ten-tournament, 100-player and 20-season sampling limits. Workspace reads now paginate in 1,000-row pages, batch tournament scopes and surface read errors instead of silently substituting empty arrays. Teams retain their tournament registration IDs, so a historical club record does not replace its current registration. Tournament analytics reads shared player statistics, while registration counts still count registered players. Completion status aliases are shared across these views. Delegated competition managers can enter the tournament workspace through their server-checked access context.

The existing commercial inventory now renders on institution home, section, unit, sport and awards pages, plus GATIG home, sport and awards pages. Admin campaign creation can target an institution, Games edition and sport. Filters apply together and require matching page context. Campaign approval, approved creative, assignment status, dates and scope all gate delivery. A new campaign's measurement timer resets when its assignment/creative changes. Banner images use contain sizing to preserve artwork.

The admin form displays placement dimensions and validates the actual uploaded image before creating its draft campaign. One image can cover several placements only when their required dimensions match. Different banner sizes still require separate campaign submissions. Sponsor-proposed replacements continue through the existing organiser approval workflow; no existing banner is automatically replaced or published by this update.

The frontend changes are packaged, not uploaded to Hostinger. Upload the complete dist contents to the web root together, including the assets folder and routing files. Do not mix assets from different builds.

## ChatGPT connection v0.3.0

The existing OAuth server has thirteen additional read-only tools, sixteen tools total. The v0.2.0 tools cover fixtures, results, standings, player registrations, club/team references, goals, assists, cards, match events, shared competition totals and sport-engine results. This update adds:

- get_games_competition_data: Games fixtures, verified results with recorded set/unit scores, and athlete entries linked to the selected competition, season and gender. Canonical profile/person references are included where available. Contacts, DOB, student numbers and medical fields are excluded.
- get_basketball_player_statistics: points, rebounds, assists, steals, blocks and shooting fields from the existing basketball aggregate across tournaments, with identity references where linked. The view name includes GATIG but its definition aggregates basketball_player_stats for all tournaments.

Games results carry source_match_id and sport_engine_event_id where present. Those identify mirrors, not extra matches. Units and legacy sets are alternate score representations and must not be added together. Public pending results and pending athlete entries are excluded.

No new service key or write tool is introduced. The server uses the existing caller-scoped OAuth client and active competition access checks. The connection update is deployed on the existing server URL. The current ChatGPT session still exposes only the previous three-tool catalog, so calls to the newly added tools have not been verified inside ChatGPT. Refresh/reconnect the existing connection and use a fresh session for that final check.

## Verification

Twenty automated tests passed, covering player-source replacement, standings identity/stage handling, season selection, pagination, ad targeting/approval, private scope denial, Games gender/verification filters and private-field exclusion. The five source audit checks, targeted ESLint checks, production build and 570-file asset integrity check passed.

Live authenticated-role reads confirmed access to the required tables/views and found 77 verified completed Games events, 399 Games athlete entries, 36 active sports and 26 placements with configured dimensions. The basketball aggregate currently returned zero rows. Its API support does not mean basketball statistics have already been recorded. The existing ChatGPT competition lookup was also verified after the preceding server release; repeat it after refreshing tool discovery.

## Remaining coverage

This is a concrete set of general fixes, not a claim that every platform flow has passed a complete production audit. Mobile layout, real banner upload/approval/delivery and the new ChatGPT tool calls still need browser/host verification after deployment and connection refresh.

FASU uses its existing rights-approved operation-space sponsorship source. This update does not bypass FASU approval by inserting platform campaigns there. WAUG's portal still uses prototype data. Those two commercial adapters remain separate work before their traffic can be sold as fully connected competition inventory. Institution award targeting currently covers an institution's awards page; a separate selectable individual award-edition placement remains outstanding.

Detailed athletics, combat, racquet and other player metrics still require the corresponding engine/history adapters and recorded source data. Games-only competitions without a canonical tournament-season link are not guessed into this API. Historic seasons and Hall of Fame sources outside the paginated workspace still have their own archive limits. Broad database read policies and the remaining frontend permission paths need a separate security audit; this release's narrow API checks do not certify every existing table policy.

The package includes all earlier v74.6.93 homepage, Telegram/PWA and player-sync work.
