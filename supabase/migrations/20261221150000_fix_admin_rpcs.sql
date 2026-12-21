-- Fix two admin RPCs that returned 404 in the browser.
-- 1. public.is_platform_admin() was never created, so network_admin_intelligence,
--    institution_benchmark_summary and queue_network_recalculation always failed (42883).
--    Recreate it as a wrapper over the existing private.current_user_is_admin().
-- 2. skor_card_rewards_admin joined app_users.id (text) to card_owner (uuid): 42883.
--    Also accept admins identified through app_users, not only the JWT app_metadata.
-- Reverse: drop function public.is_platform_admin(); restore skor_card_rewards_admin from the
-- audit_logs row ADMIN_RPC_FIX (old_value).

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
set search_path to ''
as $$ select private.current_user_is_admin(); $$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

do $mig$
declare
  v_old text := pg_get_functiondef('public.skor_card_rewards_admin()'::regprocedure);
  v_new text;
begin
  if strpos(v_old, 'left join public.app_users au on au.id = o.owner') = 0 then
    raise exception 'skor_card_rewards_admin: join text not found';
  end if;
  if strpos(v_old, 'if not coalesce(public.is_admin(), false) then') = 0 then
    raise exception 'skor_card_rewards_admin: admin check text not found';
  end if;
  v_new := replace(v_old, 'left join public.app_users au on au.id = o.owner', 'left join public.app_users au on au.id = o.owner::text');
  v_new := replace(v_new, 'if not coalesce(public.is_admin(), false) then', 'if not (coalesce(public.is_admin(), false) or private.current_user_is_admin()) then');

  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('ADMIN_RPC_FIX', 'function', 'public.skor_card_rewards_admin',
          'Fix text=uuid join and admin check in skor_card_rewards_admin; add public.is_platform_admin() wrapper',
          jsonb_build_object('definition', v_old), jsonb_build_object('definition', v_new));

  execute v_new;
end
$mig$;
