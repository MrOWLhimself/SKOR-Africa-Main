-- v293: small-sided football everywhere. Fantasy, Team of the Week and the TOTW share card follow the competition's
-- players on the field (7-a-side = 7) instead of a fixed 11. IHFL Season 6 is set to 7-a-side.

-- 1. IHFL Season 6 is a 7-a-side competition (7 starters incl. keeper, matchday squad up to 15), 2 x 25-minute halves,
--    no extra time: level knockout games go straight to penalties.
update public.tournaments set players_on_field = 7, period_duration_minutes = 25, regulation_periods = 2, extra_time_enabled = false,
  matchday_lineup_rules = coalesce(matchday_lineup_rules, '{}'::jsonb) || jsonb_build_object('starting_players_required', 7, 'minimum_matchday_squad_size', 7,
    'maximum_matchday_squad_size', 15, 'maximum_substitutes', 8, 'goalkeeper_required', true),
  updated_at = now()
where id = 'f83b5470-8da8-4192-a4e1-da641a5fcd87';
-- Its fixtures follow the competition length (only those not individually set and not started yet).
update public.matches set period_duration_minutes = 25
where tournament_id = 'f83b5470-8da8-4192-a4e1-da641a5fcd87' and (period_duration_minutes is null or period_duration_minutes = 45)
  and lower(coalesce(status, 'scheduled')) in ('scheduled', 'upcoming', 'not started', 'not_started');

