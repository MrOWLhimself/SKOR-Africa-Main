-- Basketball live scoring, team first (like a football goal): +1 / +2 / +3 for a team as baskets are made.
-- The player is optional; when given, that player's box score is updated too.
-- Score by quarter is rebuilt from the baskets; the organiser moves the quarter on and calls full time.
-- Uses the existing basketball_events / basketball_matches / basketball_player_stats tables.

create or replace function private.bb_guard(p_match_id text) returns public.matches
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches; sport text;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not (coalesce(public.is_admin(), false) or private.can_manage_tournament(m.tournament_id)) then raise exception 'Only the organiser or a match official can score this match' using errcode = '42501'; end if;
  if m.waug_event_id is not null then raise exception 'This is a Games fixture: record it through Games operations'; end if;
  sport := lower(coalesce(nullif(m.sport, ''), (select t.sport from public.tournaments t where t.id = m.tournament_id), ''));
  if sport <> 'basketball' then raise exception 'This is not a basketball match'; end if;
  return m;
end $$;

-- Current quarter for the match (creates the game-state row on first use).
create or replace function private.bb_quarter(p_match public.matches) returns int
language plpgsql security definer set search_path to '' as $$
declare q int;
begin
  select current_quarter into q from public.basketball_matches where match_id = p_match.id;
  if not found then
    insert into public.basketball_matches (id, match_id, tournament_id, current_quarter, match_status, num_quarters)
    values (gen_random_uuid()::text, p_match.id, p_match.tournament_id, 1, 'Live', 4);
    q := 1;
  end if;
  return coalesce(q, 1);
end $$;

