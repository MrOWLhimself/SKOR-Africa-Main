revoke execute on function public.create_gatig_official_data_batch(uuid,text,jsonb,text,text,text,text) from public,anon;
revoke execute on function public.validate_gatig_official_data_batch(uuid) from public,anon;
revoke execute on function public.approve_gatig_official_data_batch(uuid) from public,anon;
revoke execute on function public.apply_gatig_official_data_batch(uuid) from public,anon;
revoke execute on function public.phase9_create_rating_configuration(text,text,integer,numeric,numeric,numeric) from public,anon;
revoke execute on function public.phase9_clone_rating_configuration(uuid,integer) from public,anon;
revoke execute on function public.phase9_activate_rating_configuration(uuid) from public,anon;
revoke execute on function public.phase9_upsert_rating_rule(uuid,text,numeric,text,text,numeric,numeric,text) from public,anon;
