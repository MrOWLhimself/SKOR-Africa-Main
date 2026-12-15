-- Restore San Siro (ffcc) to its organiser, damilareb423@gmail.com (d08c39d4-2185-4100-b409-9c572e63f2cd),
-- and stop ordinary edits from changing who owns a competition.
--
-- The approved transfer (20261217200000, audit OWNERSHIP_TRANSFERRED) was undone at 2026-12-15 14:47
-- when the SKOR admin account edited the competition: the web client's update() filled a missing
-- created_by with the editor's id. The client is fixed in v370; this guard protects until then and after.
-- Re-applied with the platform owner's approval on 2026-12-15. Applied after a rolled-back test (admin edit kept the owner; service-role assign still worked).
--
-- Guard: on tournaments, competitions and seasons, an update made by a signed-in user cannot set
-- created_by to that same user (the "editor becomes owner" bug). Service-role tools (admin assign
-- organiser) and migrations are unaffected.
--
-- Rollback:
--   drop trigger if exists trg_keep_owner on public.tournaments;
--   drop trigger if exists trg_keep_owner on public.competitions;
--   drop trigger if exists trg_keep_owner on public.seasons;
--   drop function if exists private.keep_owner_on_edit();
--   update public.competitions set created_by = '2593fc42-5ce1-47fa-a32f-4a1b588d8f5b' where id = '3a998370-f6b5-4ff8-84de-965a55cce31b';
--   update public.tournaments  set created_by = '2593fc42-5ce1-47fa-a32f-4a1b588d8f5b' where id = '850b144d-3e9a-4435-abb6-fe176a1fa51c';
--   (and delete the OWNERSHIP_RESTORED audit row)

create or replace function private.keep_owner_on_edit()
returns trigger language plpgsql set search_path to '' as $$
begin
  if auth.uid() is not null and old.created_by is not null
     and new.created_by is distinct from old.created_by and new.created_by = auth.uid() then
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

drop trigger if exists trg_keep_owner on public.tournaments;
create trigger trg_keep_owner before update of created_by on public.tournaments
  for each row execute function private.keep_owner_on_edit();
drop trigger if exists trg_keep_owner on public.competitions;
create trigger trg_keep_owner before update of created_by on public.competitions
  for each row execute function private.keep_owner_on_edit();
drop trigger if exists trg_keep_owner on public.seasons;
create trigger trg_keep_owner before update of created_by on public.seasons
  for each row execute function private.keep_owner_on_edit();

do $$
declare
  v_old constant uuid := '2593fc42-5ce1-47fa-a32f-4a1b588d8f5b';
  v_new constant uuid := 'd08c39d4-2185-4100-b409-9c572e63f2cd';
  n_comp int; n_season int; n_tour int;
begin
  if not exists (select 1 from auth.users where id = v_new and lower(email) = 'damilareb423@gmail.com') then
    raise exception 'Target organiser account not found';
  end if;
  update public.competitions set created_by = v_new where id::text = '3a998370-f6b5-4ff8-84de-965a55cce31b' and created_by = v_old;
  get diagnostics n_comp = row_count;
  update public.seasons set created_by = v_new where id::text = 'c0141e05-df39-45f1-9066-91a19f825624' and created_by = v_old;
  get diagnostics n_season = row_count;
  update public.tournaments set created_by = v_new where id::text = '850b144d-3e9a-4435-abb6-fe176a1fa51c' and created_by = v_old;
  get diagnostics n_tour = row_count;
  if n_comp + n_season + n_tour > 0 then
    insert into public.audit_logs (action_type, entity_type, entity_id, competition_id, tournament_id,
                                   performed_by_role, old_value, new_value, summary)
    values ('OWNERSHIP_RESTORED', 'competition', '3a998370-f6b5-4ff8-84de-965a55cce31b',
            '3a998370-f6b5-4ff8-84de-965a55cce31b', '850b144d-3e9a-4435-abb6-fe176a1fa51c', 'system_migration',
            jsonb_build_object('created_by', v_old),
            jsonb_build_object('created_by', v_new, 'competitions', n_comp, 'seasons', n_season, 'tournaments', n_tour),
            'Restored the approved San Siro (ffcc) transfer, undone when an admin edit set the editor as owner (client bug, fixed in v370).');
  end if;
end $$;
