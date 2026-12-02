-- 3x3 basketball (FIBA 3x3): one 10-minute period, first to 21 wins (auto full time), overtime won by the first team
-- to score 2 points, shots inside the arc 1 point, beyond the arc 2, free throw 1; team fouls: 7th foul onwards = penalty.
-- Same stat console and box score as basketball; 3 on court, squad of 4.

create or replace function private.bb_is3x3(p_match public.matches) returns boolean
language sql stable security definer set search_path to '' as $$
  select lower(coalesce(nullif(p_match.sport, ''), (select t.sport from public.tournaments t where t.id = p_match.tournament_id), '')) in ('basketball 3x3', '3x3 basketball', 'basketball3x3')
$$;

-- 3x3: ends the game at 21 in regulation, or when a team has scored 2 points in overtime.
create or replace function private.bb_3x3_autofinish(p_match_id text) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches; q int; ot_h int; ot_a int;
begin
  select * into m from public.matches where id = p_match_id;
  if not private.bb_is3x3(m) or lower(coalesce(m.status, '')) = 'completed' then return; end if;
  select coalesce(current_quarter, 1) into q from public.basketball_matches where match_id = p_match_id;
  if q <= 1 then
    if greatest(coalesce(m.home_score, 0), coalesce(m.away_score, 0)) < 21 then return; end if;
  else
    select coalesce(sum(points) filter (where team_id = m.home_team_id), 0), coalesce(sum(points) filter (where team_id = m.away_team_id), 0)
      into ot_h, ot_a from public.basketball_events where match_id = p_match_id and quarter >= 2 and points > 0;
    if greatest(ot_h, ot_a) < 2 then return; end if;
  end if;
  update public.basketball_matches set clock_running = false, clock_started_at = null, match_status = 'Completed', updated_at = now() where match_id = p_match_id;
  update public.matches set status = 'Completed', match_period = 'FULL_TIME', actual_full_time_at = coalesce(actual_full_time_at, now()), updated_at = now() where id = p_match_id;
end $$;


create or replace function private.bb_guard(p_match_id text) returns public.matches
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches; sport text;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not (coalesce(public.is_admin(), false) or private.can_manage_tournament(m.tournament_id)) then raise exception 'Only the organiser or a match official can score this match' using errcode = '42501'; end if;
  if m.waug_event_id is not null then raise exception 'This is a Games fixture: record it through Games operations'; end if;
  sport := lower(coalesce(nullif(m.sport, ''), (select t.sport from public.tournaments t where t.id = m.tournament_id), ''));
  if sport not in ('basketball', 'basketball 3x3', '3x3 basketball', 'basketball3x3') then raise exception 'This is not a basketball match'; end if;
  return m;
end $$;

