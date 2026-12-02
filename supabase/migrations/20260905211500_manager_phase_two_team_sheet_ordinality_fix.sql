-- Cast JSON ordinality to the integer index expected by the jsonb operator.
do $fix_team_sheet_ordinality$
declare
  v_definition text;
  v_repaired text;
begin
  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'save_manager_team_internal';

  v_repaired := replace(
    v_definition,
    'v_positions ->> (ordinality - 1)',
    'v_positions ->> ((ordinality - 1)::integer)'
  );

  if v_definition is null or v_repaired = v_definition then
    raise exception 'The Phase Two team-sheet function could not be repaired';
  end if;
  execute v_repaired;
end
$fix_team_sheet_ordinality$;
