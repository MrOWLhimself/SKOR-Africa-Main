# SKOR ChatGPT connection 0.2.0

The existing OAuth-protected `skor-plugin-mcp` server now registers eleven additional read-only tools. Existing account and competition-access tools remain unchanged. No frontend upload is needed for this server update.

| Tool | Shared source |
| --- | --- |
| get_fixtures | matches, scheduled/live and other non-completed recorded statuses |
| get_results | matches, completed status aliases |
| get_standings | standings, latest row per tournament/season/stage/group/team |
| get_players | tournament_players, canonical profile/person references |
| get_clubs | participating teams, canonical club references |
| get_top_scorers | player_season_statistics_unified, goals |
| get_assist_leaders | player_season_statistics_unified, assists |
| get_card_leaders | player_season_statistics_unified, yellow/red cards |
| get_match_events | match_events, visible confirmed/approved events |
| get_competition_statistics | shared player statistics and match counts |
| get_sport_engine_results | tournament-bound sport engine events, sets/periods, performances and points leaderboards |

Every tool accepts exactly one competition_id or competition_slug. season_id and tournament_id select history. Otherwise the current season is used; ambiguous history is rejected rather than merged. limit defaults to 30, maximum 100; offset supports pagination. The response supplies scope, query time, source and links where applicable. Leaderboards combine a player's canonical identity across selected tournaments and retain source attribution.

Examples after refreshing the connection's tool discovery:

- Show the latest 1xCup results.
- Show 1xCup 2026 standings and top scorers.
- Which players lead assists and yellow cards in TASFUED Super Cup?
- Show the recorded events for this match.
- Show verified volleyball set results from this tournament's sport engine.

## Access and verification

The server retains Supabase OAuth middleware and the caller's user-scoped client. It uses no service key. Private scopes require an active relationship through the existing plugin access function. Public reads additionally check publication and event visibility. Fields are explicitly selected; player contacts, account IDs, team payment information and internal match reports are excluded.

Eight targeted tests cover access denial, season selection, mixed-case completion, public event visibility, standings deduplication, pagination/field privacy, canonical leaderboard identity and verified sport set results. Live authenticated-role reads verified access to matches, standings, players, teams, unified statistics and engine tables. The existing ChatGPT get_competition tool continued to work after deployment. Ezeji Ikenna's live shared season total was seven goals at verification.

The ChatGPT session still exposes the previous cached tool catalog. The new tools have not yet been invoked from ChatGPT itself; refresh/reconnect the existing SKOR connection and verify its new tool discovery. This does not require changing the server URL or OAuth identity. Keep a fresh-chat test of each new tool as a release check.

## Coverage limits

- Detailed sport results are available only where the tournament-bound engine has recorded them. Competition-only or Games-only bindings without a tournament mapping are not guessed into a season.
- Games-specific athlete registration and Games results outside the shared tournament/engine tables still need a dedicated adapter.
- Shared player totals expose goals, assists, cards, appearances and recorded minutes/awards; they are not a complete metric catalog for every sport. Missing source data must not be presented as verified zero performance.
- Recorded overdue fixture statuses are preserved. This API does not repair scheduling data.
- Stored standings remain authoritative for configured points and adjustments. This update does not recalculate the database or merge identities by name.

## Remaining platform milestones

1. General navigation audit: competition context and history, tournament operations, season filtering, institution scope and operational analytics. Keep season configuration out of a second organiser workflow.
2. Shared sponsorship inventory across competition, institution, awards and sport pages: explicit placement ID, dimensions, context, organiser approval, creative version, scheduling and measured delivery. Sponsor banner replacement must retain the approved placement and enforce review rules.
3. Extend the API with Games athlete/results adapters and metric schemas per sport, then verify parity against the corresponding public pages across several competitions and sports.

These are outstanding milestones, not claimed complete by this connection release.

Source changes: supabase/functions/skor-plugin-mcp/index.ts, reads.mjs, tests/plugin/reads.test.mjs. Test with `node --test tests/plugin/reads.test.mjs`.
