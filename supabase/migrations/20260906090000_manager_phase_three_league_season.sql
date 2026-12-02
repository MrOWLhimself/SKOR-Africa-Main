-- SKOR Manager Phase Three: persistent league seasons and standings.

create unique index if not exists manager_fixtures_season_pair_uq
  on public.manager_fixtures (season_id, matchweek, home_club_id, away_club_id)
  where season_id is not null;

create index if not exists manager_fixtures_season_status_week_idx
  on public.manager_fixtures (season_id, status, matchweek);

create or replace function public.ensure_manager_season_internal(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_club_id uuid;
  v_competition_id uuid;
  v_season_id uuid;
  v_clubs uuid[];
  v_fixture record;
  v_ai_club_id uuid;
  v_lineup_id uuid;
  v_positions jsonb;
begin
  select id into v_club_id
  from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled;

  if v_club_id is null then
    raise exception 'Manager club not found';
  end if;

  select s.id into v_season_id
  from public.manager_seasons s
  join public.manager_season_clubs sc on sc.season_id = s.id
  where sc.club_id = v_club_id
  order by s.created_at desc
  limit 1;

  if v_season_id is not null then
    return v_season_id;
  end if;

  select array_prepend(v_club_id, array_agg(ai.id order by ai.id)) into v_clubs
  from (
    select id from public.manager_clubs
    where is_ai_controlled and status = 'active'
    order by id
    limit 3
  ) ai;

  if coalesce(array_length(v_clubs, 1), 0) <> 4 then
    raise exception 'Three AI opponents are required to start a season';
  end if;

  insert into public.manager_competitions (
    name, code, competition_type, club_count, points_win, points_draw, points_loss, status
  ) values (
    'SKOR Manager League', 'SML-' || left(p_user_id::text, 8), 'league', 4, 3, 1, 0, 'active'
  )
  on conflict (code) do update set status = 'active'
  returning id into v_competition_id;

  insert into public.manager_seasons (
    competition_id, name, starts_at, ends_at, status
  ) values (
    v_competition_id, 'Season 1', now(), now() + interval '42 days', 'active'
  ) returning id into v_season_id;

  insert into public.manager_season_clubs (season_id, club_id)
  select v_season_id, unnest(v_clubs);

  -- Remove an unplayed Phase Two friendly before the league schedule takes over.
  delete from public.manager_fixtures
  where season_id is null and status = 'scheduled'
    and (home_club_id = v_club_id or away_club_id = v_club_id);

  insert into public.manager_fixtures (
    season_id, home_club_id, away_club_id, matchweek, scheduled_at, status, seed
  ) values
    (v_season_id, v_clubs[1], v_clubs[4], 1, now() + interval '1 day', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[2], v_clubs[3], 1, now() + interval '1 day', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[3], v_clubs[1], 2, now() + interval '8 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[4], v_clubs[2], 2, now() + interval '8 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[1], v_clubs[2], 3, now() + interval '15 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[3], v_clubs[4], 3, now() + interval '15 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[4], v_clubs[1], 4, now() + interval '22 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[3], v_clubs[2], 4, now() + interval '22 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[1], v_clubs[3], 5, now() + interval '29 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[2], v_clubs[4], 5, now() + interval '29 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[2], v_clubs[1], 6, now() + interval '36 days', 'scheduled', floor(random() * 9000000000)::bigint),
    (v_season_id, v_clubs[4], v_clubs[3], 6, now() + interval '36 days', 'scheduled', floor(random() * 9000000000)::bigint);

  select positions into v_positions
  from public.manager_formations where code = '4-4-2';

  for v_fixture in
    select id, home_club_id, away_club_id
    from public.manager_fixtures where season_id = v_season_id
  loop
    foreach v_ai_club_id in array array[v_fixture.home_club_id, v_fixture.away_club_id]
    loop
      if exists (select 1 from public.manager_clubs where id = v_ai_club_id and is_ai_controlled) then
        insert into public.manager_lineups (
          fixture_id, club_id, formation_code, is_submitted, submitted_at
        ) values (
          v_fixture.id, v_ai_club_id, '4-4-2', true, now()
        ) returning id into v_lineup_id;

        insert into public.manager_lineup_players (
          lineup_id, player_id, role, position_slot, slot_order
        )
        select
          v_lineup_id,
          ranked.id,
          case when ranked.slot_order <= 11 then 'starter' else 'substitute' end,
          case when ranked.slot_order <= 11 then v_positions ->> ((ranked.slot_order - 1)::integer) else null end,
          ranked.slot_order
        from (
          select id, row_number() over (
            order by case when position = 'GK' then 0 else 1 end, overall_rating desc, id
          )::smallint slot_order
          from public.manager_players
          where club_id = v_ai_club_id and status = 'active'
        ) ranked
        where ranked.slot_order <= 18;
      end if;
    end loop;
  end loop;

  return v_season_id;
end
$function$;

create or replace function public.recalculate_manager_standings_internal(p_season_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  with club_results as (
    select
      f.home_club_id club_id,
      f.home_score goals_for,
      f.away_score goals_against,
      case when f.home_score > f.away_score then 1 else 0 end won,
      case when f.home_score = f.away_score then 1 else 0 end drawn,
      case when f.home_score < f.away_score then 1 else 0 end lost
    from public.manager_fixtures f
    where f.season_id = p_season_id and f.status = 'completed'
    union all
    select
      f.away_club_id,
      f.away_score,
      f.home_score,
      case when f.away_score > f.home_score then 1 else 0 end,
      case when f.away_score = f.home_score then 1 else 0 end,
      case when f.away_score < f.home_score then 1 else 0 end
    from public.manager_fixtures f
    where f.season_id = p_season_id and f.status = 'completed'
  ), totals as (
    select
      club_id,
      count(*)::smallint played,
      sum(won)::smallint won,
      sum(drawn)::smallint drawn,
      sum(lost)::smallint lost,
      sum(goals_for)::smallint goals_for,
      sum(goals_against)::smallint goals_against,
      (sum(won) * 3 + sum(drawn))::smallint points
    from club_results
    group by club_id
  )
  update public.manager_season_clubs sc set
    played = coalesce(t.played, 0),
    won = coalesce(t.won, 0),
    drawn = coalesce(t.drawn, 0),
    lost = coalesce(t.lost, 0),
    goals_for = coalesce(t.goals_for, 0),
    goals_against = coalesce(t.goals_against, 0),
    points = coalesce(t.points, 0)
  from (
    select sc2.club_id, totals.played, totals.won, totals.drawn, totals.lost,
      totals.goals_for, totals.goals_against, totals.points
    from public.manager_season_clubs sc2
    left join totals on totals.club_id = sc2.club_id
    where sc2.season_id = p_season_id
  ) t
  where sc.season_id = p_season_id and sc.club_id = t.club_id;
end
$function$;

create or replace function public.advance_manager_matchweek_internal(p_user_id uuid, p_fixture_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_club_id uuid;
  v_season_id uuid;
  v_matchweek smallint;
  v_result jsonb;
  v_fixture record;
  v_home_name text;
  v_away_name text;
  v_home_rating numeric;
  v_away_rating numeric;
  v_home_score smallint;
  v_away_score smallint;
  v_season_completed boolean;
  v_competition_id uuid;
begin
  select id into v_user_club_id
  from public.manager_clubs
  where owner_user_id = p_user_id and status = 'active' and not is_ai_controlled;
  if v_user_club_id is null then raise exception 'Manager club not found'; end if;

  select season_id, matchweek into v_season_id, v_matchweek
  from public.manager_fixtures
  where id = p_fixture_id and status = 'scheduled'
    and (home_club_id = v_user_club_id or away_club_id = v_user_club_id)
  for update;
  if v_season_id is null then raise exception 'League fixture not found'; end if;

  v_result := public.simulate_manager_match_internal(p_user_id, p_fixture_id);

  for v_fixture in
    select id, home_club_id, away_club_id
    from public.manager_fixtures
    where season_id = v_season_id and matchweek = v_matchweek
      and status = 'scheduled' and id <> p_fixture_id
    for update
  loop
    select name into v_home_name from public.manager_clubs where id = v_fixture.home_club_id;
    select name into v_away_name from public.manager_clubs where id = v_fixture.away_club_id;
    select avg(overall_rating) into v_home_rating from public.manager_players where club_id = v_fixture.home_club_id and status = 'active';
    select avg(overall_rating) into v_away_rating from public.manager_players where club_id = v_fixture.away_club_id and status = 'active';

    v_home_score := least(5, greatest(0, floor(random() * 3 + 0.3 + (v_home_rating - v_away_rating) / 14)::integer));
    v_away_score := least(5, greatest(0, floor(random() * 3 + (v_away_rating - v_home_rating) / 14)::integer));

    insert into public.manager_match_events (fixture_id, sequence_no, minute, event_type, commentary)
    values
      (v_fixture.id, 1, 0, 'kickoff', v_home_name || ' and ' || v_away_name || ' begin their league match.'),
      (v_fixture.id, 2, 90, 'full_time', 'Full-time: ' || v_home_name || ' ' || v_home_score || '-' || v_away_score || ' ' || v_away_name || '.');

    update public.manager_fixtures set
      status = 'completed', current_minute = 90, home_score = v_home_score,
      away_score = v_away_score, started_at = now(), completed_at = now(), updated_at = now()
    where id = v_fixture.id;
  end loop;

  perform public.recalculate_manager_standings_internal(v_season_id);

  v_season_completed := not exists (
    select 1 from public.manager_fixtures where season_id = v_season_id and status = 'scheduled'
  );

  if v_season_completed then
    update public.manager_seasons set status = 'completed', ends_at = now()
    where id = v_season_id returning competition_id into v_competition_id;
    update public.manager_competitions set status = 'completed' where id = v_competition_id;
  end if;

  return v_result || jsonb_build_object(
    'seasonId', v_season_id,
    'matchweek', v_matchweek,
    'seasonCompleted', v_season_completed
  );
end
$function$;

revoke all on function public.ensure_manager_season_internal(uuid) from public;
revoke execute on function public.ensure_manager_season_internal(uuid) from anon, authenticated;
grant execute on function public.ensure_manager_season_internal(uuid) to service_role;

revoke all on function public.recalculate_manager_standings_internal(uuid) from public;
revoke execute on function public.recalculate_manager_standings_internal(uuid) from anon, authenticated;
grant execute on function public.recalculate_manager_standings_internal(uuid) to service_role;

revoke all on function public.advance_manager_matchweek_internal(uuid, uuid) from public;
revoke execute on function public.advance_manager_matchweek_internal(uuid, uuid) from anon, authenticated;
grant execute on function public.advance_manager_matchweek_internal(uuid, uuid) to service_role;
