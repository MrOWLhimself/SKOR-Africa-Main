-- These SECURITY DEFINER functions write data but had no login check, and anyone could call them
-- through /rest/v1/rpc without signing in. They recompute from real data (so results could not be
-- faked) but could be spammed to load the database.
-- Callers inside the database are SECURITY DEFINER functions/triggers that run as the owner and are
-- not affected. The website does not call any of them directly.
revoke execute on function public.generate_season_report_snapshot(text, text, text) from public, anon;
revoke execute on function public.rebuild_skor_football_rankings_v2(text, text) from public, anon;
revoke execute on function public.rebuild_sport_rankings(uuid, text, text) from public, anon;
revoke execute on function public.recalculate_referee_stats(text) from public, anon;
revoke execute on function public.recalculate_tournament_player_advanced_stats(text) from public, anon;
revoke execute on function public.sync_gatig_match_to_game_event(text) from public, anon;

grant execute on function public.generate_season_report_snapshot(text, text, text) to authenticated, service_role;
grant execute on function public.rebuild_skor_football_rankings_v2(text, text) to authenticated, service_role;
grant execute on function public.rebuild_sport_rankings(uuid, text, text) to authenticated, service_role;
grant execute on function public.recalculate_referee_stats(text) to authenticated, service_role;
grant execute on function public.recalculate_tournament_player_advanced_stats(text) to authenticated, service_role;
grant execute on function public.sync_gatig_match_to_game_event(text) to authenticated, service_role;
