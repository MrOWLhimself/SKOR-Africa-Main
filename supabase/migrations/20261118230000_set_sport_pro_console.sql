-- Pro stat console for set and racket sports (volleyball, beach volleyball, tennis, table tennis, badminton, squash).
-- Builds on 20261118180000_point_by_point.sql (rally log + rules replay). Adds:
--  * per rally: serving side and player, the score before the rally (tennis: break point), assist, blockers,
--    tennis serve number (1st / 2nd);
--  * an action log for lineups (volleyball rotation positions + libero), substitutions, timeouts, touches that do
--    not end the rally (reception grade, dig, attack kept in play, set) and sanctions;
--  * report details (game number, referees / umpires, table officials, coaches, captains);
--  * one feed for the console, the public box score and the report;
--  * volleyball player stats saved to volleyball_player_stats (leaders, player pages).

alter table public.sport_points
  add column if not exists server_side text,
  add column if not exists server_player_id text,
  add column if not exists ctx jsonb not null default '{}'::jsonb,
  add column if not exists assist_id text,
  add column if not exists block_ids text[] not null default '{}',
  add column if not exists serve_no smallint,
  add column if not exists client_id uuid;
create unique index if not exists sport_points_client on public.sport_points (match_id, client_id) where client_id is not null;

alter table public.sport_point_sessions add column if not exists info jsonb not null default '{}'::jsonb;

