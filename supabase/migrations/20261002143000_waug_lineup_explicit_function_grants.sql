-- Supabase default function grants may include explicit anon privileges.
revoke all on function public.waug_save_lineup_v1(text,uuid,jsonb,boolean,integer) from public,anon,authenticated;
grant execute on function public.waug_save_lineup_v1(text,uuid,jsonb,boolean,integer) to authenticated;
revoke all on function private.waug_lineup_write_guard(),private.waug_lineup_athlete_identity_guard(),private.waug_lineup_event_guard() from public,anon,authenticated;
