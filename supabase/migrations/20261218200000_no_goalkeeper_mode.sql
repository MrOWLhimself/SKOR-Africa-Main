-- Phase 6: optional "no goalkeeper" setting (football_formats.goalkeeper_mode = 'none', or a competition
-- override). 3-a-side defaults to none; organisers of other small-sided games can choose it.
--
-- In a non-legacy competition with no goalkeeper:
-- * Lineups: marking a goalkeeper is refused (the builder already hides the goalkeeper slot).
-- * Clean sheets: no player is credited (standard and rolling-sub games); the team keeps its 0 against.
-- * Ratings: goalkeeper rules are off; a player registered as a goalkeeper is rated as a defender, and
--   no player gets the clean-sheet bonus or the goals-conceded penalty.
-- * Team of the Week: shapes are written with a leading 0 ("0-1-1-1" = no goalkeeper, 1-1-1 outfield);
--   private.totw_slots returns GK 0, and candidates registered as goalkeepers fill defender places.
--
-- Nothing changes for any existing competition: none uses goalkeeper_mode 'none' when this is applied, and
-- private.tournament_keeper_mode returns 'required' for every legacy competition.
--
-- Rollback: execute the old definitions stored in audit_logs (NO_GOALKEEPER_MODE_INSTALLED, old_value),
--   then drop function private.tournament_keeper_mode(text).

create or replace function private.tournament_keeper_mode(p_tournament text)
returns text language sql stable security definer set search_path to '' as $$
  select case when r is null or coalesce((r->>'legacy')::boolean, false) then 'required'
              else coalesce(r->>'goalkeeper_mode', 'required') end
  from (select private.format_rules_for_tournament(p_tournament) r) x
$$;
revoke all on function private.tournament_keeper_mode(text) from public, anon, authenticated;

