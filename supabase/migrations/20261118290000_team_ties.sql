-- Team ties for racket sports (tennis, table tennis, badminton, squash): one fixture between two teams made of several
-- rubbers (singles / doubles). Each rubber has its players and set scores; the tie score is rubbers won, and the
-- fixture result (home_score / away_score = rubbers won) and the table follow automatically.

create table if not exists public.sport_ties (
  match_id text primary key references public.matches(id) on delete cascade,
  format text not null,
  rubbers_to_win int not null check (rubbers_to_win between 1 and 9),
  play_all boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.sport_tie_rubbers (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.sport_ties(match_id) on delete cascade,
  rubber_no int not null,
  label text not null,
  kind text not null check (kind in ('singles', 'doubles')),
  best_of int not null default 3 check (best_of in (1, 3, 5, 7)),
  home_players text[] not null default '{}',
  away_players text[] not null default '{}',
  sets jsonb not null default '[]'::jsonb,
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'completed', 'not_played', 'walkover')),
  winner_side text check (winner_side in ('home', 'away')),
  note text,
  updated_at timestamptz not null default now(),
  unique (match_id, rubber_no)
);
alter table public.sport_ties enable row level security;
alter table public.sport_tie_rubbers enable row level security;
drop policy if exists sport_ties_read on public.sport_ties;
create policy sport_ties_read on public.sport_ties for select using (true);
drop policy if exists sport_tie_rubbers_read on public.sport_tie_rubbers;
create policy sport_tie_rubbers_read on public.sport_tie_rubbers for select using (true);
grant select on public.sport_ties, public.sport_tie_rubbers to anon, authenticated;

create or replace function private.tie_guard(p_match_id text) returns public.matches
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches; sport text;
begin
  select * into m from public.matches where id = p_match_id;
  if m.id is null then raise exception 'Match not found'; end if;
  if not (coalesce(public.is_admin(), false) or private.can_manage_match(p_match_id)) then raise exception 'Only the organiser or a match official can score this tie' using errcode = '42501'; end if;
  if m.waug_event_id is not null then raise exception 'This is a Games fixture: record it through Games operations'; end if;
  sport := lower(coalesce(nullif(m.sport, ''), (select t.sport from public.tournaments t where t.id = m.tournament_id), ''));
  if sport not in ('tennis', 'table tennis', 'badminton', 'squash') then raise exception 'Team ties are for tennis, table tennis, badminton and squash'; end if;
  return m;
end $$;

-- Rubbers won, match status and score; writes rubbers into games_score_units for the match centre.
create or replace function private.tie_recompute(p_match_id text) returns void
language plpgsql security definer set search_path to '' as $$
declare t public.sport_ties; h int; a int; total int; done int; started boolean; units jsonb; decided boolean;
begin
  select * into t from public.sport_ties where match_id = p_match_id;
  select count(*) filter (where winner_side = 'home'), count(*) filter (where winner_side = 'away'), count(*),
         count(*) filter (where status in ('completed', 'walkover', 'not_played')), bool_or(status <> 'scheduled')
    into h, a, total, done, started from public.sport_tie_rubbers where match_id = p_match_id;
  select coalesce(jsonb_agg(jsonb_build_object('unit_type', 'rubber', 'unit_number', r.rubber_no, 'label', r.label,
      'home_score', (select count(*) from jsonb_array_elements(r.sets) s where (s ->> 'home')::int > (s ->> 'away')::int),
      'away_score', (select count(*) from jsonb_array_elements(r.sets) s where (s ->> 'away')::int > (s ->> 'home')::int),
      'status', case when r.status in ('completed', 'walkover') then 'completed' when r.status = 'live' then 'in_progress' else r.status end) order by r.rubber_no), '[]'::jsonb)
    into units from public.sport_tie_rubbers r where r.match_id = p_match_id;
  decided := greatest(h, a) >= t.rubbers_to_win and (not t.play_all or done = total);
  update public.matches set home_score = h, away_score = a, games_score_units = units,
    status = case when decided then 'Completed' when started then 'Live' else status end,
    match_period = case when decided then 'FULL_TIME' when started then 'IN_PLAY' else match_period end,
    actual_kickoff_at = case when started then coalesce(actual_kickoff_at, now()) else actual_kickoff_at end,
    actual_full_time_at = case when decided then coalesce(actual_full_time_at, now()) else null end,
    updated_at = now()
  where id = p_match_id;
end $$;