-- 2. Fantasy rules by team size.
create or replace function private.fantasy_rules(p_tournament text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case
    when n >= 11 then jsonb_build_object('squad', 11, 'GK', jsonb_build_array(1, 1), 'DEF', jsonb_build_array(3, 5), 'MID', jsonb_build_array(2, 5), 'FWD', jsonb_build_array(1, 3), 'per_team', 3)
    when n >= 8 then jsonb_build_object('squad', n, 'GK', jsonb_build_array(1, 1), 'DEF', jsonb_build_array(2, n - 4), 'MID', jsonb_build_array(1, n - 4), 'FWD', jsonb_build_array(1, 3), 'per_team', 3)
    when n >= 6 then jsonb_build_object('squad', n, 'GK', jsonb_build_array(1, 1), 'DEF', jsonb_build_array(1, 3), 'MID', jsonb_build_array(1, 3), 'FWD', jsonb_build_array(1, 2), 'per_team', 2)
    else jsonb_build_object('squad', n, 'GK', jsonb_build_array(1, 1), 'DEF', jsonb_build_array(1, 2), 'MID', jsonb_build_array(0, 2), 'FWD', jsonb_build_array(1, 2), 'per_team', 2) end
  from (select greatest(4, least(11, private.side_size_for_tournament(p_tournament))) n) z;
$$;

create or replace function public.skor_fantasy_save_team(p_tournament_id text, p_name text, p_players jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.tournaments; team public.fantasy_teams; r jsonb; rn int; ids text[]; cap text; vice text; c record; ru jsonb; sq int;
begin
  if auth.uid() is null then raise exception 'Sign in to play fantasy' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  if not t.fantasy_enabled then raise exception 'The organiser has turned fantasy off'; end if;
  r := private.fantasy_open_round(t.id);
  if r is null then raise exception 'No upcoming round is open for changes'; end if;
  rn := (r->>'round_no')::int;
  ru := private.fantasy_rules(t.id); sq := (ru->>'squad')::int;
  if jsonb_typeof(p_players) <> 'array' then raise exception 'Choose your players'; end if;
  select array_agg(distinct x->>'id'), max(x->>'id') filter (where (x->>'captain')::boolean), max(x->>'id') filter (where (x->>'vice')::boolean)
    into ids, cap, vice from jsonb_array_elements(p_players) x;
  if coalesce(array_length(ids, 1), 0) <> sq then raise exception 'Pick exactly % different players', sq; end if;
  if (select count(*) from private.fantasy_pool(t.id) p where p.id = any(ids)) <> sq then raise exception 'Some players are not approved in this competition'; end if;
  select count(*) filter (where slot = 'GK') gk, count(*) filter (where slot = 'DEF') def, count(*) filter (where slot = 'MID') mid, count(*) filter (where slot = 'FWD') fwd
    into c from private.fantasy_pool(t.id) p where p.id = any(ids);
  if c.gk not between (ru->'GK'->>0)::int and (ru->'GK'->>1)::int then raise exception 'Pick exactly 1 goalkeeper'; end if;
  if c.def not between (ru->'DEF'->>0)::int and (ru->'DEF'->>1)::int then raise exception 'Pick % to % defenders', ru->'DEF'->>0, ru->'DEF'->>1; end if;
  if c.mid not between (ru->'MID'->>0)::int and (ru->'MID'->>1)::int then raise exception 'Pick % to % midfielders', ru->'MID'->>0, ru->'MID'->>1; end if;
  if c.fwd not between (ru->'FWD'->>0)::int and (ru->'FWD'->>1)::int then raise exception 'Pick % to % forwards', ru->'FWD'->>0, ru->'FWD'->>1; end if;
  if exists (select 1 from private.fantasy_pool(t.id) p where p.id = any(ids) group by p.team_id having count(*) > (ru->>'per_team')::int) then raise exception 'No more than % players from one team', ru->>'per_team'; end if;
  if cap is null or not cap = any(ids) then raise exception 'Choose a captain'; end if;
  if vice is null or not vice = any(ids) or vice = cap then raise exception 'Choose a different vice-captain'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Name your team'; end if;
  insert into public.fantasy_teams (tournament_id, user_id, name) values (t.id, auth.uid(), left(trim(p_name), 40))
  on conflict (tournament_id, user_id) do update set name = excluded.name, updated_at = now() returning * into team;
  delete from public.fantasy_picks where team_id = team.id and round_no = rn;
  insert into public.fantasy_picks (team_id, round_no, player_id, slot, is_captain, is_vice)
  select team.id, rn, p.id, p.slot, p.id = cap, p.id = vice from private.fantasy_pool(t.id) p where p.id = any(ids);
  return jsonb_build_object('team_id', team.id, 'round', r);
end $$;

-- 3. Team of the Week formations for any team size (outfield players = team size - 1).
create or replace function private.totw_slots(p_formation text) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare parts int[];
begin
  if p_formation !~ '^[1-6](-[1-6]){1,3}$' then return null; end if;
  parts := string_to_array(p_formation, '-')::int[];
  if (select sum(x) from unnest(parts) x) not between 3 and 10 then return null; end if;
  return jsonb_build_object('GK', 1, 'DEF', parts[1], 'FWD', parts[array_length(parts, 1)],
    'MID', coalesce((select sum(parts[i]) from generate_subscripts(parts, 1) i where i > 1 and i < array_length(parts, 1)), 0));
end $$;

create or replace function private.totw_default_formation(p_tournament text) returns text
language sql stable security definer set search_path to '' as $$
  select case private.side_size_for_tournament(p_tournament) when 4 then '2-1' when 5 then '2-1-1' when 6 then '2-2-1' when 7 then '2-3-1'
    when 8 then '3-3-1' when 9 then '3-3-2' when 10 then '3-4-2' else '4-3-3' end;
$$;

do $d$ declare def text; nd text; begin
  -- Shortlist / round creation: default formation by team size, and the formation must match the team size.
  def := pg_get_functiondef('private.totw_generate(text,integer,text,text,integer,uuid)'::regprocedure);
  if position('totw_default_formation' in def) = 0 then
    nd := replace(def, 'coalesce(p_formation, r.formation, ''4-3-3'')', 'coalesce(p_formation, r.formation, private.totw_default_formation(p_tournament_id))');
    nd := replace(nd, 'coalesce(p_formation, ''4-3-3'')', 'coalesce(p_formation, private.totw_default_formation(p_tournament_id))');
    nd := replace(nd, 'if slots is null then raise exception ''Unknown formation''; end if;',
      'if slots is null then raise exception ''Unknown formation''; end if;
  if (slots->>''GK'')::int + (slots->>''DEF'')::int + (slots->>''MID'')::int + (slots->>''FWD'')::int <> private.side_size_for_tournament(p_tournament_id) then
    raise exception ''Choose a formation for % players (e.g. %)'', private.side_size_for_tournament(p_tournament_id), private.totw_default_formation(p_tournament_id); end if;');
    if nd = def then raise notice 'totw_generate: anchors not found'; else execute nd; end if;
  end if;
  def := pg_get_functiondef('private.totw_auto_tick()'::regprocedure);
  if position('side_size_for_tournament' in def) = 0 then
    nd := replace(def, '< 11 then continue;', '< private.side_size_for_tournament(x.tournament_id) then continue;');
    if nd = def then raise notice 'totw_auto_tick: anchor not found'; else execute nd; end if;
  end if;
  def := pg_get_functiondef('private.totw_publish(uuid,jsonb,text,text)'::regprocedure);
  if position('side_size_for_tournament' in def) = 0 then
    nd := replace(def, 'array_length(ids, 1) > 11', 'array_length(ids, 1) > private.side_size_for_tournament(r.tournament_id)');
    if nd = def then raise notice 'totw_publish: anchor not found'; else execute nd; end if;
  end if;
  -- Team of the Week share card picks as many players as the team size.
  def := pg_get_functiondef('public.skor_team_of_week(text,date,integer)'::regprocedure);
  if position('side_size_for_tournament' in def) = 0 then
    nd := replace(def, 'greatest(0, 11 - (select count(*) from picked))', 'greatest(0, private.side_size_for_tournament(p_tournament_id) - (select count(*) from picked))');
    nd := replace(nd, '(select * from filled limit 11)', '(select * from filled limit private.side_size_for_tournament(p_tournament_id))');
    if nd = def then raise notice 'skor_team_of_week: anchors not found'; else execute nd; end if;
  end if;
  -- Fantasy state shows the rules for this competition's team size.
  def := pg_get_functiondef('public.skor_fantasy_state(text)'::regprocedure);
  if position('fantasy_rules' in def) = 0 then
    nd := replace(def, '''rules'', jsonb_build_object(''squad'', 11, ''GK'', jsonb_build_array(1, 1), ''DEF'', jsonb_build_array(3, 5), ''MID'', jsonb_build_array(2, 5), ''FWD'', jsonb_build_array(1, 3), ''per_team'', 3)',
      '''rules'', private.fantasy_rules(p_tournament_id)');
    if nd = def then raise notice 'skor_fantasy_state: anchor not found'; else execute nd; end if;
  end if;
end $d$;
