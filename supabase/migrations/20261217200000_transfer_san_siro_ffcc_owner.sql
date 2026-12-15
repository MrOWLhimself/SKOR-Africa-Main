-- Transfer San Siro (ffcc) to its organiser, damilareb423@gmail.com
-- (auth user d08c39d4-2185-4100-b409-9c572e63f2cd). After the competition was restored from
-- delete, its competition, season and tournament were recorded as created by the SKOR admin
-- account (2593fc42-5ce1-47fa-a32f-4a1b588d8f5b), so the organiser could not manage it
-- (e.g. adding Match Staff failed RLS). The directory row already names the organiser.
-- Approved by the platform owner on 2026-12-15. Only rows still owned by the admin account change.
--
-- Rollback:
--   update public.competitions set created_by = '2593fc42-5ce1-47fa-a32f-4a1b588d8f5b' where id = '3a998370-f6b5-4ff8-84de-965a55cce31b';
--   update public.seasons      set created_by = '2593fc42-5ce1-47fa-a32f-4a1b588d8f5b' where id = 'c0141e05-df39-45f1-9066-91a19f825624';
--   update public.tournaments  set created_by = '2593fc42-5ce1-47fa-a32f-4a1b588d8f5b' where id = '850b144d-3e9a-4435-abb6-fe176a1fa51c';
--   (and delete the OWNERSHIP_TRANSFERRED audit row for this competition)

do $$
declare
  v_old constant uuid := '2593fc42-5ce1-47fa-a32f-4a1b588d8f5b';
  v_new constant uuid := 'd08c39d4-2185-4100-b409-9c572e63f2cd';
  n_comp int; n_season int; n_tour int;
begin
  if not exists (select 1 from auth.users where id = v_new and lower(email) = 'damilareb423@gmail.com') then
    raise exception 'Target organiser account not found';
  end if;

  update public.competitions set created_by = v_new
   where id::text = '3a998370-f6b5-4ff8-84de-965a55cce31b' and created_by = v_old;
  get diagnostics n_comp = row_count;
  update public.seasons set created_by = v_new
   where id::text = 'c0141e05-df39-45f1-9066-91a19f825624' and created_by = v_old;
  get diagnostics n_season = row_count;
  update public.tournaments set created_by = v_new
   where id::text = '850b144d-3e9a-4435-abb6-fe176a1fa51c' and created_by = v_old;
  get diagnostics n_tour = row_count;

  if n_comp + n_season + n_tour > 0 then
    insert into public.audit_logs (action_type, entity_type, entity_id, competition_id, tournament_id,
                                   performed_by_role, old_value, new_value, summary)
    values ('OWNERSHIP_TRANSFERRED', 'competition', '3a998370-f6b5-4ff8-84de-965a55cce31b',
            '3a998370-f6b5-4ff8-84de-965a55cce31b', '850b144d-3e9a-4435-abb6-fe176a1fa51c', 'system_migration',
            jsonb_build_object('created_by', v_old),
            jsonb_build_object('created_by', v_new, 'competitions', n_comp, 'seasons', n_season, 'tournaments', n_tour),
            'Transferred San Siro (ffcc) from the SKOR admin account, which owned it after a restore, to its organiser at the owner''s request.');
  end if;
end $$;
