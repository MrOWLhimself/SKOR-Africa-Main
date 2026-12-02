-- Basketball stat console (Match Desk, advanced mode): FIBA-style box score from a full event log.
-- Every action is one row in basketball_events (made/missed shots with location and tags, rebounds, assists,
-- steals, blocks, turnovers, fouls, substitutions, starting lineups). Counting stats, team score and score by
-- quarter are rebuilt from the log on each change. Minutes and +/- come from replaying the log with the game clock
-- (done in the app, saved with skor_bbx_save_minutes). Requires 20261118190000_basketball_live_scoring.sql.

alter table public.basketball_events
  add column if not exists seq bigint,
  add column if not exists clock_seconds int,
  add column if not exists made boolean,
  add column if not exists shot_x numeric,
  add column if not exists shot_y numeric,
  add column if not exists shot_zone text,
  add column if not exists tags text[] not null default '{}',
  add column if not exists player_in_id text,
  add column if not exists player_out_id text,
  add column if not exists meta jsonb not null default '{}'::jsonb,
  add column if not exists client_id uuid;
create unique index if not exists basketball_events_client_id on public.basketball_events (match_id, client_id) where client_id is not null;
create index if not exists basketball_events_match_seq on public.basketball_events (match_id, seq);

alter table public.basketball_matches
  add column if not exists clock_running boolean not null default false,
  add column if not exists clock_started_at timestamptz,
  add column if not exists console_started_at timestamptz;

-- Clock seconds left right now (the stored value minus the time it has been running).
create or replace function private.bbx_clock_now(bm public.basketball_matches) returns int
language sql stable set search_path to '' as $$
  select greatest(0, coalesce(bm.game_clock_seconds, 0) - case when bm.clock_running and bm.clock_started_at is not null
    then floor(extract(epoch from (now() - bm.clock_started_at)))::int else 0 end)
$$;

