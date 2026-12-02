-- Match Centre for non-football sports, simple mode: the organiser enters the score per quarter / set / game.
-- Rules are checked here (the app mirrors them for instant feedback). Units are stored in matches.games_score_units
-- (same format as WAUG/Games: unit_type, unit_number, home_score, away_score, status) and the match result is set:
--   set sports: sets won (volleyball 25/15, table tennis 11, badminton 21 cap 30, squash 11, tennis 6/7-5/7-6)
--   basketball: points (4 quarters + overtime).
-- WAUG/Games fixtures are excluded (they are run through Games operations).

create or replace function private.sport_rules(p_sport text) returns jsonb language sql immutable set search_path to '' as $$
  select case lower(trim(coalesce(p_sport, '')))
    when 'basketball' then '{"kind":"points","unit":"quarter","regulation":4}'::jsonb
    when 'volleyball' then '{"kind":"sets","unit":"set","target":25,"deciding":15,"best_of":5}'::jsonb
    when 'beach volleyball' then '{"kind":"sets","unit":"set","target":21,"deciding":15,"best_of":3}'::jsonb
    when 'table tennis' then '{"kind":"sets","unit":"game","target":11,"deciding":11,"best_of":5}'::jsonb
    when 'badminton' then '{"kind":"sets","unit":"game","target":21,"deciding":21,"best_of":3,"cap":30}'::jsonb
    when 'squash' then '{"kind":"sets","unit":"game","target":11,"deciding":11,"best_of":5}'::jsonb
    when 'tennis' then '{"kind":"tennis","unit":"set","best_of":3}'::jsonb
    else null end
$$;

-- Checks one set/game; returns an error message or null.
create or replace function private.sport_unit_error(r jsonb, n int, deciding boolean, h int, a int, p_match_tiebreak boolean) returns text
language plpgsql immutable set search_path to '' as $$
declare w int := greatest(h, a); l int := least(h, a); t int; cap int := nullif(r ->> 'cap', '')::int;
begin
  if h < 0 or a < 0 then return format('%s %s: scores cannot be negative', initcap(r ->> 'unit'), n); end if;
  if h = a then return format('%s %s cannot end level (%s-%s)', initcap(r ->> 'unit'), n, h, a); end if;
  if r ->> 'kind' = 'tennis' then
    if deciding and p_match_tiebreak then
      if w < 10 or w - l < 2 or (w > 10 and w - l <> 2) then return format('Match tiebreak (set %s) must be won 10+ by 2, got %s-%s', n, h, a); end if;
      return null;
    end if;
    if (w = 6 and l <= 4) or (w = 7 and l in (5, 6)) then return null; end if;
    return format('Set %s: %s-%s is not a valid tennis set (6-0 to 6-4, 7-5 or 7-6)', n, h, a);
  end if;
  t := case when deciding then (r ->> 'deciding')::int else (r ->> 'target')::int end;
  if w < t then return format('%s %s: the winner needs at least %s points (%s-%s)', initcap(r ->> 'unit'), n, t, h, a); end if;
  if cap is not null and w = cap then return null; end if;
  if cap is not null and w > cap then return format('%s %s: scores stop at %s', initcap(r ->> 'unit'), n, cap); end if;
  if w - l < 2 then return format('%s %s: must be won by 2 points (%s-%s)', initcap(r ->> 'unit'), n, h, a); end if;
  if w > t and w - l <> 2 then return format('%s %s: past %s the set ends at a 2-point lead (%s-%s)', initcap(r ->> 'unit'), n, t, h, a); end if;
  return null;
end $$;

