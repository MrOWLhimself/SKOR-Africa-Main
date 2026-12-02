create or replace function public.activate_club_subscription_from_webhook(
  p_club_id text,
  p_plan_code text,
  p_reference text,
  p_paid_at timestamptz default now()
) returns jsonb
language sql security definer set search_path=''
as $$ select private.v729_activate_club_subscription(p_club_id,p_plan_code,p_reference,p_paid_at); $$;
revoke all on function public.activate_club_subscription_from_webhook(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.activate_club_subscription_from_webhook(text,text,text,timestamptz) to service_role;