-- Rebuilds every player's counting stats from the log (both quick-scoring and console rows).
-- Minutes, +/-, starters and DNP are kept (written by skor_bbx_save_minutes).
create or replace function private.bbx_rebuild_stats(p_match_id text) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match_id;
  with ev as (
    select e.*, case
      when e.event_type in ('two_point_made', 'three_point_made', 'free_throw_made') then true
      else e.made end as is_made,
      case
        when e.event_type in ('two_point_made', 'shot_2') then '2'
        when e.event_type in ('three_point_made', 'shot_3') then '3'
        when e.event_type in ('free_throw_made', 'ft') then 'ft' else null end as shot
    from public.basketball_events e where e.match_id = p_match_id
  ), ids as (
    select player_id pid, team_id from ev where player_id is not null
    union select assisting_player_id, team_id from ev where assisting_player_id is not null
    union select opposing_player_id, case when team_id = m.home_team_id then m.away_team_id else m.home_team_id end from ev where opposing_player_id is not null
    union select player_in_id, team_id from ev where player_in_id is not null
    union select player_out_id, team_id from ev where player_out_id is not null
    union select jsonb_array_elements_text(meta -> 'on'), team_id from ev where event_type = 'lineup'
  ), agg as (
    select i.pid, max(i.team_id) team_id,
      coalesce(sum(case when ev.player_id = i.pid and ev.is_made then ev.points end), 0)::int pts,
      count(*) filter (where ev.player_id = i.pid and ev.shot in ('2', '3') and ev.is_made)::int fgm,
      count(*) filter (where ev.player_id = i.pid and ev.shot in ('2', '3'))::int fga,
      count(*) filter (where ev.player_id = i.pid and ev.shot = '2' and ev.is_made)::int p2m,
      count(*) filter (where ev.player_id = i.pid and ev.shot = '2')::int p2a,
      count(*) filter (where ev.player_id = i.pid and ev.shot = '3' and ev.is_made)::int p3m,
      count(*) filter (where ev.player_id = i.pid and ev.shot = '3')::int p3a,
      count(*) filter (where ev.player_id = i.pid and ev.shot = 'ft' and ev.is_made)::int ftm,
      count(*) filter (where ev.player_id = i.pid and ev.shot = 'ft')::int fta,
      count(*) filter (where ev.player_id = i.pid and ev.event_type = 'reb_off')::int oreb,
      count(*) filter (where ev.player_id = i.pid and ev.event_type = 'reb_def')::int dreb,
      count(*) filter (where ev.assisting_player_id = i.pid and ev.is_made)::int ast,
      count(*) filter (where ev.player_id = i.pid and ev.event_type = 'steal')::int stl,
      count(*) filter (where ev.player_id = i.pid and ev.event_type = 'block')::int blk,
      count(*) filter (where (ev.player_id = i.pid and ev.event_type = 'turnover') or (ev.opposing_player_id = i.pid and ev.event_type = 'steal'))::int tov,
      count(*) filter (where ev.player_id = i.pid and ev.event_type = 'foul' and coalesce(ev.foul_type, 'personal') not in ('technical_bench', 'technical_coach'))::int pf,
      count(*) filter (where ev.opposing_player_id = i.pid and ev.event_type = 'foul')::int fd,
      bool_or(ev.event_type = 'lineup' and (ev.meta -> 'on') ? i.pid and coalesce((ev.meta ->> 'starting')::boolean, false)) starter
    from ids i cross join ev
    where i.pid is not null
    group by i.pid
  )
  insert into public.basketball_player_stats as s (id, match_id, tournament_id, player_id, player_name, team_id, team_name, jersey_number,
    points, fgm, fga, two_pm, two_pa, three_pm, three_pa, ftm, fta, oreb, dreb, reb, ast, stl, blk, turnovers, pf, fouls_drawn,
    fouled_out, is_starter, did_not_play, source_stats, updated_at)
  select gen_random_uuid()::text, p_match_id, m.tournament_id, a.pid, tp.display_name, a.team_id,
    case when a.team_id = m.home_team_id then m.home_team_name else m.away_team_name end, tp.jersey_number,
    a.pts, a.fgm, a.fga, a.p2m, a.p2a, a.p3m, a.p3a, a.ftm, a.fta, a.oreb, a.dreb, a.oreb + a.dreb, a.ast, a.stl, a.blk, a.tov, a.pf, a.fd,
    a.pf >= 5, coalesce(a.starter, false), false, jsonb_build_object('source', 'skor_stat_console'), now()
  from agg a left join public.tournament_players tp on tp.id = a.pid
  on conflict (match_id, player_id) do update set
    points = excluded.points, fgm = excluded.fgm, fga = excluded.fga, two_pm = excluded.two_pm, two_pa = excluded.two_pa,
    three_pm = excluded.three_pm, three_pa = excluded.three_pa, ftm = excluded.ftm, fta = excluded.fta,
    oreb = excluded.oreb, dreb = excluded.dreb, reb = excluded.reb, ast = excluded.ast, stl = excluded.stl, blk = excluded.blk,
    turnovers = excluded.turnovers, pf = excluded.pf, fouls_drawn = excluded.fouls_drawn, fouled_out = excluded.fouled_out,
    is_starter = excluded.is_starter or s.is_starter, did_not_play = false,
    player_name = coalesce(excluded.player_name, s.player_name), jersey_number = coalesce(excluded.jersey_number, s.jersey_number),
    updated_at = now();

  -- Players whose every event was undone: zero them (rows written by this console only).
  update public.basketball_player_stats s set points = 0, fgm = 0, fga = 0, two_pm = 0, two_pa = 0, three_pm = 0, three_pa = 0, ftm = 0, fta = 0,
    oreb = 0, dreb = 0, reb = 0, ast = 0, stl = 0, blk = 0, turnovers = 0, pf = 0, fouls_drawn = 0, fouled_out = false, updated_at = now()
  where s.match_id = p_match_id and s.source_stats ->> 'source' = 'skor_stat_console'
    and not exists (select 1 from public.basketball_events e where e.match_id = p_match_id
      and s.player_id in (e.player_id, e.assisting_player_id, e.opposing_player_id, e.player_in_id, e.player_out_id));
end $$;

-- The quick +1/+2/+3 scorer now rebuilds the same way (replaces the incremental update from 20261118190000).
create or replace function private.bb_player_stat(p_match public.matches, p_player text, p_team text, p_points int, p_sign int) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform private.bbx_rebuild_stats(p_match.id);
end $$;

