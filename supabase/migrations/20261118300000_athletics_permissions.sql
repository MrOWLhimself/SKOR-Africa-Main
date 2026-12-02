-- Athletics: competition managers and moderators can run the meet (events, rounds, entries, attempts, relays,
-- records, points, personal bests, registrations). Before, only the tournament creator or an admin could write.

do $$
declare t text; col text; pol record;
begin
  foreach t in array array['athletics_events', 'athletics_rounds', 'athletics_entrys', 'athletics_attempts', 'athletics_relay_members',
                           'athletics_records', 'championship_points_logs', 'athlete_personal_bests', 'athletics_registrations'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    col := case when t = 'athlete_personal_bests' then 'set_at_tournament_id' else 'tournament_id' end;
    -- Remove the creator-only write policies (public read and the public registration insert stay).
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t
               and policyname not like '%public_read%' and policyname not like '%public_insert%' loop
      execute format('drop policy if exists %I on public.%I', pol.policyname, t);
    end loop;
    execute format('drop policy if exists %I on public.%I', t || '_staff_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (coalesce(public.is_admin(), false) or private.can_manage_tournament(%I)) with check (coalesce(public.is_admin(), false) or private.can_manage_tournament(%I))',
      t || '_staff_write', t, col, col);
  end loop;
end $$;
