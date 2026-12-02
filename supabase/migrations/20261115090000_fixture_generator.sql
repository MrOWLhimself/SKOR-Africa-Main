-- Fixture generator for the Competition dashboard.
-- The old path was broken: v74_6_10_generate_initial_fixtures does not exist, and v70_5_generate_fixtures only handles group
-- stages whose groups were set up by hand (league and knockout raised "Use the canonical Season stage generator").
--
-- public.skor_generate_fixtures(tournament, options, commit)
--   options: format 'league' | 'groups'; legs 1 (single) | 2 (home and away); group_count; draw 'random' | 'existing';
--            seed (same seed = same draw, so the preview and the saved fixtures match);
--            start_date 'YYYY-MM-DD'; days [ISO weekday 1=Mon..7=Sun]; times ['15:00', ...]; venues ['Main pitch', ...];
--            per_day (max matches per match day); replace_unplayed (remove fixtures that have not started).
--   commit=false: preview only (nothing saved). commit=true: saves the fixtures.
-- Teams: approved/confirmed teams of the tournament. Balanced round robin (circle method); odd numbers get a rest round.
-- Each round is played on its own match day(s); no team plays twice on the same day.

create or replace function private.rr_pairs(p_ids text[]) returns table(rnd int, pair int, home text, away text)
language plpgsql immutable set search_path to '' as $$
declare ids text[] := p_ids; n int; r int; k int; i int; j int; tmp text;
begin
  if coalesce(array_length(ids, 1), 0) < 2 then return; end if;
  if array_length(ids, 1) % 2 = 1 then ids := array_append(ids, null); end if;
  n := array_length(ids, 1);
  for r in 1..n - 1 loop
    for k in 1..n / 2 loop
      i := k; j := n - k + 1;
      if ids[i] is not null and ids[j] is not null then
        rnd := r; pair := k;
        if k = 1 then
          if r % 2 = 1 then home := ids[i]; away := ids[j]; else home := ids[j]; away := ids[i]; end if;
        elsif k % 2 = 0 then home := ids[j]; away := ids[i];
        else home := ids[i]; away := ids[j]; end if;
        return next;
      end if;
    end loop;
    tmp := ids[n];
    for i in reverse n..3 loop ids[i] := ids[i - 1]; end loop;
    ids[2] := tmp;
  end loop;
end $$;

