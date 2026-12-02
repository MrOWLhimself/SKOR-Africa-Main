-- Competition / season / tournament linkage repair (safe, non-destructive updates and one insert).
do $$
declare r record; tc record; n int; total jsonb := '{}'::jsonb; col_type text; v_old text; v_new text;
begin
  -- 1) NPFL 2026/27: tournament, competition and 380 matches point at season 'npfl-2026-27-season', which did not exist.
  insert into public.seasons (id, competition_id, tournament_id, name, status, start_date, end_date, year, tournament_type,
      registration_open, registration_fee, victory_points, draw_points, defeat_points, period_duration_minutes, is_public, created_at, updated_at)
  select t.season_id, t.competition_id, t.id, t.name, t.status, t.start_date, t.end_date, extract(year from t.start_date)::int, t.tournament_type,
      coalesce(t.registration_open,false), coalesce(t.registration_fee,0), coalesce(t.victory_points,3), coalesce(t.draw_points,1), coalesce(t.defeat_points,0),
      coalesce(nullif(t.period_duration_minutes,0),45), coalesce(t.is_public,true), now(), now()
  from public.tournaments t
  where t.season_id is not null and t.competition_id is not null
    and not exists (select 1 from public.seasons s where s.id = t.season_id)
    and exists (select 1 from public.competitions c where c.id = t.competition_id);
  get diagnostics n = row_count; total := total || jsonb_build_object('missing_seasons_created', n);

  -- 2) Season says it belongs to a tournament but the tournament has no season link.
  update public.tournaments t set season_id = s.id, updated_at = now()
  from public.seasons s where s.tournament_id = t.id and t.season_id is null;
  get diagnostics n = row_count; total := total || jsonb_build_object('tournament_season_backlinks', n);

  -- 3) Teams missing their season (copy from tournament).
  update public.teams x set season_id = t.season_id
  from public.tournaments t where t.id = x.tournament_id and t.season_id is not null and x.season_id is distinct from t.season_id;
  get diagnostics n = row_count; total := total || jsonb_build_object('team_seasons', n);

  -- 4) Competitions with seasons but no current season: point at the most recent one.
  update public.competitions c set current_season_id = (
      select s.id from public.seasons s where s.competition_id = c.id order by s.start_date desc nulls last, s.created_at desc nulls last limit 1)
  where c.current_season_id is null and exists (select 1 from public.seasons s where s.competition_id = c.id);
  get diagnostics n = row_count; total := total || jsonb_build_object('competition_current_season', n);

  -- 5) Season settings drifted from their tournament (the tournament is what organisers edit and pages read).
  n := 0;
  for r in select s.id, t.registration_open, t.registration_fee, t.period_duration_minutes, t.victory_points, t.draw_points, t.defeat_points,
                  t.champion_team_name, t.champion_team_id
           from public.seasons s join public.tournaments t on t.id = s.tournament_id and t.season_id = s.id
           where s.registration_open is distinct from t.registration_open
              or s.registration_fee is distinct from t.registration_fee
              or (coalesce(t.period_duration_minutes,0) > 0 and s.period_duration_minutes is distinct from t.period_duration_minutes)
              or (t.victory_points is not null and (s.victory_points, s.draw_points, s.defeat_points) is distinct from (t.victory_points, t.draw_points, t.defeat_points))
              or (t.champion_team_name is not null and s.champion_team_name is distinct from t.champion_team_name)
  loop
    begin
      update public.seasons s set
        registration_open = coalesce(r.registration_open, s.registration_open),
        registration_fee = coalesce(r.registration_fee, s.registration_fee),
        period_duration_minutes = case when coalesce(r.period_duration_minutes,0) > 0 then r.period_duration_minutes else s.period_duration_minutes end,
        victory_points = coalesce(r.victory_points, s.victory_points), draw_points = coalesce(r.draw_points, s.draw_points), defeat_points = coalesce(r.defeat_points, s.defeat_points),
        champion_team_name = coalesce(r.champion_team_name, s.champion_team_name), champion_team_id = coalesce(r.champion_team_id, s.champion_team_id),
        updated_at = now()
      where s.id = r.id;
      n := n + 1;
    exception when insufficient_privilege then null; -- WAUG records are managed through Games operations
    end;
  end loop;
  total := total || jsonb_build_object('season_settings_synced', n);

  -- Tournament had no champion but its season did (NPFL history): fill the tournament.
  n := 0;
  for r in select t.id, s.champion_team_name, s.champion_team_id from public.tournaments t join public.seasons s on s.id = t.season_id and s.tournament_id = t.id
           where t.champion_team_name is null and s.champion_team_name is not null
  loop
    begin
      update public.tournaments set champion_team_name = r.champion_team_name, champion_team_id = coalesce(champion_team_id, r.champion_team_id) where id = r.id;
      n := n + 1;
    exception when insufficient_privilege then null;
    end;
  end loop;
  total := total || jsonb_build_object('tournament_champions_filled', n);

  -- 6) Fixtures pointing at team ids that no longer exist: remap by team name inside the same tournament,
  --    together with every match-scoped row that used the old id.
  n := 0;
  for r in
    select m.id mid, side, old_id, (select y.id from public.teams y where y.tournament_id = m.tournament_id and lower(trim(y.name)) = lower(trim(nm)) order by y.created_at limit 1) new_id
    from public.matches m
    cross join lateral (values ('home', m.home_team_id, m.home_team_name), ('away', m.away_team_id, m.away_team_name)) v(side, old_id, nm)
    where v.old_id is not null and not exists (select 1 from public.teams x where x.id = v.old_id)
  loop
    continue when r.new_id is null;
    if r.side = 'home' then update public.matches set home_team_id = r.new_id where id = r.mid;
    else update public.matches set away_team_id = r.new_id where id = r.mid; end if;
    n := n + 1;
    for tc in select c.table_name, format_type(a.atttypid, a.atttypmod) typ
             from information_schema.columns c
             join information_schema.columns d on d.table_schema = 'public' and d.table_name = c.table_name and d.column_name = 'team_id'
             join information_schema.tables tb on tb.table_schema = 'public' and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
             join pg_attribute a on a.attrelid = format('public.%I', c.table_name)::regclass and a.attname = 'team_id'
             where c.table_schema = 'public' and c.column_name = 'match_id'
    loop
      execute format('update public.%I set team_id = cast(%L as %s) where match_id::text = %L and team_id::text = %L', tc.table_name, r.new_id, tc.typ, r.mid, r.old_id);
    end loop;
  end loop;
  total := total || jsonb_build_object('fixture_team_ids_remapped', n);

  raise notice 'linkage repair: %', total;
end $$;
