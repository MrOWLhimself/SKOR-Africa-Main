-- SKOR Manager Phase Two: team sheets, AI fixtures and instant text simulation.

create index if not exists manager_fixtures_home_scheduled_idx
  on public.manager_fixtures (home_club_id, scheduled_at)
  where status = 'scheduled';

create index if not exists manager_fixtures_away_scheduled_idx
  on public.manager_fixtures (away_club_id, scheduled_at)
  where status = 'scheduled';

-- Repair the Phase One generator's date arithmetic before creating opponents.
do $repair_club_generator$
declare
  v_definition text;
  v_repaired text;
begin
  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'create_manager_club_internal';

  v_repaired := replace(
    v_definition,
    'current_date - make_interval(years => v_age) - (floor(random() * 365)::int)',
    '(current_date - make_interval(years => v_age) - make_interval(days => floor(random() * 365)::int))::date'
  );

  if v_definition is null or v_repaired = v_definition then
    raise exception 'The manager club generator could not be repaired';
  end if;
  execute v_repaired;
end
$repair_club_generator$;

do $seed_ai$
declare
  v_seed record;
  v_owner_id uuid;
begin
  for v_seed in
    select * from (values
      ('Lagos Atlantic', 'LAT', 'Lagos', 'Atlantic Arena', '#38BDF8', '#082F49', 'eagle'),
      ('Accra Gold Stars', 'AGS', 'Accra', 'Gold Stars Ground', '#FACC15', '#422006', 'crown'),
      ('Dakar Lions', 'DKL', 'Dakar', 'Teranga Park', '#FB923C', '#431407', 'lion')
    ) as seeds(name, short_name, city, stadium_name, primary_color, secondary_color, badge_key)
  loop
    if not exists (select 1 from public.manager_clubs where short_name = v_seed.short_name) then
      v_owner_id := gen_random_uuid();
      perform public.create_manager_club_internal(
        v_owner_id,
        v_seed.name || ' Coach',
        v_seed.name,
        v_seed.short_name,
        v_seed.city,
        v_seed.primary_color,
        v_seed.secondary_color,
        v_seed.badge_key,
        v_seed.stadium_name
      );
      update public.manager_clubs
      set is_ai_controlled = true
      where owner_user_id = v_owner_id;
    end if;
  end loop;
end
$seed_ai$;