-- Console state for the app: config, clock, every event and both squads (public-safe columns only).
create or replace function public.skor_bbx_feed(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'status', m.status, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'home_team_name', m.home_team_name, 'away_team_name', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score,
      'tournament_id', m.tournament_id, 'venue', m.venue, 'match_date', m.match_date, 'match_time', m.match_time),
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

-- Setup / lineup: game format and the five on court for one or both teams (at the start or at any break).
create or replace function public.skor_bbx_setup(p_match_id text, p_config jsonb default '{}'::jsonb,
  p_home_five text[] default null, p_away_five text[] default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; q int; secs int; first_time boolean; side text; five text[]; team text; nseq bigint;
begin
  m := private.bb_guard(p_match_id);
  if lower(coalesce(m.status, '')) = 'completed' then raise exception 'Full time was called. Reopen the match first.'; end if;
  q := private.bb_quarter(m);
  select console_started_at is null into first_time from public.basketball_matches where match_id = m.id;
  update public.basketball_matches set
    num_quarters = coalesce(nullif(p_config ->> 'quarters', '')::int, num_quarters, 4),
    quarter_length_minutes = coalesce(nullif(p_config ->> 'quarter_minutes', '')::int, quarter_length_minutes, 10),
    overtime_length_minutes = coalesce(nullif(p_config ->> 'ot_minutes', '')::int, overtime_length_minutes, 5),
    fouls_to_bonus = coalesce(nullif(p_config ->> 'fouls_to_bonus', '')::int, fouls_to_bonus, 5),
    console_started_at = coalesce(console_started_at, now()), updated_at = now()
  where match_id = m.id
  returning quarter_length_minutes * 60 into secs;
  if first_time then
    update public.basketball_matches set game_clock_seconds = secs, clock_running = false, clock_started_at = null where match_id = m.id;
  end if;
  foreach side in array array['home', 'away'] loop
    five := case when side = 'home' then p_home_five else p_away_five end;
    continue when five is null;
    team := case when side = 'home' then m.home_team_id else m.away_team_id end;
    five := array(select distinct x from unnest(five) x where nullif(x, '') is not null);
    if cardinality(five) > 5 then raise exception 'Choose at most five players on court'; end if;
    if exists (select 1 from unnest(five) x where not exists (select 1 from public.tournament_players tp where tp.id = x and tp.team_id = team)) then
      raise exception 'A selected player is not in this team''s squad';
    end if;
    select coalesce(max(seq), 0) + 1 into nseq from public.basketball_events where match_id = m.id;
    insert into public.basketball_events (id, match_id, tournament_id, competition_id, season_id, team_id, team_name, quarter, event_type, points,
      seq, clock_seconds, meta, created_by)
    values (gen_random_uuid()::text, m.id, m.tournament_id, m.competition_id, m.season_id, team,
      case when side = 'home' then m.home_team_name else m.away_team_name end, q, 'lineup', 0, nseq,
      (select private.bbx_clock_now(bm) from public.basketball_matches bm where bm.match_id = m.id),
      jsonb_build_object('on', to_jsonb(five), 'starting', not exists (select 1 from public.basketball_events e where e.match_id = m.id and e.team_id = team and e.event_type = 'lineup')),
      auth.uid());
  end loop;
  perform private.bbx_rebuild_stats(m.id);
  return public.skor_bbx_feed(m.id);
end $$;

-- One action. p: {type, side, player_id, made, clock, x, y, zone, tags[], assist_id, opp_id, foul_type, in_id, out_id, client_id}
-- type: shot_2 | shot_3 | ft | reb_off | reb_def | steal | block | turnover | foul | sub | timeout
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
    pts := case when not made then 0 when t = 'shot_2' then 2 when t = 'shot_3' then 3 else 1 end;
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
  return public.skor_bbx_feed(m.id);
end $$;

-- Remove any action (undo or a wrong line in the log).
create or replace function public.skor_bbx_delete(p_match_id text, p_event_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches;
begin
  m := private.bb_guard(p_match_id);
  if lower(coalesce(m.status, '')) = 'completed' then raise exception 'Full time was called. Reopen the match first.'; end if;
  delete from public.basketball_events where id = p_event_id and match_id = m.id;
  if not found then raise exception 'That action was already removed'; end if;
  perform private.bbx_rebuild_stats(m.id);
  perform private.bb_recompute(m.id);
  return public.skor_bbx_feed(m.id);
end $$;

-- Game clock and periods: start | stop | set (p_seconds) | next (next quarter / overtime) | full_time | reopen
create or replace function public.skor_bbx_clock(p_match_id text, p_action text, p_seconds int default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; bm public.basketball_matches; q int; now_s int;
begin
  m := private.bb_guard(p_match_id);
  q := private.bb_quarter(m);
  select * into bm from public.basketball_matches where match_id = m.id for update;
  now_s := private.bbx_clock_now(bm);
  if p_action = 'start' then
    if lower(coalesce(m.status, '')) = 'completed' then raise exception 'Full time was called'; end if;
    if now_s <= 0 then raise exception 'The period has ended: start the next period'; end if;
    update public.basketball_matches set game_clock_seconds = now_s, clock_running = true, clock_started_at = now(), updated_at = now() where match_id = m.id;
    update public.matches set status = case when lower(coalesce(status, '')) = 'completed' then status else 'Live' end,
      match_period = 'IN_PLAY', actual_kickoff_at = coalesce(actual_kickoff_at, now()), updated_at = now() where id = m.id;
  elsif p_action = 'stop' then
    update public.basketball_matches set game_clock_seconds = now_s, clock_running = false, clock_started_at = null, updated_at = now() where match_id = m.id;
  elsif p_action = 'set' then
    if p_seconds is null or p_seconds < 0 or p_seconds > 3600 then raise exception 'Enter the time left'; end if;
    update public.basketball_matches set game_clock_seconds = p_seconds, clock_started_at = case when clock_running then now() end, updated_at = now() where match_id = m.id;
  elsif p_action = 'next' then
    perform public.skor_bb_period(m.id, 'next');
    update public.basketball_matches set clock_running = false, clock_started_at = null,
      game_clock_seconds = case when q + 1 <= coalesce(num_quarters, 4) then coalesce(quarter_length_minutes, 10) else coalesce(overtime_length_minutes, 5) end * 60,
      updated_at = now() where match_id = m.id;
  elsif p_action = 'full_time' then
    update public.basketball_matches set game_clock_seconds = now_s, clock_running = false, clock_started_at = null, updated_at = now() where match_id = m.id;
    perform public.skor_bb_period(m.id, 'full_time');
  elsif p_action = 'reopen' then
    perform public.skor_bb_period(m.id, 'reopen');
  else
    raise exception 'Unknown clock action';
  end if;
  return public.skor_bbx_feed(m.id);
end $$;

-- Minutes, +/- and DNP from the app's replay of the log. rows: [{player_id, seconds, plus_minus}]
create or replace function public.skor_bbx_save_minutes(p_match_id text, p_rows jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches;
begin
  m := private.bb_guard(p_match_id);
  update public.basketball_player_stats s set
    minutes_seconds = greatest(0, least(7200, (r ->> 'seconds')::int)),
    minutes_played = round(greatest(0, least(7200, (r ->> 'seconds')::int)) / 60.0, 2),
    plus_minus = (r ->> 'plus_minus')::int, updated_at = now()
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
  where s.match_id = m.id and s.player_id = r ->> 'player_id';
end $$;

revoke all on function public.skor_bbx_setup(text, jsonb, text[], text[]) from public, anon;
revoke all on function public.skor_bbx_record(text, jsonb) from public, anon;
revoke all on function public.skor_bbx_delete(text, text) from public, anon;
revoke all on function public.skor_bbx_clock(text, text, int) from public, anon;
revoke all on function public.skor_bbx_save_minutes(text, jsonb) from public, anon;
grant execute on function public.skor_bbx_setup(text, jsonb, text[], text[]) to authenticated;
grant execute on function public.skor_bbx_record(text, jsonb) to authenticated;
grant execute on function public.skor_bbx_delete(text, text) to authenticated;
grant execute on function public.skor_bbx_clock(text, text, int) to authenticated;
grant execute on function public.skor_bbx_save_minutes(text, jsonb) to authenticated;
grant execute on function public.skor_bbx_feed(text) to anon, authenticated;