-- p_units: [{home, away}] in order (basketball: Q1..Q4 then overtimes). p_best_of overrides the sport default.
-- p_final: true = full time (result counts, match Completed); false = save progress (match Live).
create or replace function public.skor_record_sport_score(p_match_id text, p_units jsonb, p_best_of int default null, p_final boolean default true, p_match_tiebreak boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.matches; sport text; r jsonb; u jsonb; i int := 0; h int; a int; err text;
  best int; need int; hs int := 0; as_ int := 0; ht int := 0; at int := 0; units jsonb := '[]'::jsonb; decided boolean := false; n int;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not (coalesce(public.is_admin(), false) or private.can_manage_tournament(m.tournament_id)) then raise exception 'Only the organiser can record this match' using errcode = '42501'; end if;
  if m.waug_event_id is not null then raise exception 'This is a Games fixture: record it through Games operations'; end if;
  sport := coalesce(nullif(m.sport, ''), (select t.sport from public.tournaments t where t.id = m.tournament_id));
  r := private.sport_rules(sport);
  if r is null then raise exception 'Score entry by set or quarter is not available for %', coalesce(sport, 'this sport'); end if;
  if jsonb_typeof(p_units) <> 'array' or jsonb_array_length(p_units) = 0 then raise exception 'Enter at least one %', r ->> 'unit'; end if;
  n := jsonb_array_length(p_units);

  if r ->> 'kind' = 'points' then
    if n > 10 then raise exception 'Too many periods'; end if;
    for u in select value from jsonb_array_elements(p_units) loop
      i := i + 1; h := nullif(u ->> 'home', '')::int; a := nullif(u ->> 'away', '')::int;
      if h is null or a is null then raise exception 'Quarter %: enter both scores', i; end if;
      if h < 0 or a < 0 or h > 200 or a > 200 then raise exception 'Quarter %: scores must be between 0 and 200', i; end if;
      ht := ht + h; at := at + a;
      units := units || jsonb_build_object('unit_type', case when i <= 4 then 'quarter' else 'overtime' end, 'unit_number', i, 'home_score', h, 'away_score', a, 'status', 'completed');
    end loop;
    if p_final then
      if n < 4 then raise exception 'Enter all 4 quarters before full time'; end if;
      if ht = at then raise exception 'Scores are level (%-%): add an overtime period', ht, at; end if;
    end if;
    hs := ht; as_ := at;
  else
    best := coalesce(p_best_of, (r ->> 'best_of')::int);
    if best not in (1, 3, 5, 7) then raise exception 'Best of must be 1, 3, 5 or 7'; end if;
    need := best / 2 + 1;
    for u in select value from jsonb_array_elements(p_units) loop
      i := i + 1; h := nullif(u ->> 'home', '')::int; a := nullif(u ->> 'away', '')::int;
      if decided then raise exception 'The match was already won after % %s; remove the extra %', i - 1, r ->> 'unit', r ->> 'unit'; end if;
      if h is null or a is null then raise exception '% %: enter both scores', initcap(r ->> 'unit'), i; end if;
      err := private.sport_unit_error(r, i, i = best, h, a, coalesce(p_match_tiebreak, false));
      if err is not null then raise exception '%', err; end if;
      if h > a then hs := hs + 1; else as_ := as_ + 1; end if;
      decided := hs = need or as_ = need;
      units := units || jsonb_build_object('unit_type', r ->> 'unit', 'unit_number', i, 'home_score', h, 'away_score', a, 'status', 'completed');
    end loop;
    if p_final and not decided then raise exception 'Not finished: someone must win % of % %s', need, best, r ->> 'unit'; end if;
  end if;

  update public.matches set games_score_units = units, home_score = hs, away_score = as_,
    status = case when p_final then 'Completed' else 'Live' end,
    match_period = case when p_final then 'FULL_TIME' else coalesce(nullif(match_period, 'PRE_MATCH'), 'IN_PLAY') end,
    actual_kickoff_at = coalesce(actual_kickoff_at, now()),
    actual_full_time_at = case when p_final then coalesce(actual_full_time_at, now()) else actual_full_time_at end,
    updated_at = now()
  where id = m.id;
  return jsonb_build_object('ok', true, 'home', hs, 'away', as_, 'final', p_final, 'units', units,
    'summary', case when r ->> 'kind' = 'points' then format('%s-%s', hs, as_) else format('%s-%s in %s', hs, as_, r ->> 'unit' || 's') end);
end $$;
revoke all on function public.skor_record_sport_score(text, jsonb, int, boolean, boolean) from public, anon;
grant execute on function public.skor_record_sport_score(text, jsonb, int, boolean, boolean) to authenticated;

-- Score-by-period for the match page also reads what was entered here.
do $d$ declare def text; begin
  def := pg_get_functiondef('public.skor_match_period_scores(text)'::regprocedure);
  if position('games_score_units' in def) > 0 then return; end if;
  def := replace(def, '  if m.waug_event_id is not null then', '  if jsonb_typeof(m.games_score_units) = ''array'' and jsonb_array_length(m.games_score_units) > 0 then
    select jsonb_agg(jsonb_build_object(''n'', coalesce((u ->> ''unit_number'')::int, o::int), ''type'', coalesce(u ->> ''unit_type'', ''period''),
             ''home'', (u ->> ''home_score'')::numeric, ''away'', (u ->> ''away_score'')::numeric) order by coalesce((u ->> ''unit_number'')::int, o::int))
      into units from jsonb_array_elements(m.games_score_units) with ordinality as x(u, o);
    src := ''match'';
  end if;
  if coalesce(jsonb_array_length(units), 0) = 0 and m.waug_event_id is not null then');
  execute def;
end $d$;
