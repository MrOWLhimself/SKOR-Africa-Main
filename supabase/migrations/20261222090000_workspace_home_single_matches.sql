-- v377: /dashboard now routes people to their workspace. Someone who only runs single matches
-- (no competition) was not counted as an organiser, so they had no organiser workspace to open.
-- get_my_workspace_home now also counts single matches they organise. Read-only function change.
-- Reverse: restore from the audit_logs row WORKSPACE_HOME_FIX (old_value.definition).
do $mig$
declare
  v_old text := pg_get_functiondef('public.get_my_workspace_home()'::regprocedure);
  v_new text;
  a text := '''organizer'', exists (select 1 from public.competitions c where c.created_by = auth.uid())';
  b text := '''organizer'', exists (select 1 from public.single_match_events sm where sm.created_by = auth.uid() or sm.organizer_id = auth.uid()::text)
              or exists (select 1 from public.competitions c where c.created_by = auth.uid())';
begin
  if strpos(v_old, a) = 0 then raise exception 'get_my_workspace_home: organizer text not found'; end if;
  v_new := replace(v_old, a, b);
  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('WORKSPACE_HOME_FIX', 'function', 'public.get_my_workspace_home',
          'Count single-match organisers as organisers so /dashboard can open their workspace',
          jsonb_build_object('definition', v_old), jsonb_build_object('definition', v_new));
  execute v_new;
end
$mig$;
