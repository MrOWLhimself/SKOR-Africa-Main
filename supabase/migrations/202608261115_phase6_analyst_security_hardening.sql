-- Phase 6 privilege hardening: RPC-only writes, authenticated-only raw reads.
revoke all on public.match_analysis_events from anon;
revoke all on public.match_analysis_sessions from anon;
revoke all on public.match_analysis_event_audit from anon;
revoke all on public.analysis_event_definitions from anon;
revoke all on public.match_analysis_events from public;
revoke all on public.match_analysis_sessions from public;
revoke all on public.match_analysis_event_audit from public;
revoke all on public.analysis_event_definitions from public;
grant select on public.analysis_event_definitions,public.match_analysis_sessions,public.match_analysis_events,public.match_analysis_event_audit to authenticated;

revoke execute on function public.phase6_start_analysis_session(text,text,text) from public,anon;
revoke execute on function public.phase6_get_active_players(text) from public,anon;
revoke execute on function public.phase6_record_analysis_event(text,text,text,text,text,text[],text,integer,integer,text,numeric,numeric,uuid,jsonb,text) from public,anon;
revoke execute on function public.phase6_update_analysis_event(uuid,jsonb,text) from public,anon;
revoke execute on function public.phase6_delete_analysis_event(uuid,text) from public,anon;
revoke execute on function public.phase6_link_analysis_official_event(uuid,text) from public,anon;
revoke execute on function public.phase6_get_recent_analysis_events(text,integer,timestamptz) from public,anon;
revoke execute on function public.phase6_analysis_diagnostics(text) from public,anon;
grant execute on function public.phase6_start_analysis_session(text,text,text) to authenticated;
grant execute on function public.phase6_get_active_players(text) to authenticated;
grant execute on function public.phase6_record_analysis_event(text,text,text,text,text,text[],text,integer,integer,text,numeric,numeric,uuid,jsonb,text) to authenticated;
grant execute on function public.phase6_update_analysis_event(uuid,jsonb,text) to authenticated;
grant execute on function public.phase6_delete_analysis_event(uuid,text) to authenticated;
grant execute on function public.phase6_link_analysis_official_event(uuid,text) to authenticated;
grant execute on function public.phase6_get_recent_analysis_events(text,integer,timestamptz) to authenticated;
grant execute on function public.phase6_analysis_diagnostics(text) to authenticated;