-- Rebuilds match score and score-by-quarter from the baskets.
create or replace function private.bb_recompute(p_match_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; q int; units jsonb := '[]'::jsonb; i int; hq int; aq int; ht int := 0; at int := 0;
begin
  select * into m from public.matches where id = p_match_id;
  select coalesce(current_quarter, 1) into q from public.basketball_matches where match_id = p_match_id;
  q := greatest(coalesce(q, 1), coalesce((select max(quarter) from public.basketball_events where match_id = p_match_id and points > 0), 1));
  for i in 1..q loop
    select coalesce(sum(points) filter (where team_id = m.home_team_id), 0), coalesce(sum(points) filter (where team_id = m.away_team_id), 0)
      into hq, aq from public.basketball_events where match_id = p_match_id and quarter = i and points > 0;
    ht := ht + hq; at := at + aq;
    units := units || jsonb_build_object('unit_type', case when i <= 4 then 'quarter' else 'overtime' end, 'unit_number', i,
      'home_score', hq, 'away_score', aq, 'status', case when i < q or lower(coalesce(m.status, '')) = 'completed' then 'completed' else 'in_progress' end);
  end loop;
  update public.matches set home_score = ht, away_score = at, games_score_units = units,
    status = case when lower(coalesce(status, '')) = 'completed' then status else 'Live' end,
    match_period = case when lower(coalesce(status, '')) = 'completed' then match_period else 'IN_PLAY' end,
    actual_kickoff_at = coalesce(actual_kickoff_at, now()), updated_at = now()
  where id = p_match_id;
  return jsonb_build_object('home', ht, 'away', at, 'quarter', q, 'units', units);
end $$;

create or replace function private.bb_player_stat(p_match public.matches, p_player text, p_team text, p_points int, p_sign int) returns void
language plpgsql security definer set search_path to '' as $$
declare tp record;
begin
  if p_player is null then return; end if;
  select id, display_name, jersey_number into tp from public.tournament_players where id = p_player;
  if not exists (select 1 from public.basketball_player_stats where match_id = p_match.id and player_id = p_player) then
    if p_sign < 0 then return; end if;
    insert into public.basketball_player_stats (id, match_id, tournament_id, player_id, player_name, team_id, team_name, jersey_number,
      points, fgm, fga, two_pm, two_pa, three_pm, three_pa, ftm, fta)
    values (gen_random_uuid()::text, p_match.id, p_match.tournament_id, p_player, tp.display_name, p_team,
      case when p_team = p_match.home_team_id then p_match.home_team_name else p_match.away_team_name end, tp.jersey_number, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  end if;
  update public.basketball_player_stats set
    points = greatest(0, coalesce(points, 0) + p_sign * p_points),
    fgm = greatest(0, coalesce(fgm, 0) + p_sign * (p_points >= 2)::int), fga = greatest(0, coalesce(fga, 0) + p_sign * (p_points >= 2)::int),
    two_pm = greatest(0, coalesce(two_pm, 0) + p_sign * (p_points = 2)::int), two_pa = greatest(0, coalesce(two_pa, 0) + p_sign * (p_points = 2)::int),
    three_pm = greatest(0, coalesce(three_pm, 0) + p_sign * (p_points = 3)::int), three_pa = greatest(0, coalesce(three_pa, 0) + p_sign * (p_points = 3)::int),
    ftm = greatest(0, coalesce(ftm, 0) + p_sign * (p_points = 1)::int), fta = greatest(0, coalesce(fta, 0) + p_sign * (p_points = 1)::int),
    updated_at = now()
  where match_id = p_match.id and player_id = p_player;
end $$;

-- A made basket: p_side 'home' | 'away', p_points 1 (free throw), 2 or 3. Player optional.
create or replace function public.skor_bb_score(p_match_id text, p_side text, p_points int, p_player_id text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.matches; q int; team text; tname text; pname text; pid text;
begin
  m := private.bb_guard(p_match_id);
  if lower(coalesce(m.status, '')) = 'completed' then raise exception 'Full time was called. Reopen the match to add points.'; end if;
  if p_side not in ('home', 'away') then raise exception 'Choose the team'; end if;
  if p_points not in (1, 2, 3) then raise exception 'Points must be 1, 2 or 3'; end if;
  team := case when p_side = 'home' then m.home_team_id else m.away_team_id end;
  tname := case when p_side = 'home' then m.home_team_name else m.away_team_name end;
  if nullif(p_player_id, '') is not null then
    select id, display_name into pid, pname from public.tournament_players where id = p_player_id and team_id = team;
    if pid is null then raise exception 'That player is not in this team''s squad'; end if;
  end if;
  q := private.bb_quarter(m);
  insert into public.basketball_events (id, match_id, tournament_id, competition_id, season_id, team_id, team_name, player_id, player_name, quarter, event_type, points, created_by)
  values (gen_random_uuid()::text, m.id, m.tournament_id, m.competition_id, m.season_id, team, tname, pid, pname, q,
          case p_points when 1 then 'free_throw_made' when 2 then 'two_point_made' else 'three_point_made' end, p_points, auth.uid());
  perform private.bb_player_stat(m, pid, team, p_points, 1);
  return private.bb_recompute(m.id);
end $$;

-- Removes the last made basket (any team).
create or replace function public.skor_bb_undo(p_match_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; e public.basketball_events;
begin
  m := private.bb_guard(p_match_id);
  if lower(coalesce(m.status, '')) = 'completed' then raise exception 'Full time was called. Reopen the match first.'; end if;
  select * into e from public.basketball_events where match_id = m.id and points > 0 order by created_at desc, id desc limit 1;
  if e.id is null then raise exception 'Nothing to undo'; end if;
  delete from public.basketball_events where id = e.id;
  perform private.bb_player_stat(m, e.player_id, e.team_id, e.points, -1);
  return private.bb_recompute(m.id);
end $$;

-- Quarter control: 'next' (next quarter / overtime), 'prev', 'full_time', 'reopen'.
create or replace function public.skor_bb_period(p_match_id text, p_action text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; q int; st jsonb;
begin
  m := private.bb_guard(p_match_id);
  q := private.bb_quarter(m);
  if p_action = 'next' then
    if lower(coalesce(m.status, '')) = 'completed' then raise exception 'Full time was called'; end if;
    if q >= 10 then raise exception 'Too many periods'; end if;
    update public.basketball_matches set current_quarter = q + 1, home_team_fouls_this_quarter = 0, away_team_fouls_this_quarter = 0, updated_at = now() where match_id = m.id;
  elsif p_action = 'prev' then
    if q <= 1 then raise exception 'Already in the first quarter'; end if;
    if exists (select 1 from public.basketball_events where match_id = m.id and quarter = q and points > 0) then raise exception 'Points were scored in this quarter: undo them first'; end if;
    update public.basketball_matches set current_quarter = q - 1, updated_at = now() where match_id = m.id;
  elsif p_action = 'full_time' then
    st := private.bb_recompute(m.id);
    if q < 4 then raise exception 'Play all 4 quarters before full time'; end if;
    if (st ->> 'home')::int = (st ->> 'away')::int then raise exception 'Scores are level: go to overtime (Next period)'; end if;
    update public.matches set status = 'Completed', match_period = 'FULL_TIME', actual_full_time_at = coalesce(actual_full_time_at, now()), updated_at = now() where id = m.id;
    update public.basketball_matches set match_status = 'Completed', updated_at = now() where match_id = m.id;
  elsif p_action = 'reopen' then
    update public.matches set status = 'Live', match_period = 'IN_PLAY', actual_full_time_at = null, updated_at = now() where id = m.id;
    update public.basketball_matches set match_status = 'Live', updated_at = now() where match_id = m.id;
  else
    raise exception 'Unknown action';
  end if;
  return private.bb_recompute(m.id) || jsonb_build_object('status', (select status from public.matches where id = m.id));
end $$;

-- Public live state: score, quarter, score by quarter, last baskets.
create or replace function public.skor_bb_state(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('home', m.home_score, 'away', m.away_score, 'status', m.status,
    'quarter', coalesce(bm.current_quarter, 1), 'units', coalesce(m.games_score_units, '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'side', case when e.team_id = m.home_team_id then 'home' else 'away' end,
        'points', e.points, 'quarter', e.quarter, 'player', e.player_name, 'at', e.created_at) order by e.created_at desc)
      from (select * from public.basketball_events where match_id = m.id and points > 0 order by created_at desc limit 15) e), '[]'::jsonb))
  from public.matches m left join public.basketball_matches bm on bm.match_id = m.id
  where m.id = p_match_id
$$;

create or replace function public.skor_can_score_match(p_match_id text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (select 1 from public.matches m where m.id = p_match_id and m.waug_event_id is null
    and (coalesce(public.is_admin(), false) or private.can_manage_tournament(m.tournament_id)))
$$;

revoke all on function public.skor_bb_score(text, text, int, text) from public, anon;
revoke all on function public.skor_bb_undo(text) from public, anon;
revoke all on function public.skor_bb_period(text, text) from public, anon;
grant execute on function public.skor_bb_score(text, text, int, text) to authenticated;
grant execute on function public.skor_bb_undo(text) to authenticated;
grant execute on function public.skor_bb_period(text, text) to authenticated;
grant execute on function public.skor_bb_state(text) to anon, authenticated;
grant execute on function public.skor_can_score_match(text) to anon, authenticated;
