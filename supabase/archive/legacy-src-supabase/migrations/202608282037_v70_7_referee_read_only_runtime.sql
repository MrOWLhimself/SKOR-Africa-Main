-- V70.7 runtime hardening: referees are assignment/history only in the core product.
-- Canonical Phase 5 match mutations remain available to organizers/admins.
create or replace function private.phase5_can_referee_write(p_match_id text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select private.current_user_is_admin()
      or private.can_manage_tournament((select tournament_id from public.matches where id=p_match_id));
$function$;

revoke all on function public.referee_update_match_status(text,text) from public;
revoke execute on function public.referee_update_match_status(text,text) from anon;
revoke execute on function public.referee_update_match_status(text,text) from authenticated;
