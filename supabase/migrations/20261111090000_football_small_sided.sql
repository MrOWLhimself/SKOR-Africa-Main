-- Small-sided football competitions (e.g. Inter-hostel 7-a-side = 6 outfield + 1 keeper, and 5-a-side).
-- A tournament now says how many players are on the pitch (11 by default). Lineup validation, the kick-off
-- check and lineup submission follow it instead of assuming 11.
alter table public.tournaments add column if not exists players_on_field integer;
do $$ begin
  alter table public.tournaments add constraint tournaments_players_on_field_chk check (players_on_field is null or players_on_field between 3 and 11);
exception when duplicate_object then null; end $$;

create or replace function private.side_size_for_tournament(p_tournament text) returns int
language sql stable security definer set search_path to '' as $$
  select coalesce((select players_on_field from public.tournaments where id = p_tournament), 11)
$$;
create or replace function private.side_size_for_match(p_match text) returns int
language sql stable security definer set search_path to '' as $$
  select private.side_size_for_tournament((select tournament_id from public.matches where id = p_match))
$$;
-- Fewest players a team may start with: 11 → 7, 7 → 5, 5 → 4.
create or replace function private.side_min_players(n int) returns int language sql immutable set search_path to '' as $$
  select case when n >= 11 then 7 when n = 7 then 5 when n = 5 then 4 else greatest(3, n - 2) end
$$;
-- Biggest matchday squad: 11 → 23, 7 → 15, 5 → 12.
create or replace function private.side_max_squad(n int) returns int language sql immutable set search_path to '' as $$
  select case when n >= 11 then 23 when n = 7 then 15 when n = 5 then 12 else n * 2 + 1 end
$$;

do $$
declare d text; n int;
begin
  -- 1) Lineup validation
  d := pg_get_functiondef('private.phase3_validate_players(text,text,jsonb)'::regprocedure);
  if position('side_size_for_match' in d) = 0 then
    d := replace(d, 'declare v_errors jsonb:=''[]''::jsonb; v_total int; v_starters int; v_captains int; v_goalkeepers int;',
      'declare v_errors jsonb:=''[]''::jsonb; v_total int; v_starters int; v_captains int; v_goalkeepers int; v_side int := private.side_size_for_match(p_match_id); v_label text;');
    d := replace(d, ' if v_total<11 or v_total>23 then v_errors:=v_errors||jsonb_build_array(format(''Matchday squad requires between 11 and 23 players. You selected %s.'',v_total)); end if;',
      ' v_label := case when v_side = 11 then ''Starting XI'' else format(''Starting %s'', v_side) end;'
      || E'\n if v_total<v_side or v_total>private.side_max_squad(v_side) then v_errors:=v_errors||jsonb_build_array(format(''Matchday squad requires between %s and %s players. You selected %s.'',v_side,private.side_max_squad(v_side),v_total)); end if;');
    d := replace(d, ' if v_starters<>11 then v_errors:=v_errors||jsonb_build_array(format(''Starting XI requires 11 players. You currently have %s.'',v_starters)); end if;',
      ' if v_starters<>v_side then v_errors:=v_errors||jsonb_build_array(format(''%s requires %s players. You currently have %s.'',v_label,v_side,v_starters)); end if;');
    if position('private.side_max_squad(v_side)' in d) = 0 or position('v_starters<>v_side' in d) = 0 then raise exception 'phase3_validate_players patch did not apply'; end if;
    execute d;
  end if;

  -- 2) Kick-off check
  d := pg_get_functiondef('private.football_kickoff_rules_v161()'::regprocedure);
  if position('side_size_for_tournament' in d) = 0 then
    d := replace(d, 'if starters not between 7 and 11 then raise exception ''Each team needs 7 to 11 starters under the approved 11-a-side rules'';end if;',
      'if starters not between private.side_min_players(private.side_size_for_tournament(new.tournament_id)) and private.side_size_for_tournament(new.tournament_id) then raise exception ''Each team needs % to % starters for this competition'', private.side_min_players(private.side_size_for_tournament(new.tournament_id)), private.side_size_for_tournament(new.tournament_id);end if;');
    if position('side_size_for_tournament' in d) = 0 then raise exception 'kickoff patch did not apply'; end if;
    execute d;
  end if;

  -- 3) Lineup submission
  d := pg_get_functiondef('public.submit_match_lineup(text,text,jsonb)'::regprocedure);
  if position('side_size_for_match' in d) = 0 then
    n := (length(d) - length(replace(d, ') > 11 then raise exception ''A football lineup cannot have more than 11 starters''', ''))) / length(') > 11 then raise exception ''A football lineup cannot have more than 11 starters''');
    if n <> 1 then raise exception 'submit_match_lineup starter check found % times', n; end if;
    d := replace(d, ') > 11 then raise exception ''A football lineup cannot have more than 11 starters''',
      ') > private.side_size_for_match($1) then raise exception ''This lineup cannot have more than % starters'', private.side_size_for_match($1)');
    execute d;
  end if;