create or replace function public.skor_generate_fixtures(p_tournament text, p_options jsonb default '{}'::jsonb, p_commit boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  t public.tournaments;
  o jsonb := coalesce(p_options, '{}'::jsonb);
  fmt text := lower(coalesce(o->>'format', 'league'));
  legs int := greatest(1, least(2, coalesce(nullif(o->>'legs', '')::int, 1)));
  gcount int := greatest(1, least(16, coalesce(nullif(o->>'group_count', '')::int, 2)));
  draw text := lower(coalesce(o->>'draw', 'random'));
  seed text := coalesce(nullif(o->>'seed', ''), '1');
  start_d date := nullif(o->>'start_date', '')::date;
  days int[]; times text[]; venues text[];
  per_day int; slots int; nt int; nv int;
  replace_unplayed boolean := coalesce((o->>'replace_unplayed')::boolean, false);
  team_ids text[]; team_names jsonb;
  grps jsonb := '[]'::jsonb;   -- [{name, ids:[...]}]
  g jsonb; gi int; ids text[]; nrounds int;
  fxs jsonb := '[]'::jsonb;     -- fixtures before scheduling
  out_rows jsonb := '[]'::jsonb;
  f jsonb; cur_md int := -1; d date; s int := 0; used_day boolean := false;
  existing int; started int; stage_id text; v_stage_type text; v_stage_name text; n_ins int := 0;
  first_d date; last_d date; letters text := 'ABCDEFGHIJKLMNOP';
begin
  if auth.uid() is null then raise exception 'Sign in as the organiser' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Tournament not found'; end if;
  if not (private.can_manage_tournament(p_tournament) or private.current_user_is_admin()) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if fmt not in ('league', 'groups') then raise exception 'Choose League or Groups. Knockout brackets use the knockout builder.'; end if;

  days := coalesce((select array_agg(distinct x::int) from jsonb_array_elements_text(coalesce(o->'days', '[]'::jsonb)) x where x ~ '^[1-7]$'), '{}');
  times := coalesce((select array_agg(x order by x) from (select distinct lpad(split_part(x, ':', 1), 2, '0') || ':' || split_part(x, ':', 2) x
             from jsonb_array_elements_text(coalesce(o->'times', '[]'::jsonb)) x where x ~ '^\d{1,2}:\d{2}$') z), '{}');
  venues := coalesce((select array_agg(trim(x)) from jsonb_array_elements_text(coalesce(o->'venues', '[]'::jsonb)) x where trim(x) <> ''), '{}');
  if start_d is not null and cardinality(days) = 0 then days := array[extract(isodow from start_d)::int]; end if;
  nt := greatest(1, cardinality(times)); nv := greatest(1, cardinality(venues));
  slots := nt * nv;
  per_day := least(slots, greatest(1, coalesce(nullif(o->>'per_day', '')::int, slots)));

  -- Teams (shuffled by seed so a preview and the saved fixtures match)
  select array_agg(x.id order by md5(x.id || ':' || seed)), jsonb_object_agg(x.id, x.name)
    into team_ids, team_names
  from public.teams x where x.tournament_id = p_tournament and lower(coalesce(x.registration_status, '')) in ('approved', 'confirmed');
  if coalesce(cardinality(team_ids), 0) < 2 then raise exception 'Approve at least two teams first (% approved).', coalesce(cardinality(team_ids), 0); end if;

  if fmt = 'league' then
    grps := jsonb_build_array(jsonb_build_object('name', null, 'ids', to_jsonb(team_ids)));
  elsif draw = 'existing' then
    select coalesce(jsonb_agg(jsonb_build_object('name', tg.group_name, 'ids',
             (select coalesce(jsonb_agg(gt.team_id order by coalesce(gt.seed_number, 999), gt.team_name), '[]'::jsonb) from public.group_teams gt where gt.group_id = tg.id))
             order by tg.group_order, tg.group_name), '[]'::jsonb) into grps
    from public.tournament_groups tg where tg.tournament_id = p_tournament;
    if jsonb_array_length(grps) = 0 then raise exception 'No groups have been drawn yet. Choose "Random draw".'; end if;
    select jsonb_object_agg(x.id, x.name) || coalesce(team_names, '{}'::jsonb) into team_names
      from public.teams x where x.id in (select gt.team_id from public.group_teams gt where gt.tournament_id = p_tournament);
  else
    if gcount > cardinality(team_ids) / 2 then raise exception 'Too many groups: % teams need at most % groups (2+ teams each).', cardinality(team_ids), cardinality(team_ids) / 2; end if;
    for gi in 1..gcount loop
      grps := grps || jsonb_build_array(jsonb_build_object('name', 'Group ' || substr(letters, gi, 1),
        'ids', (select coalesce(jsonb_agg(team_ids[k] order by k), '[]'::jsonb) from generate_series(1, cardinality(team_ids)) k where (k - 1) % gcount = gi - 1)));
    end loop;
  end if;

  -- Round robin per group (leg 2 = reversed home/away)
  for g in select value from jsonb_array_elements(grps) loop
    ids := array(select jsonb_array_elements_text(g->'ids'));
    if cardinality(ids) < 2 then raise exception '% needs at least two teams', coalesce(g->>'name', 'The league'); end if;
    nrounds := case when cardinality(ids) % 2 = 0 then cardinality(ids) - 1 else cardinality(ids) end;
    select fxs || coalesce(jsonb_agg(jsonb_build_object('md', p.rnd, 'grp', g->>'name', 'pair', p.pair, 'home', p.home, 'away', p.away)), '[]'::jsonb)
      into fxs from private.rr_pairs(ids) p;
    if legs = 2 then
      select fxs || coalesce(jsonb_agg(jsonb_build_object('md', p.rnd + nrounds, 'grp', g->>'name', 'pair', p.pair, 'home', p.away, 'away', p.home)), '[]'::jsonb)
        into fxs from private.rr_pairs(ids) p;
    end if;
  end loop;

  -- Schedule: each matchday on its own day(s); per_day matches per day, time-major then venue
  d := case when start_d is null then null else start_d - 1 end;
  for f in select value from jsonb_array_elements(fxs) order by (value->>'md')::int, value->>'grp' nulls first, (value->>'pair')::int loop
    if start_d is not null then
      if (f->>'md')::int <> cur_md or s >= per_day then
        -- next match day
        loop d := d + 1; exit when extract(isodow from d)::int = any(days); end loop;
        s := 0; cur_md := (f->>'md')::int;
      end if;
      first_d := coalesce(first_d, d); last_d := d;
    end if;
    out_rows := out_rows || jsonb_build_array(jsonb_build_object(
      'round', (f->>'md')::int, 'group', f->>'grp',
      'home_id', f->>'home', 'away_id', f->>'away', 'home', team_names->>(f->>'home'), 'away', team_names->>(f->>'away'),
      'date', d, 'time', case when start_d is not null and cardinality(times) > 0 then times[(s / nv) % nt + 1] end,
      'venue', case when cardinality(venues) > 0 then venues[s % nv + 1] end));
    s := s + 1;
  end loop;

  select count(*), count(*) filter (where not (lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', 'not started', '') and m.home_score is null and m.away_score is null))
    into existing, started from public.matches m where m.tournament_id = p_tournament;

  if not p_commit then
    return jsonb_build_object('preview', true, 'teams', cardinality(team_ids), 'format', fmt, 'legs', legs,
      'groups', (select jsonb_agg(jsonb_build_object('name', gg->>'name', 'teams', (select jsonb_agg(team_names->>x) from jsonb_array_elements_text(gg->'ids') x))) from jsonb_array_elements(grps) gg),
      'rounds', (select max((x->>'round')::int) from jsonb_array_elements(out_rows) x),
      'fixtures_count', jsonb_array_length(out_rows), 'first_date', first_d, 'last_date', last_d,
      'existing', existing, 'started', started, 'fixtures', out_rows);
  end if;

  -- Commit
  if existing > 0 and not replace_unplayed then
    raise exception 'This tournament already has % fixture(s). Tick "Replace fixtures that have not started" to rebuild them.', existing;
  end if;
  if existing > 0 then
    if started > 0 then raise exception '% match(es) have already started or finished. Fixtures can only be rebuilt before any match is played.', started; end if;
    if exists (select 1 from public.match_events e join public.matches m on m.id = e.match_id where m.tournament_id = p_tournament) then
      raise exception 'Some fixtures already have match events recorded. Remove them first.';
    end if;
    delete from public.matches m where m.tournament_id = p_tournament;
  end if;

  v_stage_type := case when fmt = 'league' then 'league' else 'group' end;
  v_stage_name := case when fmt = 'league' then 'League' else 'Group Stage' end;
  select ts.id into stage_id from public.tournament_stages ts where ts.tournament_id = p_tournament and lower(coalesce(ts.stage_type, '')) = v_stage_type order by ts.stage_order nulls last, ts.created_at limit 1;
  if stage_id is null then
    insert into public.tournament_stages (tournament_id, competition_id, season_id, stage_name, stage_type, stage_order, status, created_by)
    values (p_tournament, t.competition_id, t.season_id, v_stage_name, v_stage_type, 1, 'Active', auth.uid()) returning id into stage_id;
  end if;

  if fmt = 'groups' and draw <> 'existing' then
    delete from public.group_teams where tournament_id = p_tournament;
    delete from public.tournament_groups where tournament_id = p_tournament;
    for gi in 0..jsonb_array_length(grps) - 1 loop
      g := grps->gi;
      with ng as (insert into public.tournament_groups (tournament_id, stage_id, group_name, group_order) values (p_tournament, stage_id, g->>'name', gi + 1) returning id)
      insert into public.group_teams (group_id, tournament_id, team_id, team_name, seed_number)
      select ng.id, p_tournament, x.v, team_names->>x.v, x.k from ng, jsonb_array_elements_text(g->'ids') with ordinality x(v, k);
    end loop;
  end if;

  insert into public.matches (tournament_id, competition_id, season_id, stage_id, home_team_id, away_team_id, home_team_name, away_team_name,
                              status, stage, stage_type, group_name, round_number, round_name, matchweek, match_date, match_time, venue, created_by)
  select p_tournament, t.competition_id, t.season_id, stage_id, x->>'home_id', x->>'away_id', x->>'home', x->>'away',
         'Scheduled', case when fmt = 'league' then 'league' else 'Group Stage' end, v_stage_type, x->>'group',
         (x->>'round')::int, 'Round ' || (x->>'round'), (x->>'round')::int, nullif(x->>'date', '')::date, x->>'time', x->>'venue', auth.uid()
  from jsonb_array_elements(out_rows) x;
  get diagnostics n_ins = row_count;

  return jsonb_build_object('saved', true, 'fixtures_count', n_ins, 'rounds', (select max((x->>'round')::int) from jsonb_array_elements(out_rows) x),
    'first_date', first_d, 'last_date', last_d, 'replaced', existing);
end $$;
grant execute on function public.skor_generate_fixtures(text, jsonb, boolean) to authenticated;
revoke execute on function public.skor_generate_fixtures(text, jsonb, boolean) from anon, public;
revoke execute on function private.rr_pairs(text[]) from public, anon, authenticated;
