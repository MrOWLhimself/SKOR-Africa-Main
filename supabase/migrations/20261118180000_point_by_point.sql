-- Advanced (point-by-point) scoring for volleyball, beach volleyball, table tennis, badminton, squash and tennis.
-- The scorer records each rally: which side played the action and its type (winning shot, or error by that side).
-- Everything else is derived by replaying the points with the sport's rules: score, set/game end, serve, tennis
-- 15-30-40/deuce/advantage, tiebreaks, match end, player stats. Undo removes the last point and replays.
-- Basketball keeps its own play-by-play recorder.

create table if not exists public.sport_point_sessions (
  match_id text primary key references public.matches(id) on delete cascade,
  sport text not null,
  best_of int not null check (best_of in (1, 3, 5, 7)),
  first_server text not null check (first_server in ('home', 'away')),
  match_tiebreak boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.sport_points (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  seq int not null,
  unit_number int not null,
  by_side text not null check (by_side in ('home', 'away')),
  winner_side text not null check (winner_side in ('home', 'away')),
  point_type text not null,
  player_id text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (match_id, seq)
);
create index if not exists sport_points_player on public.sport_points (player_id) where player_id is not null;
alter table public.sport_point_sessions enable row level security;
alter table public.sport_points enable row level security;
drop policy if exists sport_point_sessions_read on public.sport_point_sessions;
create policy sport_point_sessions_read on public.sport_point_sessions for select using (true);
drop policy if exists sport_points_read on public.sport_points;
create policy sport_points_read on public.sport_points for select using (true);
grant select on public.sport_point_sessions, public.sport_points to anon, authenticated;

create or replace function private.opp_side(s text) returns text language sql immutable set search_path to '' as $$
  select case when s = 'home' then 'away' else 'home' end
$$;

-- Action types per sport. "win": the side that played it wins the point. "error": the other side wins the point.
create or replace function private.sport_point_catalog(p_sport text) returns jsonb language sql immutable set search_path to '' as $$
  select case lower(trim(coalesce(p_sport, '')))
    when 'volleyball' then '{"win":["kill","ace","block"],"error":["service_error","attack_error","net_fault","ball_handling"]}'::jsonb
    when 'beach volleyball' then '{"win":["kill","ace","block"],"error":["service_error","attack_error","net_fault","ball_handling"]}'::jsonb
    when 'table tennis' then '{"win":["winner","service_ace"],"error":["unforced_error","service_fault"]}'::jsonb
    when 'badminton' then '{"win":["smash","winner"],"error":["unforced_error","service_fault"]}'::jsonb
    when 'squash' then '{"win":["winner","stroke"],"error":["error","let_conduct"]}'::jsonb
    when 'tennis' then '{"win":["ace","winner"],"error":["double_fault","unforced_error","forced_error"]}'::jsonb
    else null end
$$;

-- Replays all points of a match. Returns the full live state (nothing is written).
create or replace function private.sport_point_replay(p_match_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare s public.sport_point_sessions; r jsonb; tennis boolean; best int; need int; first text; sp text;
  units jsonb := '[]'::jsonb; n int := 1; h int := 0; a int := 0; hs int := 0; as_ int := 0; decided boolean := false; winner text;
  unit_first text; server text; total int; t int; cap int; w int; l int; pts int := 0; p record;
  gh int := 0; ga int := 0; games_played int := 0; in_mtb boolean; tb boolean; gsrv text; cur jsonb; lbl text[] := array['0','15','30','40'];
begin
  select * into s from public.sport_point_sessions where match_id = p_match_id;
  if s.match_id is null then return null; end if;
  r := private.sport_rules(s.sport); sp := lower(trim(s.sport));
  tennis := r ->> 'kind' = 'tennis'; best := s.best_of; need := best / 2 + 1; first := s.first_server;
  cap := nullif(r ->> 'cap', '')::int;

  if not tennis then
    unit_first := first; server := first;
    for p in select * from public.sport_points where match_id = p_match_id order by seq loop
      exit when decided;
      pts := pts + 1;
      if p.winner_side = 'home' then h := h + 1; else a := a + 1; end if;
      if sp = 'table tennis' then
        total := h + a;
        server := case when ((case when h >= 10 and a >= 10 then total - 10 else total / 2 end) % 2) = 0 then unit_first else private.opp_side(unit_first) end;
      else
        server := p.winner_side;
      end if;
      t := case when n = best then (r ->> 'deciding')::int else (r ->> 'target')::int end;
      w := greatest(h, a); l := least(h, a);
      if w >= t and (w - l >= 2 or (cap is not null and w = cap)) then
        units := units || jsonb_build_object('unit_type', r ->> 'unit', 'unit_number', n, 'home_score', h, 'away_score', a, 'status', 'completed');
        if h > a then hs := hs + 1; else as_ := as_ + 1; end if;
        if hs = need or as_ = need then decided := true; winner := case when hs = need then 'home' else 'away' end;
        else n := n + 1; h := 0; a := 0; unit_first := case when n % 2 = 1 then first else private.opp_side(first) end; server := unit_first; end if;
      end if;
    end loop;
    cur := jsonb_build_object('home', h, 'away', a);
  else
    -- tennis: h/a = points in the current game (or tiebreak), gh/ga = games in the current set
    for p in select * from public.sport_points where match_id = p_match_id order by seq loop
      exit when decided;
      pts := pts + 1;
      in_mtb := s.match_tiebreak and n = best and best > 1;
      tb := in_mtb or (gh = 6 and ga = 6);
      if p.winner_side = 'home' then h := h + 1; else a := a + 1; end if;
      if tb then
        t := case when in_mtb then 10 else 7 end;
        if greatest(h, a) >= t and abs(h - a) >= 2 then
          if in_mtb then
            units := units || jsonb_build_object('unit_type', 'set', 'unit_number', n, 'home_score', h, 'away_score', a, 'status', 'completed', 'match_tiebreak', true);
          else
            if h > a then gh := gh + 1; else ga := ga + 1; end if;
            units := units || jsonb_build_object('unit_type', 'set', 'unit_number', n, 'home_score', gh, 'away_score', ga, 'status', 'completed', 'tiebreak', jsonb_build_object('home', h, 'away', a));
          end if;
          games_played := games_played + 1;
          if h > a then hs := hs + 1; else as_ := as_ + 1; end if;
          if hs = need or as_ = need then decided := true; winner := case when hs = need then 'home' else 'away' end;
          else n := n + 1; end if;
          h := 0; a := 0; gh := 0; ga := 0;
        end if;
      else
        if (h >= 4 or a >= 4) and abs(h - a) >= 2 then
          if h > a then gh := gh + 1; else ga := ga + 1; end if;
          games_played := games_played + 1; h := 0; a := 0;
          if greatest(gh, ga) >= 6 and abs(gh - ga) >= 2 then
            units := units || jsonb_build_object('unit_type', 'set', 'unit_number', n, 'home_score', gh, 'away_score', ga, 'status', 'completed');
            if gh > ga then hs := hs + 1; else as_ := as_ + 1; end if;
            if hs = need or as_ = need then decided := true; winner := case when hs = need then 'home' else 'away' end;
            else n := n + 1; end if;
            gh := 0; ga := 0;
          end if;
        end if;
      end if;
    end loop;
    in_mtb := s.match_tiebreak and n = best and best > 1;
    tb := not decided and (in_mtb or (gh = 6 and ga = 6));
    gsrv := case when games_played % 2 = 0 then first else private.opp_side(first) end;
    server := case when tb then (case when (((h + a) + 1) / 2) % 2 = 0 then gsrv else private.opp_side(gsrv) end) else gsrv end;
    cur := jsonb_build_object('games', jsonb_build_object('home', gh, 'away', ga), 'tiebreak', tb, 'match_tiebreak', tb and in_mtb,
      'points', case when tb then jsonb_build_object('home', h::text, 'away', a::text)
                     when h >= 3 and a >= 3 then jsonb_build_object('home', case when h > a then 'AD' else '40' end, 'away', case when a > h then 'AD' else '40' end)
                     else jsonb_build_object('home', lbl[least(h, 3) + 1], 'away', lbl[least(a, 3) + 1]) end,
      'deuce', not tb and h >= 3 and a >= 3 and h = a);
  end if;

  return jsonb_build_object('sport', s.sport, 'best_of', best, 'need', need, 'first_server', first, 'match_tiebreak', s.match_tiebreak,
    'units', units, 'unit_number', n, 'unit_label', r ->> 'unit', 'sets', jsonb_build_object('home', hs, 'away', as_),
    'current', cur, 'server', case when decided then null else server end, 'decided', decided, 'winner', winner, 'points', pts);
end $$;

-- Writes the replayed state onto the match (score, units incl. the set in progress, status).
create or replace function private.sport_point_persist(p_match_id text, st jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare live jsonb; cur jsonb := st -> 'current'; inprog jsonb := '[]'::jsonb; hh int; aa int;
begin
  if (st ->> 'decided')::boolean is not true then
    hh := coalesce((cur -> 'games' ->> 'home')::int, (cur ->> 'home')::int, 0);
    aa := coalesce((cur -> 'games' ->> 'away')::int, (cur ->> 'away')::int, 0);
    if (st ->> 'points')::int > 0 then
      inprog := jsonb_build_array(jsonb_build_object('unit_type', st ->> 'unit_label', 'unit_number', (st ->> 'unit_number')::int, 'home_score', hh, 'away_score', aa, 'status', 'in_progress'));
    end if;
  end if;
  live := (st -> 'units') || inprog;
  update public.matches set games_score_units = live,
    home_score = (st -> 'sets' ->> 'home')::int, away_score = (st -> 'sets' ->> 'away')::int,
    status = case when (st ->> 'decided')::boolean then 'Completed' when (st ->> 'points')::int > 0 then 'Live' else status end,
    match_period = case when (st ->> 'decided')::boolean then 'FULL_TIME' when (st ->> 'points')::int > 0 then 'IN_PLAY' else match_period end,
    actual_kickoff_at = case when (st ->> 'points')::int > 0 then coalesce(actual_kickoff_at, now()) else actual_kickoff_at end,
    actual_full_time_at = case when (st ->> 'decided')::boolean then coalesce(actual_full_time_at, now()) else null end,
    updated_at = now()
  where id = p_match_id;
end $$;

create or replace function private.sport_point_guard(p_match_id text) returns public.matches
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not (coalesce(public.is_admin(), false) or private.can_manage_tournament(m.tournament_id)) then raise exception 'Only the organiser or a match official can score this match' using errcode = '42501'; end if;
  if m.waug_event_id is not null then raise exception 'This is a Games fixture: record it through Games operations'; end if;
  return m;
end $$;

-- Start (or change before the first point): best of, who serves first, tennis deciding-set match tiebreak.
create or replace function public.skor_point_setup(p_match_id text, p_best_of int, p_first_server text, p_match_tiebreak boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.matches; sport text; st jsonb;
begin
  m := private.sport_point_guard(p_match_id);
  sport := coalesce(nullif(m.sport, ''), (select t.sport from public.tournaments t where t.id = m.tournament_id));
  if private.sport_point_catalog(sport) is null then raise exception 'Point-by-point scoring is not available for %', coalesce(sport, 'this sport'); end if;
  if p_best_of not in (1, 3, 5, 7) then raise exception 'Best of must be 1, 3, 5 or 7'; end if;
  if p_first_server not in ('home', 'away') then raise exception 'Choose who serves first'; end if;
  if exists (select 1 from public.sport_points where match_id = m.id) then raise exception 'Points are already recorded: undo them all to change the setup'; end if;
  insert into public.sport_point_sessions (match_id, sport, best_of, first_server, match_tiebreak)
  values (m.id, sport, p_best_of, p_first_server, coalesce(p_match_tiebreak, false) and lower(sport) = 'tennis')
  on conflict (match_id) do update set sport = excluded.sport, best_of = excluded.best_of, first_server = excluded.first_server,
    match_tiebreak = excluded.match_tiebreak, updated_at = now();
  st := private.sport_point_replay(m.id);
  return st;
end $$;

-- One rally. p_by_side: the side whose action it was. p_type: an action from the catalog, or 'point' (no detail).
create or replace function public.skor_point_add(p_match_id text, p_by_side text, p_type text default 'point', p_player_id text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.matches; cat jsonb; st jsonb; winner text; v_type text := lower(coalesce(nullif(p_type, ''), 'point')); team text; seqn int;
begin
  m := private.sport_point_guard(p_match_id);
  perform 1 from public.sport_point_sessions where match_id = m.id for update;
  if not found then raise exception 'Start point-by-point scoring first (best of and first server)'; end if;
  if p_by_side not in ('home', 'away') then raise exception 'Choose the side'; end if;
  cat := private.sport_point_catalog((select sport from public.sport_point_sessions where match_id = m.id));
  if v_type = 'point' or cat -> 'win' ? v_type then winner := p_by_side;
  elsif cat -> 'error' ? v_type then winner := private.opp_side(p_by_side);
  else raise exception 'Unknown action %', v_type; end if;
  st := private.sport_point_replay(m.id);
  if (st ->> 'decided')::boolean then raise exception 'The match is over. Undo the last point to correct it.'; end if;
  if nullif(p_player_id, '') is not null then
    team := case when p_by_side = 'home' then m.home_team_id else m.away_team_id end;
    if not exists (select 1 from public.tournament_players tp where tp.id = p_player_id and tp.team_id = team) then raise exception 'That player is not in this side''s squad'; end if;
  end if;
  select coalesce(max(seq), 0) + 1 into seqn from public.sport_points where match_id = m.id;
  insert into public.sport_points (match_id, seq, unit_number, by_side, winner_side, point_type, player_id)
  values (m.id, seqn, (st ->> 'unit_number')::int, p_by_side, winner, v_type, nullif(p_player_id, ''));
  st := private.sport_point_replay(m.id);
  perform private.sport_point_persist(m.id, st);
  return st;
end $$;

create or replace function public.skor_point_undo(p_match_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; st jsonb;
begin
  m := private.sport_point_guard(p_match_id);
  delete from public.sport_points where match_id = m.id and seq = (select max(seq) from public.sport_points where match_id = m.id);
  st := private.sport_point_replay(m.id);
  if st is not null then perform private.sport_point_persist(m.id, st); end if;
  return st;
end $$;

-- Public live view: state, the last 20 rallies and player numbers.
create or replace function public.skor_point_state(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when s.match_id is null then null else
    private.sport_point_replay(p_match_id) || jsonb_build_object(
      'catalog', private.sport_point_catalog(s.sport),
      'recent', coalesce((select jsonb_agg(jsonb_build_object('seq', x.seq, 'unit', x.unit_number, 'by', x.by_side, 'won', x.winner_side, 'type', x.point_type,
                  'player', tp.display_name, 'shirt', tp.jersey_number) order by x.seq desc)
                from (select * from public.sport_points where match_id = p_match_id order by seq desc limit 20) x
                left join public.tournament_players tp on tp.id = x.player_id), '[]'::jsonb),
      'players', coalesce((select jsonb_agg(jsonb_build_object('player_id', z.player_id, 'name', tp.display_name, 'shirt', tp.jersey_number, 'side', z.side,
                  'won', z.won, 'errors', z.errors, 'by_type', z.by_type) order by z.won desc, z.errors)
                from (select player_id, max(by_side) side, count(*) filter (where winner_side = by_side) won, count(*) filter (where winner_side <> by_side) errors,
                        jsonb_object_agg(point_type, c) by_type
                      from (select player_id, by_side, winner_side, point_type, count(*) over (partition by player_id, point_type) c from public.sport_points where match_id = p_match_id and player_id is not null) q
                      group by player_id) z
                left join public.tournament_players tp on tp.id = z.player_id), '[]'::jsonb))
  end
  from (select 1) d left join public.sport_point_sessions s on s.match_id = p_match_id
$$;

revoke all on function public.skor_point_setup(text, int, text, boolean) from public, anon;
revoke all on function public.skor_point_add(text, text, text, text) from public, anon;
revoke all on function public.skor_point_undo(text) from public, anon;
grant execute on function public.skor_point_setup(text, int, text, boolean) to authenticated;
grant execute on function public.skor_point_add(text, text, text, text) to authenticated;
grant execute on function public.skor_point_undo(text) to authenticated;
grant execute on function public.skor_point_state(text) to anon, authenticated;
