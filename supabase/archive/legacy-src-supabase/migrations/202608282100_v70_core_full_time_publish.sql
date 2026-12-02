-- SKOR V70 Core Competition Flow
-- Full Time is the single organizer action that closes and publishes a match.
-- The V66 validation records remain as dormant compatibility infrastructure,
-- but they are no longer a user-facing or blocking workflow.

create or replace function public.v70_full_time_and_publish(
  p_match_id text,
  p_mutation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_time jsonb;
  v_publish jsonb;
  v_match public.matches%rowtype;
begin
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'Match not found';
  end if;

  -- Idempotent recovery: if a previous request reached Completed but the
  -- response was lost, publish the existing final result rather than fail.
  if lower(coalesce(v_match.status, '')) not in ('completed','finished','full time','full-time','ft','ended','closed') then
    v_full_time := public.phase5_mark_full_time(p_match_id, p_mutation_id);
  else
    v_full_time := jsonb_build_object('already_full_time', true);
  end if;

  -- Reuse the proven publication/progression implementation internally.
  -- V70 removes its submit/validate UI and exposes only this one transaction.
  v_publish := public.close_match_and_publish_result(p_match_id, false, null);

  return jsonb_build_object(
    'ok', true,
    'match_id', p_match_id,
    'status', 'Completed',
    'publication_status', 'PUBLISHED',
    'full_time', v_full_time,
    'publication', v_publish
  );
end;
$$;

revoke all on function public.v70_full_time_and_publish(text, uuid) from public, anon;
grant execute on function public.v70_full_time_and_publish(text, uuid) to authenticated;
