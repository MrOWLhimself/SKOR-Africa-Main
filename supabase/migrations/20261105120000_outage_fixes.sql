-- (Applied live 2026-11-05 after a disk I/O outage, 11:30-12:04 UTC.)
-- 1) visitor_sessions had no index on session_id: every analytics heartbeat and page view scanned the whole table.
create index if not exists visitor_sessions_session_id_idx on public.visitor_sessions (session_id);
-- 2) private.rebuild_player_match_records (runs at every match status change) re-aggregated every record on the
--    platform. Applied via migration scope_player_totals_rebuild: both aggregations now filter to the players of the
--    match's own tournament (tournament totals) and their profiles (career totals). Results are identical.
-- 3) Edge function public_analytics v22: in-memory rate limiting (no analytics_ingest_limits reads/writes),
--    heartbeat writes at most once a minute per session.