end $$;

-- Football rule profiles for 7-a-side and 5-a-side (copied from the platform default, then adjusted).
do $$
declare base public.sport_rule_profiles;
begin
  select rp.* into base from public.sport_rule_profiles rp join public.platform_sports ps on ps.id = rp.platform_sport_id
  where ps.name = 'Football' and rp.slug = 'platform-default' limit 1;
  if base.id is null then return; end if;
  insert into public.sport_rule_profiles (platform_sport_id, engine_id, slug, name, profile_type, status, competition_format, scoring_mode, best_of_default, participant_mode, rules, qualification_rule, version, revision_notes)
  select base.platform_sport_id, base.engine_id, v.slug, v.name, base.profile_type, 'active', base.competition_format, base.scoring_mode, base.best_of_default, base.participant_mode,
         base.rules || v.rules, base.qualification_rule, base.version, 'Small-sided football: ' || v.name
  from (values
    ('seven-a-side', 'Football — 7-a-side (6 + keeper)', jsonb_build_object('players', 7, 'minimum_players', 5, 'half_minutes', 20, 'halves', 2, 'rolling_substitutions', true, 'max_named_substitutes', 8)),
    ('five-a-side', 'Football — 5-a-side (4 + keeper)', jsonb_build_object('players', 5, 'minimum_players', 4, 'half_minutes', 15, 'halves', 2, 'rolling_substitutions', true, 'max_named_substitutes', 7))
  ) v(slug, name, rules)
  where not exists (select 1 from public.sport_rule_profiles x where x.platform_sport_id = base.platform_sport_id and x.slug = v.slug);
end $$;

-- Template/format rules: only change what is sent (so Tournament Settings can update one thing at a time).
create or replace function public.skor_apply_competition_template(p_tournament text, p_rules jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tournaments; applied text[] := '{}'; col text; has_row boolean;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Tournament not found'; end if;
  update public.tournaments set
    period_duration_minutes = coalesce(least(greatest((p_rules->>'half_minutes')::int, 5), 60), period_duration_minutes),
    regulation_periods = coalesce(least(greatest((p_rules->>'periods')::int, 1), 4), regulation_periods),
    players_on_field = case when p_rules ? 'players' then nullif(least(greatest((p_rules->>'players')::int, 3), 11), 11) else players_on_field end,
    victory_points = coalesce((p_rules->>'win')::int, victory_points),
    draw_points = coalesce((p_rules->>'draw')::int, draw_points),
    defeat_points = coalesce((p_rules->>'loss')::int, defeat_points),
    qualification_rules = coalesce(qualification_rules, '{}'::jsonb) || jsonb_build_object('match_rules', coalesce(qualification_rules->'match_rules', '{}'::jsonb) || p_rules)
  where id = p_tournament;
  applied := applied || 'match_rules';
  if t.season_id is not null and to_regclass('public.season_discipline_rules') is not null and (p_rules ? 'reset_yellows_before_ko' or p_rules ? 'yellow_ban_after') then
    select exists (select 1 from public.season_discipline_rules where season_id = t.season_id) into has_row;
    if not has_row then begin insert into public.season_discipline_rules (season_id) values (t.season_id); has_row := true; exception when others then has_row := false; end; end if;
    if has_row then
      if p_rules ? 'reset_yellows_before_ko' then
        update public.season_discipline_rules set reset_yellows_after_stage = coalesce((p_rules->>'reset_yellows_before_ko')::boolean, false) where season_id = t.season_id;
        applied := applied || 'reset_yellows';
      end if;
      select column_name into col from information_schema.columns where table_schema = 'public' and table_name = 'season_discipline_rules'
        and column_name in ('yellow_card_threshold', 'yellow_threshold', 'yellows_for_suspension', 'yellow_accumulation_threshold', 'yellow_cards_for_ban') limit 1;
      if col is not null and p_rules ? 'yellow_ban_after' then
        execute format('update public.season_discipline_rules set %I = $1 where season_id = $2', col) using least(greatest((p_rules->>'yellow_ban_after')::int, 1), 10), t.season_id;
        applied := applied || 'yellow_threshold';
      end if;
    end if;
  end if;
  return jsonb_build_object('applied', applied, 'players_on_field', coalesce((select players_on_field from public.tournaments where id = p_tournament), 11));
end $$;
revoke all on function public.skor_apply_competition_template(text, jsonb) from public, anon;
grant execute on function public.skor_apply_competition_template(text, jsonb) to authenticated;
grant execute on function private.side_size_for_tournament(text), private.side_size_for_match(text) to authenticated, anon;
