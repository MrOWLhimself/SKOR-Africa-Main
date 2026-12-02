revoke all on public.match_analysis_sync_log from anon;
revoke all on public.match_analysis_sync_log from public;
grant select on public.match_analysis_sync_log to authenticated;
