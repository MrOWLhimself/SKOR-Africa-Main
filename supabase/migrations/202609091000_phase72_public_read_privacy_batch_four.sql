begin;

create or replace function public.get_public_fan_prediction_count() returns bigint
language sql security definer set search_path='' stable
as $$ select count(*)::bigint from public.fan_predictions $$;

create or replace function public.get_public_match_prediction_sentiment(p_match_id text) returns jsonb
language plpgsql security definer set search_path='' stable as $$
begin
  if nullif(btrim(p_match_id),'') is null then raise exception 'Match ID is required'; end if;
  return (select jsonb_build_object('total',count(*)::bigint,
    'home',count(*) filter(where lower(coalesce(predicted_outcome,''))='home')::bigint,
    'draw',count(*) filter(where lower(coalesce(predicted_outcome,''))='draw')::bigint,
    'away',count(*) filter(where lower(coalesce(predicted_outcome,''))='away')::bigint)
    from public.fan_predictions where match_id=p_match_id);
end; $$;

revoke all on function public.get_public_fan_prediction_count() from public;
revoke all on function public.get_public_match_prediction_sentiment(text) from public;
grant execute on function public.get_public_fan_prediction_count() to anon,authenticated,service_role;
grant execute on function public.get_public_match_prediction_sentiment(text) to anon,authenticated,service_role;

drop policy if exists fan_predictions_public_read on public.fan_predictions;
revoke select on public.fan_predictions from anon;
drop policy if exists fan_predictions_authorized_read on public.fan_predictions;
create policy fan_predictions_authorized_read on public.fan_predictions for select to authenticated using (
  user_id=(select auth.uid())::text
  or exists(select 1 from public.matches m where m.id=fan_predictions.match_id and
    (m.created_by=(select auth.uid()) or (m.tournament_id is not null and private.can_manage_tournament(m.tournament_id))))
  or (select private.current_user_is_admin())
);

commit;
