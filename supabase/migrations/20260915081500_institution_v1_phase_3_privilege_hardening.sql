-- Supabase grants new public-schema functions to API roles by default.
-- Keep public-safe reads available and remove anonymous access to privileged operations.
revoke execute on function public.evaluate_institution_record(uuid,uuid,text,text,text,text,text,uuid,numeric,text,text,text,text,timestamptz,text,text,uuid,text,uuid,uuid,uuid,text,jsonb) from anon;
revoke execute on function public.recalculate_institution_football_h2h(uuid) from anon;
revoke execute on function public.request_institution_history_recalculation(uuid,text,text,text) from anon;
revoke execute on function public.evaluate_institution_milestone(uuid,uuid,uuid,numeric,text,text,date,text,text,uuid,text,text) from anon;
revoke execute on function public.institution_phase3_command(uuid) from anon;

grant execute on function public.evaluate_institution_record(uuid,uuid,text,text,text,text,text,uuid,numeric,text,text,text,text,timestamptz,text,text,uuid,text,uuid,uuid,uuid,text,jsonb) to authenticated;
grant execute on function public.recalculate_institution_football_h2h(uuid),public.request_institution_history_recalculation(uuid,text,text,text) to authenticated;
grant execute on function public.evaluate_institution_milestone(uuid,uuid,uuid,numeric,text,text,date,text,text,uuid,text,text),public.institution_phase3_command(uuid) to authenticated;
