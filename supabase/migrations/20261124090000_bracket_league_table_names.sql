-- v324: league-to-playoff-to-knockout progression could not find the league table.
-- A bracket made from a league stores its places as "League position N" with no table name, but the league table
-- itself is called "League" (IHFL Season 6), so the places would never fill when the league ended. Group names are now
-- matched loosely: "League", "Overall", "Table" and blank are the same league table, and "Group A", "group a", "Pool A"
-- and "A" are the same group. Safe to re-run.

create or replace function private.bracket_norm_group(p text) returns text language sql immutable set search_path to '' as $$
  select case when g in ('', 'league', 'overall', 'table', 'league table', 'league stage', 'main', 'standings') then '' else g end
  from (select regexp_replace(regexp_replace(lower(trim(coalesce(p, ''))), '^(group|grp|pool)\s*', ''), '\s+', ' ', 'g') as g) x;
$$;

do $$
declare v text; n text;
begin
  v := pg_get_functiondef('private.bracket_rank_v188(text,text,integer)'::regprocedure);
  if position('bracket_norm_group' in v) = 0 then
    n := replace(v, $a$lower(trim(coalesce(s.group_name,'')))=lower(trim(coalesce(p_group,'')))$a$,
      $b$private.bracket_norm_group(s.group_name)=private.bracket_norm_group(p_group)$b$);
    if n = v then raise exception 'bracket_rank_v188: group match not found; not patched'; end if;
    execute n;
  end if;

  v := pg_get_functiondef('private.bracket_group_complete_v190(text,text)'::regprocedure);
  if position('bracket_norm_group' in v) = 0 then
    n := replace(v, $a$(coalesce(trim(p_group),'')='' or lower(trim(coalesce(m.group_name,'')))=lower(trim(p_group)))$a$,
      $b$(private.bracket_norm_group(p_group)='' or private.bracket_norm_group(m.group_name)=private.bracket_norm_group(p_group))$b$);
    if n = v then raise exception 'bracket_group_complete_v190: group match not found; not patched'; end if;
    execute n;
  end if;
end $$;

-- Check: both use the loose match, and the IHFL league table is found (position 1 today).
select position('bracket_norm_group' in pg_get_functiondef('private.bracket_rank_v188(text,text,integer)'::regprocedure)) > 0 as rank_lookup,
  position('bracket_norm_group' in pg_get_functiondef('private.bracket_group_complete_v190(text,text)'::regprocedure)) > 0 as group_complete,
  private.bracket_rank_v188('f83b5470-8da8-4192-a4e1-da641a5fcd87', '', 1) ->> 'name' as ihfl_league_leader_now;