-- p: {format, play_all, rubbers: [{label, kind, best_of}]}. Allowed until a rubber has a score.
create or replace function public.skor_tie_setup(p_match_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; n int; r jsonb; i int := 0;
begin
  m := private.tie_guard(p_match_id);
  if exists (select 1 from public.sport_tie_rubbers where match_id = m.id and (jsonb_array_length(sets) > 0 or status in ('completed', 'walkover'))) then
    raise exception 'Rubbers are already scored: clear them to change the format';
  end if;
  n := jsonb_array_length(coalesce(p -> 'rubbers', '[]'::jsonb));
  if n < 1 or n > 9 then raise exception 'A tie has 1 to 9 rubbers'; end if;
  insert into public.sport_ties (match_id, format, rubbers_to_win, play_all)
  values (m.id, left(coalesce(nullif(p ->> 'format', ''), 'custom'), 60), n / 2 + 1, coalesce((p ->> 'play_all')::boolean, false))
  on conflict (match_id) do update set format = excluded.format, rubbers_to_win = excluded.rubbers_to_win, play_all = excluded.play_all, updated_at = now();
  delete from public.sport_tie_rubbers where match_id = m.id;
  for r in select * from jsonb_array_elements(p -> 'rubbers') loop
    i := i + 1;
    insert into public.sport_tie_rubbers (match_id, rubber_no, label, kind, best_of)
    values (m.id, i, left(coalesce(nullif(r ->> 'label', ''), 'Rubber ' || i), 40),
      case when r ->> 'kind' = 'doubles' then 'doubles' else 'singles' end, coalesce(nullif(r ->> 'best_of', '')::int, 3));
  end loop;
  perform private.tie_recompute(m.id);
  return public.skor_tie_feed(m.id);
end $$;

-- p: {home_players[], away_players[], sets: [{home, away}], status: scheduled|live|completed|not_played|walkover, winner_side (walkover), note}
create or replace function public.skor_tie_rubber(p_match_id text, p_rubber_no int, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; r public.sport_tie_rubbers; hp text[]; ap text[]; v_sets jsonb := '[]'::jsonb; s jsonb; hw int := 0; aw int := 0; need int;
  st text := coalesce(nullif(p ->> 'status', ''), 'live'); win text; h int; a int;
begin
  m := private.tie_guard(p_match_id);
  select * into r from public.sport_tie_rubbers where match_id = m.id and rubber_no = p_rubber_no for update;
  if r.id is null then raise exception 'Rubber not found'; end if;
  hp := array(select distinct x from jsonb_array_elements_text(coalesce(p -> 'home_players', to_jsonb(r.home_players))) x where nullif(x, '') is not null);
  ap := array(select distinct x from jsonb_array_elements_text(coalesce(p -> 'away_players', to_jsonb(r.away_players))) x where nullif(x, '') is not null);
  if cardinality(hp) > (case when r.kind = 'doubles' then 2 else 1 end) or cardinality(ap) > (case when r.kind = 'doubles' then 2 else 1 end) then
    raise exception '% has % player(s) per side', r.label, case when r.kind = 'doubles' then 2 else 1 end;
  end if;
  if exists (select 1 from unnest(hp) x where not exists (select 1 from public.tournament_players tp where tp.id = x and tp.team_id = m.home_team_id))
     or exists (select 1 from unnest(ap) x where not exists (select 1 from public.tournament_players tp where tp.id = x and tp.team_id = m.away_team_id)) then
    raise exception 'Players must be in their team''s squad';
  end if;
  if st not in ('scheduled', 'live', 'completed', 'not_played', 'walkover') then raise exception 'Unknown status'; end if;
  need := r.best_of / 2 + 1;
  if st not in ('not_played', 'walkover') then
    for s in select * from jsonb_array_elements(coalesce(p -> 'sets', r.sets)) loop
      h := nullif(s ->> 'home', '')::int; a := nullif(s ->> 'away', '')::int;
      continue when h is null and a is null;
      if h is null or a is null or h < 0 or a < 0 or h > 99 or a > 99 then raise exception 'Enter both scores for every set'; end if;
      if h = a then raise exception 'A set cannot end level (% - %)', h, a; end if;
      if greatest(hw, aw) >= need then raise exception 'Too many sets: the rubber was already decided'; end if;
      if h > a then hw := hw + 1; else aw := aw + 1; end if;
      v_sets := v_sets || jsonb_build_array(jsonb_build_object('home', h, 'away', a));
    end loop;
    if greatest(hw, aw) >= need then st := 'completed'; win := case when hw > aw then 'home' else 'away' end;
    elsif st = 'completed' then raise exception 'The rubber is not finished: % needs % sets', r.label, need;
    elsif jsonb_array_length(v_sets) > 0 then st := 'live'; end if;
  elsif st = 'walkover' then
    win := nullif(p ->> 'winner_side', '');
    if win not in ('home', 'away') then raise exception 'Choose who gets the walkover'; end if;
  end if;
  update public.sport_tie_rubbers set home_players = hp, away_players = ap, sets = v_sets, status = st, winner_side = win,
    note = nullif(left(trim(coalesce(p ->> 'note', r.note, '')), 200), ''), updated_at = now()
  where id = r.id;
  perform private.tie_recompute(m.id);
  return public.skor_tie_feed(m.id);
end $$;

create or replace function public.skor_tie_feed(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'status', m.status, 'sport', coalesce(nullif(m.sport, ''), t.sport), 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'home_team_name', m.home_team_name, 'away_team_name', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'venue', m.venue,
      'match_date', m.match_date, 'match_time', m.match_time, 'round', m.round_name, 'started_at', m.actual_kickoff_at, 'finished_at', m.actual_full_time_at, 'waug', m.waug_event_id is not null),
    'competition', case when t.id is null then null else jsonb_build_object('name', t.name, 'logo_url', t.logo_url) end,
    'tie', (select to_jsonb(x) from public.sport_ties x where x.match_id = m.id),
    'rubbers', coalesce((select jsonb_agg(to_jsonb(r) - 'match_id' order by r.rubber_no) from public.sport_tie_rubbers r where r.match_id = m.id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'team_id', tp.team_id, 'photo_url', tp.photo_url) order by tp.display_name)
      from public.tournament_players tp where tp.team_id in (m.home_team_id, m.away_team_id) and lower(coalesce(tp.status, '')) not in ('withdrawn', 'rejected', 'released')), '[]'::jsonb))
  from public.matches m left join public.tournaments t on t.id = m.tournament_id where m.id = p_match_id
$$;

revoke all on function public.skor_tie_setup(text, jsonb) from public, anon;
revoke all on function public.skor_tie_rubber(text, int, jsonb) from public, anon;
grant execute on function public.skor_tie_setup(text, jsonb) to authenticated;
grant execute on function public.skor_tie_rubber(text, int, jsonb) to authenticated;
grant execute on function public.skor_tie_feed(text) to anon, authenticated;