create or replace function public.ensure_manager_fixture_internal(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_club_id uuid;
  v_opponent_id uuid;
  v_fixture_id uuid;
  v_lineup_id uuid;
  v_positions jsonb;
begin
  select id into v_club_id
  from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled;

  if v_club_id is null then
    raise exception 'Manager club not found';
  end if;

  select id into v_fixture_id
  from public.manager_fixtures
  where status = 'scheduled'
    and (home_club_id = v_club_id or away_club_id = v_club_id)
  order by scheduled_at, created_at
  limit 1;

  if v_fixture_id is not null then
    return v_fixture_id;
  end if;

  select id into v_opponent_id
  from public.manager_clubs
  where is_ai_controlled and status = 'active' and id <> v_club_id
  order by random()
  limit 1;

  if v_opponent_id is null then
    raise exception 'No AI opponent is available';
  end if;

  insert into public.manager_fixtures (
    home_club_id, away_club_id, scheduled_at, status, seed
  ) values (
    v_club_id, v_opponent_id, now() + interval '1 day', 'scheduled',
    floor(random() * 9223372036854770000)::bigint
  ) returning id into v_fixture_id;

  select positions into v_positions
  from public.manager_formations where code = '4-4-2';

  insert into public.manager_lineups (
    fixture_id, club_id, formation_code, is_submitted, submitted_at
  ) values (
    v_fixture_id, v_opponent_id, '4-4-2', true, now()
  ) returning id into v_lineup_id;

  insert into public.manager_lineup_players (
    lineup_id, player_id, role, position_slot, slot_order
  )
  select
    v_lineup_id,
    ranked.id,
    case when ranked.slot_order <= 11 then 'starter' else 'substitute' end,
    case when ranked.slot_order <= 11 then v_positions ->> (ranked.slot_order - 1) else null end,
    ranked.slot_order
  from (
    select id, row_number() over (
      order by case position when 'GK' then 1 when 'DEF' then 2 when 'MID' then 3 else 4 end,
      overall_rating desc, id
    )::smallint as slot_order
    from public.manager_players
    where club_id = v_opponent_id and status = 'active'
    order by overall_rating desc
    limit 18
  ) ranked;

  return v_fixture_id;
end
$function$;

create or replace function public.save_manager_team_internal(
  p_user_id uuid,
  p_fixture_id uuid,
  p_formation_code text,
  p_starters jsonb,
  p_substitutes jsonb default '[]'::jsonb,
  p_mentality text default 'balanced',
  p_passing_style text default 'mixed',
  p_tempo text default 'normal',
  p_pressing text default 'standard',
  p_defensive_line text default 'normal',
  p_tackling text default 'normal',
  p_captain_player_id uuid default null,
  p_penalty_taker_player_id uuid default null,
  p_free_kick_taker_player_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_club_id uuid;
  v_lineup_id uuid;
  v_positions jsonb;
  v_selected_count integer;
begin
  if jsonb_typeof(p_starters) <> 'array' or jsonb_array_length(p_starters) <> 11 then
    raise exception 'Select exactly 11 starters';
  end if;
  if jsonb_typeof(p_substitutes) <> 'array' or jsonb_array_length(p_substitutes) > 7 then
    raise exception 'Select no more than 7 substitutes';
  end if;

  select id into v_club_id from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled;
  if v_club_id is null then raise exception 'Manager club not found'; end if;

  perform 1 from public.manager_fixtures
  where id = p_fixture_id and status = 'scheduled'
    and (home_club_id = v_club_id or away_club_id = v_club_id)
  for update;
  if not found then raise exception 'Scheduled fixture not found'; end if;

  select positions into v_positions from public.manager_formations where code = p_formation_code;
  if v_positions is null then raise exception 'Formation not found'; end if;

  with selected as (
    select value::uuid as player_id from jsonb_array_elements_text(p_starters)
    union all
    select value::uuid from jsonb_array_elements_text(p_substitutes)
  )
  select count(*) into v_selected_count
  from selected s
  join public.manager_players p on p.id = s.player_id
  where p.club_id = v_club_id and p.status = 'active';

  if v_selected_count <> jsonb_array_length(p_starters) + jsonb_array_length(p_substitutes)
    or (select count(distinct value) from (
      select value from jsonb_array_elements_text(p_starters)
      union all select value from jsonb_array_elements_text(p_substitutes)
    ) ids) <> jsonb_array_length(p_starters) + jsonb_array_length(p_substitutes)
  then
    raise exception 'Team sheet contains an invalid or duplicate player';
  end if;

  if p_captain_player_id is null or not (p_starters ? p_captain_player_id::text) then
    raise exception 'Captain must be one of the starters';
  end if;
  if p_penalty_taker_player_id is not null and not (p_starters ? p_penalty_taker_player_id::text) then
    raise exception 'Penalty taker must be one of the starters';
  end if;
  if p_free_kick_taker_player_id is not null and not (p_starters ? p_free_kick_taker_player_id::text) then
    raise exception 'Free-kick taker must be one of the starters';
  end if;

  insert into public.manager_tactics (
    club_id, formation_code, mentality, passing_style, tempo, pressing,
    defensive_line, tackling, captain_player_id, penalty_taker_player_id,
    free_kick_taker_player_id, updated_at
  ) values (
    v_club_id, p_formation_code, p_mentality, p_passing_style, p_tempo, p_pressing,
    p_defensive_line, p_tackling, p_captain_player_id, p_penalty_taker_player_id,
    p_free_kick_taker_player_id, now()
  ) on conflict (club_id) do update set
    formation_code = excluded.formation_code,
    mentality = excluded.mentality,
    passing_style = excluded.passing_style,
    tempo = excluded.tempo,
    pressing = excluded.pressing,
    defensive_line = excluded.defensive_line,
    tackling = excluded.tackling,
    captain_player_id = excluded.captain_player_id,
    penalty_taker_player_id = excluded.penalty_taker_player_id,
    free_kick_taker_player_id = excluded.free_kick_taker_player_id,
    updated_at = now();

  insert into public.manager_lineups (
    fixture_id, club_id, formation_code, is_submitted, submitted_at, updated_at
  ) values (
    p_fixture_id, v_club_id, p_formation_code, true, now(), now()
  ) on conflict (fixture_id, club_id) do update set
    formation_code = excluded.formation_code,
    is_submitted = true,
    submitted_at = now(),
    updated_at = now()
  returning id into v_lineup_id;

  delete from public.manager_lineup_players where lineup_id = v_lineup_id;

  insert into public.manager_lineup_players (lineup_id, player_id, role, position_slot, slot_order)
  select v_lineup_id, value::uuid, 'starter', v_positions ->> ((ordinality - 1)::integer), ordinality::smallint
  from jsonb_array_elements_text(p_starters) with ordinality;

  insert into public.manager_lineup_players (lineup_id, player_id, role, position_slot, slot_order)
  select v_lineup_id, value::uuid, 'substitute', null, (11 + ordinality)::smallint
  from jsonb_array_elements_text(p_substitutes) with ordinality;

  return jsonb_build_object(
    'fixtureId', p_fixture_id,
    'lineupId', v_lineup_id,
    'starterCount', 11,
    'substituteCount', jsonb_array_length(p_substitutes)
  );
end
$function$;

create or replace function public.simulate_manager_match_internal(p_user_id uuid, p_fixture_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fixture public.manager_fixtures%rowtype;
  v_user_club_id uuid;
  v_home_name text;
  v_away_name text;
  v_home_rating numeric;
  v_away_rating numeric;
  v_home_score integer;
  v_away_score integer;
  v_sequence integer := 1;
  v_scorer record;
  v_goal integer;
  v_minute integer;
  v_result_delta integer;
begin
  select id into v_user_club_id from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled;
  if v_user_club_id is null then raise exception 'Manager club not found'; end if;

  select * into v_fixture from public.manager_fixtures
  where id = p_fixture_id
    and (home_club_id = v_user_club_id or away_club_id = v_user_club_id)
  for update;
  if not found then raise exception 'Fixture not found'; end if;
  if v_fixture.status = 'completed' then
    return jsonb_build_object('fixtureId', p_fixture_id, 'alreadyCompleted', true);
  end if;
  if v_fixture.status <> 'scheduled' then raise exception 'Fixture cannot be simulated'; end if;

  if not exists (
    select 1 from public.manager_lineups l
    where l.fixture_id = p_fixture_id and l.club_id = v_user_club_id and l.is_submitted
      and 11 = (select count(*) from public.manager_lineup_players lp where lp.lineup_id = l.id and lp.role = 'starter')
  ) then raise exception 'Submit a complete starting eleven first'; end if;

  select c.name into v_home_name from public.manager_clubs c where c.id = v_fixture.home_club_id;
  select c.name into v_away_name from public.manager_clubs c where c.id = v_fixture.away_club_id;

  select avg(p.overall_rating) into v_home_rating
  from public.manager_lineups l join public.manager_lineup_players lp on lp.lineup_id = l.id
  join public.manager_players p on p.id = lp.player_id
  where l.fixture_id = p_fixture_id and l.club_id = v_fixture.home_club_id and lp.role = 'starter';
  select avg(p.overall_rating) into v_away_rating
  from public.manager_lineups l join public.manager_lineup_players lp on lp.lineup_id = l.id
  join public.manager_players p on p.id = lp.player_id
  where l.fixture_id = p_fixture_id and l.club_id = v_fixture.away_club_id and lp.role = 'starter';

  if v_home_rating is null or v_away_rating is null then raise exception 'Both teams require a valid lineup'; end if;

  v_home_score := least(5, greatest(0, floor(random() * 3 + 0.35 + (v_home_rating - v_away_rating) / 14)::integer));
  v_away_score := least(5, greatest(0, floor(random() * 3 + (v_away_rating - v_home_rating) / 14)::integer));

  update public.manager_fixtures set status = 'live', current_minute = 1, started_at = now(), updated_at = now()
  where id = p_fixture_id;
  insert into public.manager_match_events (fixture_id, sequence_no, minute, event_type, commentary)
  values (p_fixture_id, v_sequence, 0, 'kickoff', v_home_name || ' get the match underway against ' || v_away_name || '.');

  for v_goal in 1..v_home_score loop
    v_sequence := v_sequence + 1;
    v_minute := 5 + floor(random() * 80)::integer;
    select p.id, p.first_name, p.last_name into v_scorer
    from public.manager_lineups l join public.manager_lineup_players lp on lp.lineup_id = l.id
    join public.manager_players p on p.id = lp.player_id
    where l.fixture_id = p_fixture_id and l.club_id = v_fixture.home_club_id
      and lp.role = 'starter' and p.position <> 'GK'
    order by random() limit 1;
    insert into public.manager_match_events (fixture_id, sequence_no, minute, club_id, player_id, event_type, commentary, payload)
    values (p_fixture_id, v_sequence, v_minute, v_fixture.home_club_id, v_scorer.id, 'goal',
      'GOAL! ' || v_scorer.first_name || ' ' || v_scorer.last_name || ' scores for ' || v_home_name || '.',
      jsonb_build_object('scoreForClub', v_goal));
  end loop;

  for v_goal in 1..v_away_score loop
    v_sequence := v_sequence + 1;
    v_minute := 5 + floor(random() * 80)::integer;
    select p.id, p.first_name, p.last_name into v_scorer
    from public.manager_lineups l join public.manager_lineup_players lp on lp.lineup_id = l.id
    join public.manager_players p on p.id = lp.player_id
    where l.fixture_id = p_fixture_id and l.club_id = v_fixture.away_club_id
      and lp.role = 'starter' and p.position <> 'GK'
    order by random() limit 1;
    insert into public.manager_match_events (fixture_id, sequence_no, minute, club_id, player_id, event_type, commentary, payload)
    values (p_fixture_id, v_sequence, v_minute, v_fixture.away_club_id, v_scorer.id, 'goal',
      'GOAL! ' || v_scorer.first_name || ' ' || v_scorer.last_name || ' scores for ' || v_away_name || '.',
      jsonb_build_object('scoreForClub', v_goal));
  end loop;

  v_sequence := v_sequence + 1;
  insert into public.manager_match_events (fixture_id, sequence_no, minute, event_type, commentary)
  values (p_fixture_id, v_sequence, 45, 'half_time', 'Half-time. The managers have work to do.');
  v_sequence := v_sequence + 1;
  insert into public.manager_match_events (fixture_id, sequence_no, minute, event_type, commentary, payload)
  values (p_fixture_id, v_sequence, 90, 'full_time',
    'Full-time: ' || v_home_name || ' ' || v_home_score || '-' || v_away_score || ' ' || v_away_name || '.',
    jsonb_build_object('homeScore', v_home_score, 'awayScore', v_away_score));

  insert into public.manager_player_match_stats (
    fixture_id, player_id, club_id, minutes_played, goals, assists, shots,
    shots_on_target, passes_attempted, passes_completed, tackles, saves, rating
  )
  select p_fixture_id, p.id, l.club_id, 90,
    (select count(*) from public.manager_match_events e where e.fixture_id = p_fixture_id and e.player_id = p.id and e.event_type = 'goal')::smallint,
    0, floor(random() * 4)::smallint, floor(random() * 3)::smallint,
    (22 + floor(random() * 35))::smallint, (16 + floor(random() * 24))::smallint,
    floor(random() * 6)::smallint,
    case when p.position = 'GK' then floor(random() * 6)::smallint else 0 end,
    least(10, 6.0 + random() * 1.8 + (select count(*) from public.manager_match_events e where e.fixture_id = p_fixture_id and e.player_id = p.id and e.event_type = 'goal'))::numeric(3,1)
  from public.manager_lineups l
  join public.manager_lineup_players lp on lp.lineup_id = l.id and lp.role = 'starter'
  join public.manager_players p on p.id = lp.player_id
  where l.fixture_id = p_fixture_id;

  if (v_user_club_id = v_fixture.home_club_id and v_home_score > v_away_score)
    or (v_user_club_id = v_fixture.away_club_id and v_away_score > v_home_score) then v_result_delta := 5;
  elsif v_home_score = v_away_score then v_result_delta := 1;
  else v_result_delta := -3;
  end if;

  update public.manager_players p set
    fitness = greatest(50, p.fitness - (5 + floor(random() * 7)::integer)),
    morale = least(100, greatest(0, p.morale + case when p.club_id = v_user_club_id then v_result_delta else -v_result_delta end)),
    form = least(100, greatest(0, p.form + case when p.club_id = v_user_club_id then v_result_delta else -v_result_delta end)),
    updated_at = now()
  where p.id in (
    select lp.player_id from public.manager_lineups l
    join public.manager_lineup_players lp on lp.lineup_id = l.id and lp.role = 'starter'
    where l.fixture_id = p_fixture_id
  );

  update public.manager_fixtures set
    status = 'completed', current_minute = 90, home_score = v_home_score,
    away_score = v_away_score, completed_at = now(), updated_at = now()
  where id = p_fixture_id;

  return jsonb_build_object(
    'fixtureId', p_fixture_id, 'homeClub', v_home_name, 'awayClub', v_away_name,
    'homeScore', v_home_score, 'awayScore', v_away_score, 'status', 'completed'
  );
end
$function$;

revoke all on function public.ensure_manager_fixture_internal(uuid) from public;
revoke execute on function public.ensure_manager_fixture_internal(uuid) from anon, authenticated;
grant execute on function public.ensure_manager_fixture_internal(uuid) to service_role;

revoke all on function public.save_manager_team_internal(uuid, uuid, text, jsonb, jsonb, text, text, text, text, text, text, uuid, uuid, uuid) from public;
revoke execute on function public.save_manager_team_internal(uuid, uuid, text, jsonb, jsonb, text, text, text, text, text, text, uuid, uuid, uuid) from anon, authenticated;
grant execute on function public.save_manager_team_internal(uuid, uuid, text, jsonb, jsonb, text, text, text, text, text, text, uuid, uuid, uuid) to service_role;

revoke all on function public.simulate_manager_match_internal(uuid, uuid) from public;
revoke execute on function public.simulate_manager_match_internal(uuid, uuid) from anon, authenticated;
grant execute on function public.simulate_manager_match_internal(uuid, uuid) to service_role;