create or replace function private.bb_recompute(p_match_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; q int; nq int; units jsonb := '[]'::jsonb; i int; hq int; aq int; ht int := 0; at int := 0;
begin
  select * into m from public.matches where id = p_match_id;
  select coalesce(current_quarter, 1), coalesce(num_quarters, case when private.bb_is3x3(m) then 1 else 4 end) into q, nq from public.basketball_matches where match_id = p_match_id;
  nq := coalesce(nq, case when private.bb_is3x3(m) then 1 else 4 end);
  q := greatest(coalesce(q, 1), coalesce((select max(quarter) from public.basketball_events where match_id = p_match_id and points > 0), 1));
  for i in 1..q loop
    select coalesce(sum(points) filter (where team_id = m.home_team_id), 0), coalesce(sum(points) filter (where team_id = m.away_team_id), 0)
      into hq, aq from public.basketball_events where match_id = p_match_id and quarter = i and points > 0;
    ht := ht + hq; at := at + aq;
    units := units || jsonb_build_object('unit_type', case when i <= nq then case when nq = 1 then 'period' else 'quarter' end else 'overtime' end, 'unit_number', i,
      'home_score', hq, 'away_score', aq, 'status', case when i < q or lower(coalesce(m.status, '')) = 'completed' then 'completed' else 'in_progress' end);
  end loop;
  update public.matches set home_score = ht, away_score = at, games_score_units = units,
    status = case when lower(coalesce(status, '')) = 'completed' then status else 'Live' end,
    match_period = case when lower(coalesce(status, '')) = 'completed' then match_period else 'IN_PLAY' end,
    actual_kickoff_at = coalesce(actual_kickoff_at, now()), updated_at = now()
  where id = p_match_id;
  return jsonb_build_object('home', ht, 'away', at, 'quarter', q, 'units', units);
end $$;

create or replace function public.skor_bb_score(p_match_id text, p_side text, p_points int, p_player_id text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare st jsonb; m public.matches; q int; team text; tname text; pname text; pid text; x3 boolean;
begin
  m := private.bb_guard(p_match_id);
  if lower(coalesce(m.status, '')) = 'completed' then raise exception 'Full time was called. Reopen the match to add points.'; end if;
  if p_side not in ('home', 'away') then raise exception 'Choose the team'; end if;
  x3 := private.bb_is3x3(m);
  if x3 and p_points not in (1, 2) then raise exception 'In 3x3 a basket is 1 or 2 points'; end if;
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
          case when x3 then case p_points when 1 then 'two_point_made' else 'three_point_made' end else case p_points when 1 then 'free_throw_made' when 2 then 'two_point_made' else 'three_point_made' end end, p_points, auth.uid());
  perform private.bb_player_stat(m, pid, team, p_points, 1);
  st := private.bb_recompute(m.id);
  perform private.bb_3x3_autofinish(m.id);
  return st;
end $$;

create or replace function public.skor_bb_period(p_match_id text, p_action text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; q int; nq int; st jsonb;
begin
  m := private.bb_guard(p_match_id);
  q := private.bb_quarter(m);
  select coalesce(num_quarters, case when private.bb_is3x3(m) then 1 else 4 end) into nq from public.basketball_matches where match_id = m.id;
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
    if q < nq then raise exception 'Play all % periods before full time', nq; end if;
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

create or replace function public.skor_bbx_record(p_match_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; q int; t text := lower(coalesce(p ->> 'type', '')); side text := lower(coalesce(p ->> 'side', ''));
  team text; opp text; pid text := nullif(p ->> 'player_id', ''); aid text := nullif(p ->> 'assist_id', ''); oid_ text := nullif(p ->> 'opp_id', '');
  pin text := nullif(p ->> 'in_id', ''); pout text := nullif(p ->> 'out_id', ''); made boolean; pts int := 0; nseq bigint; cid uuid; existing text; clk int;
  tg text[];
begin
  m := private.bb_guard(p_match_id);
  if lower(coalesce(m.status, '')) = 'completed' then raise exception 'Full time was called. Reopen the match to add actions.'; end if;
  if side not in ('home', 'away') then raise exception 'Choose the team'; end if;
  if t not in ('shot_2', 'shot_3', 'ft', 'reb_off', 'reb_def', 'steal', 'block', 'turnover', 'foul', 'sub', 'timeout') then raise exception 'Unknown action %', t; end if;
  cid := nullif(p ->> 'client_id', '')::uuid;
  if cid is not null then
    select id into existing from public.basketball_events where match_id = m.id and client_id = cid;
    if existing is not null then return public.skor_bbx_feed(m.id); end if;
  end if;
  team := case when side = 'home' then m.home_team_id else m.away_team_id end;
  opp := case when side = 'home' then m.away_team_id else m.home_team_id end;
  if pid is not null and not exists (select 1 from public.tournament_players where id = pid and team_id = team) then raise exception 'That player is not in this team''s squad'; end if;
  if aid is not null and not exists (select 1 from public.tournament_players where id = aid and team_id = team) then raise exception 'The assist must be by a team-mate'; end if;
  if aid is not null and aid = pid then raise exception 'A player cannot assist their own basket'; end if;
  if oid_ is not null and not exists (select 1 from public.tournament_players where id = oid_ and team_id = opp) then raise exception 'The other player must be from the opponent'; end if;
  if t in ('shot_2', 'shot_3', 'ft') then
    made := coalesce((p ->> 'made')::boolean, false);
    pts := case when not made then 0 when t = 'shot_2' then case when private.bb_is3x3(m) then 1 else 2 end when t = 'shot_3' then case when private.bb_is3x3(m) then 2 else 3 end else 1 end;
    if not made then aid := null; end if;
    if pid is null then raise exception 'Choose the shooter'; end if;
  elsif t in ('steal', 'block', 'foul') and pid is null and coalesce(p ->> 'foul_type', '') not in ('technical_bench', 'technical_coach') then
    raise exception 'Choose the player';
  elsif t = 'sub' then
    if pin is null or pout is null then raise exception 'Choose the player coming in and the player going out'; end if;
    if not exists (select 1 from public.tournament_players where id = pin and team_id = team) or not exists (select 1 from public.tournament_players where id = pout and team_id = team) then
      raise exception 'Both players must be in this team''s squad';
    end if;
  end if;
  tg := array(select distinct x from jsonb_array_elements_text(coalesce(p -> 'tags', '[]'::jsonb)) x where x in ('fast_break', 'second_chance', 'from_turnover', 'paint', 'and_one'));
  q := private.bb_quarter(m);
  select coalesce(nullif(p ->> 'clock', '')::int, private.bbx_clock_now(bm)) into clk from public.basketball_matches bm where bm.match_id = m.id;
  select coalesce(max(seq), 0) + 1 into nseq from public.basketball_events where match_id = m.id;
  insert into public.basketball_events (id, match_id, tournament_id, competition_id, season_id, team_id, team_name, player_id, player_name,
    quarter, game_clock_time, event_type, points, assisting_player_id, assisting_player_name, opposing_player_id, opposing_player_name, foul_type,
    seq, clock_seconds, made, shot_x, shot_y, shot_zone, tags, player_in_id, player_out_id, client_id, created_by)
  values (gen_random_uuid()::text, m.id, m.tournament_id, m.competition_id, m.season_id, team,
    case when side = 'home' then m.home_team_name else m.away_team_name end,
    coalesce(pid, pin), (select display_name from public.tournament_players where id = coalesce(pid, pin)),
    q, case when clk is null then null else lpad((clk / 60)::text, 2, '0') || ':' || lpad((clk % 60)::text, 2, '0') end, t, pts,
    aid, (select display_name from public.tournament_players where id = aid), oid_, (select display_name from public.tournament_players where id = oid_),
    case when t = 'foul' then coalesce(nullif(p ->> 'foul_type', ''), 'personal') end,
    nseq, clk, made, nullif(p ->> 'x', '')::numeric, nullif(p ->> 'y', '')::numeric, nullif(p ->> 'zone', ''), tg, pin, pout, cid, auth.uid());
  perform private.bbx_rebuild_stats(m.id);
  perform private.bb_recompute(m.id);
  perform private.bb_3x3_autofinish(m.id);
  return public.skor_bbx_feed(m.id);
end $$;

create or replace function public.skor_bbx_feed(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'status', m.status, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'home_team_name', m.home_team_name, 'away_team_name', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score,
      'tournament_id', m.tournament_id, 'venue', m.venue, 'match_date', m.match_date, 'match_time', m.match_time,
      'sport', coalesce(nullif(m.sport, ''), (select t2.sport from public.tournaments t2 where t2.id = m.tournament_id)), 'started_at', m.actual_kickoff_at, 'finished_at', m.actual_full_time_at, 'round', m.round_name),
    'competition', (select jsonb_build_object('name', t.name, 'logo_url', t.logo_url) from public.tournaments t where t.id = m.tournament_id),
    'info', coalesce(bm.game_info, '{}'::jsonb),
    'config', jsonb_build_object('quarters', coalesce(bm.num_quarters, 4), 'quarter_minutes', coalesce(bm.quarter_length_minutes, 10),
      'ot_minutes', coalesce(bm.overtime_length_minutes, 5), 'fouls_to_bonus', coalesce(bm.fouls_to_bonus, 5), 'started', bm.console_started_at is not null),
    'clock', jsonb_build_object('period', coalesce(bm.current_quarter, 1), 'seconds', case when bm.id is null then null else private.bbx_clock_now(bm) end,
      'running', coalesce(bm.clock_running, false), 'server_now', now()),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'seq', e.seq, 'type', e.event_type, 'team_id', e.team_id,
        'player_id', e.player_id, 'period', e.quarter, 'clock', e.clock_seconds, 'made', e.made, 'points', e.points,
        'x', e.shot_x, 'y', e.shot_y, 'zone', e.shot_zone, 'tags', e.tags, 'assist_id', e.assisting_player_id,
        'opp_id', e.opposing_player_id, 'foul_type', e.foul_type, 'in_id', e.player_in_id, 'out_id', e.player_out_id,
        'meta', e.meta, 'at', e.created_at) order by coalesce(e.seq, 0), e.created_at)
      from public.basketball_events e where e.match_id = m.id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'shirt', tp.jersey_number,
        'team_id', tp.team_id, 'position', tp.position) order by tp.jersey_number nulls last, tp.display_name)
      from public.tournament_players tp where tp.team_id in (m.home_team_id, m.away_team_id)
        and lower(coalesce(tp.status, '')) not in ('withdrawn', 'rejected', 'released')), '[]'::jsonb))
  from public.matches m left join public.basketball_matches bm on bm.match_id = m.id
  where m.id = p_match_id
$$;


-- 3x3 in the competition wizard (catalog entry already exists): 3 on court handled by private.lineup_rules_for_sport.

