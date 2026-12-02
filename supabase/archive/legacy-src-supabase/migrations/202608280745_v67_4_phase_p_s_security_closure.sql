-- SKOR Africa V67.4 — Phase P-S security closure.
-- Locks internal sync-secret RPCs to service_role and pins legacy function search_path.

begin;

alter function private.phase9_position_group(text) set search_path = pg_catalog;
alter function private.phase9_stat_value(jsonb, text) set search_path = pg_catalog;
alter function private.player_record_identity(text, text, text, text, text) set search_path = pg_catalog;
alter function private.event_is_verified(text) set search_path = pg_catalog;
alter function private.calculate_player_rating_v2(text, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, boolean, integer) set search_path = pg_catalog;
alter function public.competition_sync_touch_updated_at() set search_path = pg_catalog;

revoke execute on function public.competition_sync_get_secrets(uuid) from public, anon, authenticated;
revoke execute on function public.competition_sync_store_secret(uuid, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.competition_sync_validate_cron_key(text) from public, anon, authenticated;
revoke execute on function public.mark_competition_sync_source_result(text, boolean, text) from public, anon, authenticated;

grant execute on function public.competition_sync_get_secrets(uuid) to service_role;
grant execute on function public.competition_sync_store_secret(uuid, text, text, uuid) to service_role;
grant execute on function public.competition_sync_validate_cron_key(text) to service_role;
grant execute on function public.mark_competition_sync_source_result(text, boolean, text) to service_role;

commit;
