# Player statistics sync, v74.6.91

The shared `player_season_statistics_unified` view supplies competition leaderboards, public tournament projections, player dashboard totals and public player profile totals.

Match Center remains the evidence for individual matches. For the connected 1xCup 2026 source, official player season snapshots replace the covered season totals. They are never added to the same season's match totals and never generate invented match appearances. Other tournaments continue using their match ledger.

The initial import covers all 279 players linked from the seven official leaderboards. Eight missing official identities were created by exact external ID. Eleven free-agent profiles retain their historical registration rather than rewriting their match history. Source ages, nationality and position update unclaimed profiles only. Claimed profiles retain owner-managed details. Minutes and preferred foot are not supplied by this source.

The protected `skor-1xcup-player-sync-v1` job runs every five minutes in batches, refreshes mapped players and leaderboard players, and advances through the entire public directory. A full directory sweep is gradual, not a five-minute refresh of every player. Unknown team mappings are reported in `competition_player_sync_state.last_result`; they are not matched by name. Source schema or identity failures do not replace valid snapshots. Write RPCs are service-role only and snapshot reads respect profile visibility.

Checks: all 279 initial player IDs present; Ezeji Ikenna 7 goals, 5 appearances, 2 assists; authorized scheduled function run returned HTTP 200 with 28 successes; unauthenticated write returned 403; public profile returned the same season totals; regression verifies replacement rather than double counting; competition projection tests and build asset checks passed.

Upload the contents of the Hostinger dist archive into the site's public directory. Database migrations and Edge Functions have already been applied. The frontend changes become live when this dist replaces the current upload.

## v74.6.92 live-page correction
The live public competition page showed the same profile twice because match statistics used tournament registration IDs or legacy team/name keys while official totals used profile IDs. The public read merge now resolves registration aliases and unique names within the same team before replacing covered totals. It does not merge database identities. Regression coverage checks that 7 official goals and 2 match-ledger goals produce one 7-goal leaderboard card.
