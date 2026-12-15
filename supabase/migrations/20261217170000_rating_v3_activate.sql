-- Activate SKOR Football Rating v3 (owner approved the before/after report on 2026-12-15)
-- and recalculate ratings for ongoing (Live) football competitions only.
-- Every recalculated rating writes a rating_calculation_audit row (phase9_calculate_one).
-- Ended competitions and published Team of the Week rounds are not touched.
-- Down: activate v1 again (126d3a17-1aa3-4d67-8abb-e23a1bce9d84) the same way and re-run the
-- recalculation loop with that configuration.
do $$
declare v3 public.rating_configurations; m record; n int := 0;
begin
  select * into v3 from public.rating_configurations
  where name = 'SKOR Football Rating v3' and status = 'DRAFT' and not active for update;
  if v3.id is null then raise exception 'v3 draft not found or already active'; end if;

  update public.rating_configurations
     set active = false, status = case when status = 'ACTIVE' then 'RETIRED' else status end, updated_at = now()
   where sport = v3.sport and active and id <> v3.id;
  update public.rating_configurations
     set active = true, status = 'ACTIVE', effective_from = coalesce(effective_from, now()), updated_at = now()
   where id = v3.id returning * into v3;
  insert into public.rating_configuration_audit (configuration_id, action, after_value)
  values (v3.id, 'ACTIVATED', to_jsonb(v3) || jsonb_build_object('reason',
    'Owner approved v3 after the before/after report (keepers/defenders 4 of 25 rounds, 16%). Recalculating Live competitions only.'));

  for m in
    select distinct mt.id
    from public.matches mt join public.tournaments t on t.id = mt.tournament_id
    where lower(coalesce(t.status, '')) = 'live' and lower(coalesce(t.sport, 'football')) = 'football'
      and exists (select 1 from public.player_match_ratings r where r.match_id = mt.id)
  loop
    perform public.recalculate_match_ratings(m.id, v3.id);
    n := n + 1;
  end loop;

  insert into public.rating_configuration_audit (configuration_id, action, after_value)
  values (v3.id, 'RECALCULATED_LIVE_COMPETITIONS', jsonb_build_object('matches', n));
end $$;