create table if not exists public.sport_point_actions (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  kind text not null check (kind in ('lineup', 'sub', 'libero', 'timeout', 'touch', 'sanction')),
  side text check (side in ('home', 'away')),
  unit_number int,
  player_id text,
  player2_id text,
  meta jsonb not null default '{}'::jsonb,
  client_id uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists sport_point_actions_match on public.sport_point_actions (match_id, created_at);
create unique index if not exists sport_point_actions_client on public.sport_point_actions (match_id, client_id) where client_id is not null;
alter table public.sport_point_actions enable row level security;
drop policy if exists sport_point_actions_read on public.sport_point_actions;
create policy sport_point_actions_read on public.sport_point_actions for select using (true);
grant select on public.sport_point_actions to anon, authenticated;

-- Rally types (adds rotation / other faults for volleyball).
create or replace function private.sport_point_catalog(p_sport text) returns jsonb language sql immutable set search_path to '' as $$
  select case lower(trim(coalesce(p_sport, '')))
    when 'volleyball' then '{"win":["kill","ace","block"],"error":["service_error","attack_error","net_fault","ball_handling","rotation_fault","other_fault"]}'::jsonb
    when 'beach volleyball' then '{"win":["kill","ace","block"],"error":["service_error","attack_error","net_fault","ball_handling","rotation_fault","other_fault"]}'::jsonb
    when 'table tennis' then '{"win":["winner","service_ace"],"error":["unforced_error","service_fault"]}'::jsonb
    when 'badminton' then '{"win":["smash","winner"],"error":["unforced_error","service_fault"]}'::jsonb
    when 'squash' then '{"win":["winner","stroke"],"error":["error","let_conduct"]}'::jsonb
    when 'tennis' then '{"win":["ace","winner"],"error":["double_fault","unforced_error","forced_error"]}'::jsonb
    else null end
$$;

create or replace function private.sp_player_in(p_player text, p_team text) returns boolean
language sql stable security definer set search_path to '' as $$
  select p_player is null or exists (select 1 from public.tournament_players where id = p_player and team_id = p_team)
$$;

-- Volleyball player stats from the logs (match rows rebuilt).
create or replace function private.vb_rebuild_stats(p_match_id text) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match_id;
  if lower(coalesce(m.sport, (select sport from public.sport_point_sessions where match_id = p_match_id), '')) not in ('volleyball', 'beach volleyball') then return; end if;
  delete from public.volleyball_player_stats where match_id = p_match_id;
  with pts as (select * from public.sport_points where match_id = p_match_id),
  acts as (select * from public.sport_point_actions where match_id = p_match_id),
  ids as (
    select player_id pid from pts where player_id is not null
    union select server_player_id from pts where server_player_id is not null
    union select assist_id from pts where assist_id is not null
    union select unnest(block_ids) from pts
    union select player_id from acts where player_id is not null
    union select player2_id from acts where player2_id is not null
    union select jsonb_array_elements_text(meta -> 'positions') from acts where kind = 'lineup'
  ),
  agg as (
    select i.pid,
      (select count(*) from pts where point_type = 'kill' and player_id = i.pid)::int kills,
      (select count(*) from pts where point_type = 'ace' and coalesce(server_player_id, player_id) = i.pid)::int aces,
      (select count(*) from pts where point_type = 'block' and (i.pid = any(block_ids) or (cardinality(block_ids) = 0 and player_id = i.pid)))::int blocks,
      (select count(*) from pts where point_type = 'attack_error' and player_id = i.pid)::int attack_errors,
      (select count(*) from pts where point_type = 'service_error' and coalesce(server_player_id, player_id) = i.pid)::int service_errors,
      (select count(*) from pts where point_type = 'kill' and assist_id = i.pid)::int
        + (select count(*) from acts where kind = 'touch' and meta ->> 'skill' = 'set' and player_id = i.pid)::int assists,
      (select count(*) from acts where kind = 'touch' and meta ->> 'skill' = 'dig' and player_id = i.pid)::int digs,
      (select count(*) from acts where kind = 'touch' and meta ->> 'skill' = 'reception' and player_id = i.pid)::int receptions,
      (select count(*) from acts where kind = 'touch' and meta ->> 'skill' = 'reception' and meta ->> 'grade' = 'error' and player_id = i.pid)::int reception_errors,
      (select count(distinct unit_number) from acts where (kind = 'lineup' and (meta -> 'positions') ? i.pid) or (kind = 'sub' and player_id = i.pid))::int sets_played,
      exists (select 1 from acts where kind = 'lineup' and unit_number = 1 and (meta -> 'positions') ? i.pid) starter
    from ids i where i.pid is not null
  )
  insert into public.volleyball_player_stats (id, match_id, tournament_id, player_id, player_name, team_id, team_name, points, kills, aces, blocks,
    digs, assists, receptions, reception_errors, attack_errors, service_errors, sets_played, is_starter, created_at, updated_at)
  select gen_random_uuid()::text, p_match_id, m.tournament_id, a.pid, coalesce(tp.display_name, 'Player'), tp.team_id,
    case when tp.team_id = m.home_team_id then m.home_team_name else m.away_team_name end,
    a.kills + a.aces + a.blocks, a.kills, a.aces, a.blocks, a.digs, a.assists, a.receptions, a.reception_errors, a.attack_errors, a.service_errors,
    a.sets_played, a.starter, now(), now()
  from agg a join public.tournament_players tp on tp.id = a.pid;
end $$;

-- One rally. p: {by_side, type, player_id, assist_id, block_ids[], serve_no, server_player_id, client_id}
create or replace function public.skor_point_add2(p_match_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; s public.sport_point_sessions; cat jsonb; st jsonb; winner text; seqn int; cur jsonb; srv text; rcv text;
  v_type text := lower(coalesce(nullif(p ->> 'type', ''), 'point')); side text := lower(coalesce(p ->> 'by_side', ''));
  team text; srv_team text; pid text := nullif(p ->> 'player_id', ''); aid text := nullif(p ->> 'assist_id', '');
  spid text := nullif(p ->> 'server_player_id', ''); blocks text[]; cid uuid := nullif(p ->> 'client_id', '')::uuid; bp boolean := false; v_ctx jsonb;
begin
  m := private.sport_point_guard(p_match_id);
  select * into s from public.sport_point_sessions where match_id = m.id for update;
  if s.match_id is null then raise exception 'Start the match first (best of and first server)'; end if;
  if cid is not null and exists (select 1 from public.sport_points where match_id = m.id and client_id = cid) then return public.skor_point_feed(m.id); end if;
  if side not in ('home', 'away') then raise exception 'Choose the side'; end if;
  cat := private.sport_point_catalog(s.sport);
  if v_type = 'point' or cat -> 'win' ? v_type then winner := side;
  elsif cat -> 'error' ? v_type then winner := private.opp_side(side);
  else raise exception 'Unknown action %', v_type; end if;
  st := private.sport_point_replay(m.id);
  if (st ->> 'decided')::boolean then raise exception 'The match is over. Undo the last point to correct it.'; end if;
  team := case when side = 'home' then m.home_team_id else m.away_team_id end;
  srv := coalesce(st ->> 'server', s.first_server); rcv := private.opp_side(srv);
  srv_team := case when srv = 'home' then m.home_team_id else m.away_team_id end;
  blocks := array(select distinct x from jsonb_array_elements_text(coalesce(p -> 'block_ids', '[]'::jsonb)) x where nullif(x, '') is not null);
  if not private.sp_player_in(pid, team) then raise exception 'That player is not in this side''s squad'; end if;
  if not private.sp_player_in(aid, team) or aid = pid then raise exception 'The assist must be by a team-mate'; end if;
  if not private.sp_player_in(spid, srv_team) then raise exception 'The server must be from the serving side'; end if;
  if exists (select 1 from unnest(blocks) b where not private.sp_player_in(b, team)) then raise exception 'Blockers must be from the blocking side'; end if;
  cur := st -> 'current';
  if lower(s.sport) = 'tennis' and not coalesce((cur ->> 'tiebreak')::boolean, false) then
    bp := (cur -> 'points' ->> rcv) = 'AD' or ((cur -> 'points' ->> rcv) = '40' and (cur -> 'points' ->> srv) in ('0', '15', '30'));
  end if;
  v_ctx := jsonb_build_object('server', srv, 'unit', st -> 'unit_number', 'before', cur, 'sets_before', st -> 'sets', 'break_point', bp);
  select coalesce(max(seq), 0) + 1 into seqn from public.sport_points where match_id = m.id;
  insert into public.sport_points (match_id, seq, unit_number, by_side, winner_side, point_type, player_id, server_side, server_player_id,
    ctx, assist_id, block_ids, serve_no, client_id)
  values (m.id, seqn, (st ->> 'unit_number')::int, side, winner, v_type, pid, srv, spid, v_ctx,
    case when v_type = 'kill' then aid end, case when v_type = 'block' then blocks else '{}' end,
    nullif(p ->> 'serve_no', '')::smallint, cid);
  st := private.sport_point_replay(m.id);
  perform private.sport_point_persist(m.id, st);
  perform private.vb_rebuild_stats(m.id);
  return public.skor_point_feed(m.id);
end $$;

-- Lineup / substitution / libero / timeout / touch / sanction.
-- p: {kind, side, unit, player_id, player2_id, meta, client_id}
--   lineup meta {positions: [6 ids, position I..VI], libero: [ids]}  (racket sports: positions = the players)
--   sub: player_id in, player2_id out.  touch meta {skill: reception|dig|attack|set|serve, grade}.  sanction meta {card}
create or replace function public.skor_point_action(p_match_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; s public.sport_point_sessions; st jsonb; k text := lower(coalesce(p ->> 'kind', '')); side text := lower(coalesce(p ->> 'side', ''));
  team text; pid text := nullif(p ->> 'player_id', ''); p2 text := nullif(p ->> 'player2_id', ''); v_meta jsonb := '{}'::jsonb; ids text[];
  cid uuid := nullif(p ->> 'client_id', '')::uuid;
begin
  m := private.sport_point_guard(p_match_id);
  select * into s from public.sport_point_sessions where match_id = m.id;
  if s.match_id is null then raise exception 'Start the match first (best of and first server)'; end if;
  if cid is not null and exists (select 1 from public.sport_point_actions where match_id = m.id and client_id = cid) then return public.skor_point_feed(m.id); end if;
  if k not in ('lineup', 'sub', 'libero', 'timeout', 'touch', 'sanction') then raise exception 'Unknown action'; end if;
  if side not in ('home', 'away') then raise exception 'Choose the side'; end if;
  team := case when side = 'home' then m.home_team_id else m.away_team_id end;
  if not private.sp_player_in(pid, team) or not private.sp_player_in(p2, team) then raise exception 'That player is not in this side''s squad'; end if;
  if k = 'lineup' then
    ids := array(select x from jsonb_array_elements_text(coalesce(p -> 'meta' -> 'positions', '[]'::jsonb)) x where nullif(x, '') is not null);
    if cardinality(ids) = 0 or cardinality(ids) > 6 or cardinality(ids) <> cardinality(array(select distinct unnest(ids))) then raise exception 'Choose the players on court (no duplicates)'; end if;
    if exists (select 1 from unnest(ids) x where not private.sp_player_in(x, team)) then raise exception 'A selected player is not in this side''s squad'; end if;
    v_meta := jsonb_build_object('positions', to_jsonb(ids), 'libero', coalesce((select jsonb_agg(x) from jsonb_array_elements_text(coalesce(p -> 'meta' -> 'libero', '[]'::jsonb)) x
      where nullif(x, '') is not null and private.sp_player_in(x, team) and not (x = any(ids))), '[]'::jsonb));
  elsif k = 'sub' then
    if pid is null or p2 is null or pid = p2 then raise exception 'Choose the player coming in and the player going out'; end if;
  elsif k = 'touch' then
    if pid is null then raise exception 'Choose the player'; end if;
    if coalesce(p -> 'meta' ->> 'skill', '') not in ('reception', 'dig', 'attack', 'set', 'serve', 'block_touch') then raise exception 'Unknown skill'; end if;
    v_meta := jsonb_build_object('skill', p -> 'meta' ->> 'skill', 'grade', nullif(p -> 'meta' ->> 'grade', ''));
  elsif k = 'sanction' then
    v_meta := jsonb_build_object('card', coalesce(nullif(p -> 'meta' ->> 'card', ''), 'warning'));
  end if;
  st := private.sport_point_replay(m.id);
  insert into public.sport_point_actions (match_id, kind, side, unit_number, player_id, player2_id, meta, client_id)
  values (m.id, k, side, coalesce(nullif(p ->> 'unit', '')::int, (st ->> 'unit_number')::int, 1), pid, p2, v_meta, cid);
  perform private.vb_rebuild_stats(m.id);
  return public.skor_point_feed(m.id);
end $$;

create or replace function public.skor_point_action_delete(p_match_id text, p_action_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches;
begin
  m := private.sport_point_guard(p_match_id);
  delete from public.sport_point_actions where id = p_action_id and match_id = m.id;
  if not found then raise exception 'That action was already removed'; end if;
  perform private.vb_rebuild_stats(m.id);
  return public.skor_point_feed(m.id);
end $$;

-- Undo the most recent entry: rally or action.
create or replace function public.skor_point_undo_last(p_match_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; lp public.sport_points; la public.sport_point_actions; st jsonb;
begin
  m := private.sport_point_guard(p_match_id);
  select * into lp from public.sport_points where match_id = m.id order by seq desc limit 1;
  select * into la from public.sport_point_actions where match_id = m.id and kind <> 'lineup' order by created_at desc limit 1;
  if lp.id is null and la.id is null then raise exception 'Nothing to undo'; end if;
  if la.id is not null and (lp.id is null or la.created_at > lp.created_at) then
    delete from public.sport_point_actions where id = la.id;
  else
    delete from public.sport_points where id = lp.id;
    st := private.sport_point_replay(m.id);
    if st is not null then perform private.sport_point_persist(m.id, st); end if;
  end if;
  perform private.vb_rebuild_stats(m.id);
  return public.skor_point_feed(m.id);
end $$;

-- Report details. p_info: {game_no, referee_1, referee_2, scorer, assistant_scorer, line_judges, chair_umpire, commissioner, supervisor,
--   home: {coach, assistants, captain_id}, away: {...}}
create or replace function public.skor_point_info(p_match_id text, p_info jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; v_info jsonb := '{}'::jsonb; k text; side text; t jsonb; cap text;
begin
  m := private.sport_point_guard(p_match_id);
  if not exists (select 1 from public.sport_point_sessions where match_id = m.id) then raise exception 'Start the match first (best of and first server)'; end if;
  foreach k in array array['game_no', 'referee_1', 'referee_2', 'scorer', 'assistant_scorer', 'line_judges', 'chair_umpire', 'commissioner', 'supervisor'] loop
    v_info := v_info || jsonb_build_object(k, nullif(left(trim(coalesce(p_info ->> k, '')), 160), ''));
  end loop;
  foreach side in array array['home', 'away'] loop
    t := coalesce(p_info -> side, '{}'::jsonb);
    cap := nullif(t ->> 'captain_id', '');
    if not private.sp_player_in(cap, case when side = 'home' then m.home_team_id else m.away_team_id end) then raise exception 'The captain must be in the team''s squad'; end if;
    v_info := v_info || jsonb_build_object(side, jsonb_build_object('coach', nullif(left(trim(coalesce(t ->> 'coach', '')), 120), ''),
      'assistants', nullif(left(trim(coalesce(t ->> 'assistants', '')), 160), ''), 'captain_id', cap));
  end loop;
  update public.sport_point_sessions set info = v_info, updated_at = now() where match_id = m.id;
  return public.skor_point_feed(m.id);
end $$;

-- Everything the console, the public box score and the report need.
create or replace function public.skor_point_feed(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'status', m.status, 'sport', coalesce(nullif(m.sport, ''), t.sport, s.sport), 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'home_team_name', m.home_team_name, 'away_team_name', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score,
      'tournament_id', m.tournament_id, 'venue', m.venue, 'match_date', m.match_date, 'match_time', m.match_time,
      'started_at', m.actual_kickoff_at, 'finished_at', m.actual_full_time_at, 'round', m.round_name, 'waug', m.waug_event_id is not null),
    'competition', case when t.id is null then null else jsonb_build_object('name', t.name, 'logo_url', t.logo_url) end,
    'session', case when s.match_id is null then null else jsonb_build_object('sport', s.sport, 'best_of', s.best_of, 'first_server', s.first_server,
      'match_tiebreak', s.match_tiebreak, 'info', s.info, 'created_at', s.created_at) end,
    'state', case when s.match_id is null then null else private.sport_point_replay(m.id) || jsonb_build_object('catalog', private.sport_point_catalog(s.sport)) end,
    'points', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'seq', x.seq, 'unit', x.unit_number, 'by', x.by_side, 'won', x.winner_side, 'type', x.point_type,
        'player_id', x.player_id, 'server', x.server_side, 'server_player_id', x.server_player_id, 'assist_id', x.assist_id, 'block_ids', x.block_ids,
        'serve_no', x.serve_no, 'ctx', x.ctx, 'at', x.created_at) order by x.seq) from public.sport_points x where x.match_id = m.id), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'side', a.side, 'unit', a.unit_number, 'player_id', a.player_id,
        'player2_id', a.player2_id, 'meta', a.meta, 'at', a.created_at) order by a.created_at) from public.sport_point_actions a where a.match_id = m.id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'shirt', tp.jersey_number, 'team_id', tp.team_id, 'position', tp.position)
        order by tp.jersey_number nulls last, tp.display_name)
      from public.tournament_players tp where tp.team_id in (m.home_team_id, m.away_team_id)
        and lower(coalesce(tp.status, '')) not in ('withdrawn', 'rejected', 'released')), '[]'::jsonb))
  from public.matches m
  left join public.tournaments t on t.id = m.tournament_id
  left join public.sport_point_sessions s on s.match_id = m.id
  where m.id = p_match_id
$$;

revoke all on function public.skor_point_add2(text, jsonb) from public, anon;
revoke all on function public.skor_point_action(text, jsonb) from public, anon;
revoke all on function public.skor_point_action_delete(text, uuid) from public, anon;
revoke all on function public.skor_point_undo_last(text) from public, anon;
revoke all on function public.skor_point_info(text, jsonb) from public, anon;
grant execute on function public.skor_point_add2(text, jsonb) to authenticated;
grant execute on function public.skor_point_action(text, jsonb) to authenticated;
grant execute on function public.skor_point_action_delete(text, uuid) to authenticated;
grant execute on function public.skor_point_undo_last(text) to authenticated;
grant execute on function public.skor_point_info(text, jsonb) to authenticated;
grant execute on function public.skor_point_feed(text) to anon, authenticated;