do $$
declare d text; n text; old jsonb := '{}'::jsonb; fn text;
begin
  foreach fn in array array[
    'private.phase3_validate_players(text,text,jsonb)',
    'private.apply_clean_sheets(text)',
    'private.apply_stint_stats(text)',
    'private.phase9_compute(public.player_match_records,public.rating_configurations)',
    'private.totw_slots(text)',
    'private.totw_default_formation(text)',
    'private.totw_candidates(text,integer)'] loop
    old := old || jsonb_build_object(fn, pg_get_functiondef(fn::regprocedure));
  end loop;
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('NO_GOALKEEPER_MODE_INSTALLED', 'system', 'football_formats.goalkeeper_mode',
    'No-goalkeeper competitions: lineups, clean sheets, ratings and Team of the Week', old, '{}'::jsonb);

  -- Lineups: refuse a goalkeeper where the competition plays without one.
  d := pg_get_functiondef('private.phase3_validate_players(text,text,jsonb)'::regprocedure);
  n := replace(d, 'v_errors := v_errors || jsonb_build_array(''Only one starter can be the goalkeeper.''); end if;',
    'v_errors := v_errors || jsonb_build_array(''Only one starter can be the goalkeeper.''); end if;
  if v_football and not coalesce((r ->> ''legacy'')::boolean, false) and r ->> ''goalkeeper_mode'' = ''none'' and v_goalkeepers > 0 then
    v_errors := v_errors || jsonb_build_array(''This competition plays without goalkeepers. Unmark the goalkeeper.''); end if;');
  if n = d then raise exception 'phase3_validate_players did not match the expected text'; end if;
  execute n;

  -- Clean sheets (standard games): no player is credited.
  d := pg_get_functiondef('private.apply_clean_sheets(text)'::regprocedure);
  n := replace(d, 'declare m public.matches; side record; keeper text; n int := 0; k int;',
                  'declare m public.matches; side record; keeper text; n int := 0; k int; no_keeper boolean;');
  n := replace(n, '  if m.id is null then return 0; end if;',
                  '  if m.id is null then return 0; end if;
  no_keeper := private.tournament_keeper_mode(m.tournament_id::text) = ''none'';');
  n := replace(n, '    update public.player_match_records r
      set clean_sheet = (keeper is not null',
                  '    if no_keeper then keeper := null; end if;
    update public.player_match_records r
      set clean_sheet = (keeper is not null');
  if position('no_keeper boolean' in n) = 0 or position('no_keeper := private' in n) = 0 or position('if no_keeper then keeper := null' in n) = 0 then
    raise exception 'apply_clean_sheets did not match the expected text'; end if;
  execute n;

  -- Clean sheets (rolling subs): no goalkeeper time counts.
  d := pg_get_functiondef('private.apply_stint_stats(text)'::regprocedure);
  n := replace(d, 'select a.*, coalesce(c.n, 0)::int conceded_n from agg a left join conceded c using (player_id)',
    'select a.player_id, a.secs, a.n, case when nk.v then 0 else a.gk_secs end gk_secs, a.first_on, a.to_end, a.last_off,
           coalesce(c.n, 0)::int conceded_n
    from agg a left join conceded c using (player_id)
    cross join (select private.tournament_keeper_mode(m.tournament_id::text) = ''none'' v) nk');
  if n = d then raise exception 'apply_stint_stats did not match the expected text'; end if;
  execute n;

  -- Ratings: goalkeeper rules off; clean sheets belong to the team.
  d := pg_get_functiondef('private.phase9_compute(public.player_match_records,public.rating_configurations)'::regprocedure);
  n := replace(d, 'known_pos text; min_mins numeric; played numeric; match_len numeric;',
                  'known_pos text; min_mins numeric; played numeric; match_len numeric; nokeeper boolean;');
  n := replace(n, '  pos := private.phase9_position_group(known_pos);',
                  '  pos := private.phase9_position_group(known_pos);
  nokeeper := private.tournament_keeper_mode(s.tournament_id::text) = ''none'';
  if nokeeper and pos = ''GOALKEEPER'' then pos := ''DEFENDER''; end if;');
  n := replace(n, '    if pos <> ''GOALKEEPER'' and (', '    if pos <> ''GOALKEEPER'' and not nokeeper and (');
  n := replace(n, '''clean_sheet_basic'', case when full_match and conceded = 0 then 1 else 0 end,',
                  '''clean_sheet_basic'', case when full_match and conceded = 0 and not nokeeper then 1 else 0 end,');
  n := replace(n, '''goals_conceded_after_first'', case when full_match and conceded > 1 then conceded - 1 else 0 end,',
                  '''goals_conceded_after_first'', case when full_match and conceded > 1 and not nokeeper then conceded - 1 else 0 end,');
  if position('nokeeper boolean' in n) = 0 or position('then pos := ''DEFENDER''' in n) = 0 or position('and not nokeeper and (' in n) = 0
     or position('conceded = 0 and not nokeeper' in n) = 0 or position('conceded > 1 and not nokeeper' in n) = 0 then
    raise exception 'phase9_compute did not match the expected text'; end if;
  execute n;

  -- TOTW candidates: goalkeepers fill defender places when there is no goalkeeper.
  d := pg_get_functiondef('private.totw_candidates(text,integer)'::regprocedure);
  n := replace(d, '      case when exists (select 1 from public.match_player_participation pp where pp.match_id = m.id and pp.tournament_player_id = tp.id and pp.is_goalkeeper) then ''GK''',
    '      case when private.tournament_keeper_mode(p_tournament_id) = ''none'' then
             case when coalesce(nullif(trim(tp.position), ''''), nullif(trim(r.position_played), '''')) is null then null
                  when private.fantasy_slot(coalesce(nullif(trim(tp.position), ''''), r.position_played)) = ''GK'' then ''DEF''
                  else private.fantasy_slot(coalesce(nullif(trim(tp.position), ''''), r.position_played)) end
           when exists (select 1 from public.match_player_participation pp where pp.match_id = m.id and pp.tournament_player_id = tp.id and pp.is_goalkeeper) then ''GK''');
  if n = d then raise exception 'totw_candidates did not match the expected text'; end if;
  execute n;
end $$;

-- TOTW shapes: a leading "0-" means no goalkeeper ("0-1-1-1").
create or replace function private.totw_slots(p_formation text)
returns jsonb language plpgsql immutable set search_path to '' as $$
declare parts int[]; gk int := 1; f text := p_formation;
begin
  if f ~ '^0-' then gk := 0; f := substr(f, 3); end if;
  if f !~ '^[1-6](-[1-6]){1,3}$' then return null; end if;
  parts := string_to_array(f, '-')::int[];
  if (select sum(x) from unnest(parts) x) not between 3 and 10 then return null; end if;
  return jsonb_build_object('GK', gk, 'DEF', parts[1], 'FWD', parts[array_length(parts, 1)],
    'MID', coalesce((select sum(parts[i]) from generate_subscripts(parts, 1) i where i > 1 and i < array_length(parts, 1)), 0));
end $$;

create or replace function private.totw_default_formation(p_tournament text)
returns text language sql stable security definer set search_path to '' as $$
  with side as (select private.side_size_for_tournament(p_tournament) n,
                       private.tournament_keeper_mode(p_tournament) = 'none' nk),
  fits as (
    select case when side.nk then '0-' || f else f end f
    from side, jsonb_array_elements_text(coalesce(private.format_rules_for_tournament(p_tournament) -> 'formations', '[]'::jsonb)) with ordinality x(f, i)
    where private.totw_slots(case when side.nk then '0-' || f else f end) is not null
      and (select sum(v::int) from jsonb_each_text(private.totw_slots(case when side.nk then '0-' || f else f end)) y(k, v)) = side.n
    order by i limit 1)
  select coalesce(
    (select t.totw_formation from public.tournaments t, side
      where t.id = p_tournament and t.totw_formation is not null and private.totw_slots(t.totw_formation) is not null
        and ((private.totw_slots(t.totw_formation)->>'GK')::int = 0) = side.nk
        and (select sum(v::int) from jsonb_each_text(private.totw_slots(t.totw_formation)) x(k, v)) = side.n),
    (select f from fits),
    case when (select nk from side) then
      '0-' || case (select n from side) when 3 then '1-1-1' when 4 then '2-1-1' when 5 then '2-2-1' when 6 then '2-3-1'
                when 7 then '3-3-1' when 8 then '3-3-2' when 9 then '3-4-2' else '4-3-3' end
    else case (select n from side) when 4 then '2-1' when 5 then '2-1-1' when 6 then '2-2-1' when 7 then '2-3-1'
      when 8 then '3-3-1' when 9 then '3-3-2' when 10 then '3-4-2' else '4-3-3' end end)
$$;
