-- Phase 5 realtime publication and explicit RPC grants.
do $$ begin
  alter publication supabase_realtime add table public.match_player_participation;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.match_assignments;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.referee_match_reports;
exception when duplicate_object then null; end $$;

revoke execute on function public.get_match_participation_state(text) from public,anon;
revoke execute on function public.phase5_get_match_official_context(text) from public,anon;
revoke execute on function public.phase5_assign_official(text,text,text,text,text,text,text,text) from public,anon;
revoke execute on function public.phase5_respond_assignment(text,text,text) from public,anon;
revoke execute on function public.phase5_start_match(text,uuid,text) from public,anon;
revoke execute on function public.phase5_change_match_period(text,text,integer,integer,uuid) from public,anon;
revoke execute on function public.phase5_record_goal(text,text,text,text,text,integer,integer,text,uuid,text,text) from public,anon;
revoke execute on function public.phase5_update_goal_assist(text,text,text) from public,anon;
revoke execute on function public.phase5_record_card(text,text,text,text,text,integer,integer,text,uuid) from public,anon;
revoke execute on function public.phase5_record_substitution(text,text,text,text,integer,integer,text,uuid) from public,anon;
revoke execute on function public.phase5_record_penalty(text,text,text,text,text,integer,integer,text,uuid,text) from public,anon;
revoke execute on function public.phase5_delete_official_event(text,text,uuid) from public,anon;
revoke execute on function public.phase5_rebuild_participation(text) from public,anon;
revoke execute on function public.phase5_suspend_match(text,text,integer,integer,uuid) from public,anon;
revoke execute on function public.phase5_resume_match(text,uuid) from public,anon;
revoke execute on function public.phase5_abandon_match(text,text,integer,integer,uuid) from public,anon;
revoke execute on function public.phase5_mark_full_time(text,uuid) from public,anon;
revoke execute on function public.phase5_confirm_final_score(text) from public,anon;
revoke execute on function public.phase5_upsert_referee_report(text,jsonb,boolean) from public,anon;
revoke execute on function public.phase5_add_incident(text,text,text,text,integer,text,text) from public,anon;

grant execute on function public.get_match_participation_state(text) to authenticated;
grant execute on function public.phase5_get_match_official_context(text) to authenticated;
grant execute on function public.phase5_assign_official(text,text,text,text,text,text,text,text) to authenticated;
grant execute on function public.phase5_respond_assignment(text,text,text) to authenticated;
grant execute on function public.phase5_start_match(text,uuid,text) to authenticated;
grant execute on function public.phase5_change_match_period(text,text,integer,integer,uuid) to authenticated;
grant execute on function public.phase5_record_goal(text,text,text,text,text,integer,integer,text,uuid,text,text) to authenticated;
grant execute on function public.phase5_update_goal_assist(text,text,text) to authenticated;
grant execute on function public.phase5_record_card(text,text,text,text,text,integer,integer,text,uuid) to authenticated;
grant execute on function public.phase5_record_substitution(text,text,text,text,integer,integer,text,uuid) to authenticated;
grant execute on function public.phase5_record_penalty(text,text,text,text,text,integer,integer,text,uuid,text) to authenticated;
grant execute on function public.phase5_delete_official_event(text,text,uuid) to authenticated;
grant execute on function public.phase5_rebuild_participation(text) to authenticated;
grant execute on function public.phase5_suspend_match(text,text,integer,integer,uuid) to authenticated;
grant execute on function public.phase5_resume_match(text,uuid) to authenticated;
grant execute on function public.phase5_abandon_match(text,text,integer,integer,uuid) to authenticated;
grant execute on function public.phase5_mark_full_time(text,uuid) to authenticated;
grant execute on function public.phase5_confirm_final_score(text) to authenticated;
grant execute on function public.phase5_upsert_referee_report(text,jsonb,boolean) to authenticated;
grant execute on function public.phase5_add_incident(text,text,text,text,integer,text,text) to authenticated;
