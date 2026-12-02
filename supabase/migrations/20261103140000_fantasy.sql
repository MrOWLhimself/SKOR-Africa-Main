-- SKOR Fantasy: pick 11 players from a competition, captain doubles, points come from the
-- official player match records (goals, assists, clean sheets, saves, cards, MOTM).
-- A round is a matchday (matches.round_number, or the match date when no round is set).
-- Changes are free until the first kickoff of the next round; each round keeps the squad that was set at its deadline.
-- Run after 20261103120000_prediction_platform.sql (private leagues are shared with SKOR Predict).

alter table public.tournaments add column if not exists fantasy_enabled boolean not null default true;

create table if not exists public.fantasy_teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  user_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, user_id)
);
create table if not exists public.fantasy_picks (
  team_id uuid not null references public.fantasy_teams(id) on delete cascade,
  round_no int not null,
  player_id text not null,
  slot text not null check (slot in ('GK', 'DEF', 'MID', 'FWD')),
  is_captain boolean not null default false,
  is_vice boolean not null default false,
  primary key (team_id, round_no, player_id)
);
create index if not exists fantasy_picks_player_idx on public.fantasy_picks(player_id);
alter table public.fantasy_teams enable row level security;
alter table public.fantasy_picks enable row level security;
-- No direct access: read and written through the skor_fantasy_* functions.

create or replace function private.match_kickoff_at(m public.matches)
returns timestamptz language sql immutable set search_path to '' as $function$
  select case when m.match_date is null then null
              when coalesce(m.match_time, '') ~ '^\d{1,2}:\d{2}' then (m.match_date + substring(m.match_time from '^\d{1,2}:\d{2}')::time) at time zone 'Africa/Lagos'
              else (m.match_date + time '23:59') at time zone 'Africa/Lagos' end;
$function$;

create or replace function private.fantasy_round_no(m public.matches)
returns int language sql immutable set search_path to '' as $function$
  select coalesce(m.round_number, case when m.match_date is not null then 100000 + (m.match_date - date '2000-01-01') end);
$function$;

create or replace function private.fantasy_slot(p_position text)
returns text language sql immutable set search_path to '' as $function$
  select case when p_position ~* '^\s*(gk|goal|keeper)' then 'GK'
              when p_position ~* '(def|back|\mcb\M|\mrb\M|\mlb\M|wb\M|sweeper|stopper)' then 'DEF'
              when p_position ~* '(forw|wing|strik|attack|\mst\M|\mcf\M|\mfw\M|\mrw\M|\mlw\M|\mss\M)' then 'FWD'
              else 'MID' end;
$function$;

create or replace function private.predictor_name(p_user text)
returns text language sql stable security definer set search_path to '' as $function$
  select coalesce(
    (select nullif(trim(f.display_name), '') from public.fan_profiles f where f.user_id = p_user limit 1),
    (select case when array_length(regexp_split_to_array(trim(a.full_name), '\s+'), 1) > 1
                 then split_part(trim(a.full_name), ' ', 1) || ' ' || left(regexp_replace(trim(a.full_name), '^.*\s', ''), 1) || '.'
                 else nullif(trim(a.full_name), '') end from public.app_users a where a.id = p_user limit 1),
    'SKOR fan');
$function$;

-- Points per player per round, from finished matches.
create or replace function private.fantasy_player_points(p_tournament_id text)
returns table (round_no int, player_id text, pts int, played boolean, detail jsonb)
language sql stable security definer set search_path to '' as $function$
  with rec as (
    select private.fantasy_round_no(m) rn, tp.id pid, private.fantasy_slot(tp.position) slot, r.*
    from public.player_match_records r
    join public.matches m on m.id = r.match_id
    join public.tournament_players tp on tp.id = r.tournament_player_id
    where m.tournament_id = p_tournament_id and lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time')
  ), scored as (
    select rn, pid, slot,
      (coalesce(appearance, false) or coalesce(appearance_confirmed, false) or coalesce(is_starter, false) or coalesce(minutes_played, 0) > 0) played,
      (coalesce(minutes_played, 0) >= 60 or (minutes_played is null and coalesce(is_starter, false))) long_game,
      coalesce(goals, 0) g, coalesce(assists, 0) a, coalesce(clean_sheet, false) cs, coalesce(goals_conceded, 0) gc,
      coalesce(goalkeeper_saves, 0) sv, coalesce(penalties_saved, 0) ps, coalesce(penalties_missed, 0) pm,
      coalesce(yellow_cards, 0) yc, coalesce(red_cards, 0) rc, coalesce(own_goals, 0) og, coalesce(player_of_match, false) motm
    from rec
  ), pts as (
    select rn, pid, played,
      jsonb_strip_nulls(jsonb_build_object(
        'appearance', case when played then case when long_game then 2 else 1 end end,
        'goals', nullif(g * case slot when 'GK' then 6 when 'DEF' then 6 when 'MID' then 5 else 4 end, 0),
        'assists', nullif(a * 3, 0),
        'clean_sheet', case when cs and played and long_game then nullif(case slot when 'GK' then 4 when 'DEF' then 4 when 'MID' then 1 else 0 end, 0) end,
        'conceded', case when slot in ('GK', 'DEF') and played then nullif(-(gc / 2), 0) end,
        'saves', nullif(sv / 3, 0), 'penalty_saves', nullif(ps * 5, 0), 'penalty_misses', nullif(pm * -2, 0),
        'yellow', nullif(yc * -1, 0), 'red', nullif(rc * -3, 0), 'own_goals', nullif(og * -2, 0),
        'motm', case when motm then 3 end)) d
    from scored
  )
  select rn, pid, sum((select coalesce(sum(value::int), 0) from jsonb_each_text(d)))::int, bool_or(played),
    (select jsonb_object_agg(k, s) from (select e.key k, sum(e.value::int) s from pts p2, jsonb_each_text(p2.d) e where p2.rn = pts.rn and p2.pid = pts.pid group by 1) z)
  from pts group by rn, pid;
$function$;

-- Team points per round. Each round uses the latest squad saved on or before it. Captain doubles;
-- if the captain did not play, the vice-captain doubles instead.
create or replace function private.fantasy_team_scores(p_tournament_id text)
returns table (team_id uuid, round_no int, pts int)
language sql stable security definer set search_path to '' as $function$
  with pp as (select * from private.fantasy_player_points(p_tournament_id)),
  rounds as (select distinct pp.round_no from pp),
  squad as (
    select t.id tid, r.round_no rn, p.player_id, p.is_captain, p.is_vice
    from public.fantasy_teams t cross join rounds r
    join lateral (select max(x.round_no) snap from public.fantasy_picks x where x.team_id = t.id and x.round_no <= r.round_no) s on s.snap is not null
    join public.fantasy_picks p on p.team_id = t.id and p.round_no = s.snap
    where t.tournament_id = p_tournament_id
  ), scored as (
    select s.*, coalesce(pp.pts, 0) pts, coalesce(pp.played, false) played
    from squad s left join pp on pp.round_no = s.rn and pp.player_id = s.player_id
  ), cap as (select tid, rn, bool_or(is_captain and played) cap_played from scored group by 1, 2)
  select s.tid, s.rn, sum(s.pts * case when (s.is_captain and c.cap_played) or (s.is_vice and not c.cap_played and s.played) then 2 else 1 end)::int
  from scored s join cap c on c.tid = s.tid and c.rn = s.rn group by 1, 2;
$function$;

-- The next round that has not kicked off, with its deadline (first kickoff).
create or replace function private.fantasy_open_round(p_tournament_id text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  with r as (
    select private.fantasy_round_no(m) rn, min(private.match_kickoff_at(m)) deadline, min(m.round_name) round_name, min(m.match_date) first_date,
      bool_and(lower(coalesce(m.status, 'scheduled')) in ('scheduled', 'upcoming', 'not started', 'not_started') and private.match_kickoff_at(m) > now()) all_open
    from public.matches m where m.tournament_id = p_tournament_id and m.match_date is not null
    group by 1
  )
  select jsonb_build_object('round_no', rn, 'deadline', deadline,
    'label', case when rn < 100000 then coalesce(round_name, 'Round ' || rn) else 'Matchday ' || to_char(first_date, 'DD Mon') end)
  from r where all_open order by rn limit 1;
$function$;

create or replace function private.fantasy_pool(p_tournament_id text)
returns table (id text, name text, team_id text, team_name text, slot text, jersey int)
language sql stable security definer set search_path to '' as $function$
  select tp.id, tp.display_name, tp.team_id, t.name, private.fantasy_slot(tp.position), tp.jersey_number
  from public.tournament_players tp left join public.teams t on t.id = tp.team_id
  where tp.tournament_id = p_tournament_id and tp.team_id is not null and coalesce(trim(tp.display_name), '') <> ''
    and lower(coalesce(tp.status, 'approved')) not in ('pending', 'pending_approval', 'submitted', 'rejected', 'removed', 'withdrawn');
$function$;

create or replace function public.skor_fantasy_state(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare t public.tournaments; team public.fantasy_teams; open_round jsonb; snap int;
begin
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  open_round := private.fantasy_open_round(t.id);
  if auth.uid() is not null then select * into team from public.fantasy_teams where tournament_id = t.id and user_id = auth.uid(); end if;
  if team.id is not null then select max(round_no) into snap from public.fantasy_picks where team_id = team.id; end if;
  return (with pp as (select * from private.fantasy_player_points(t.id)),
    totals as (select player_id, sum(pts)::int pts, count(*) filter (where played)::int apps from pp group by 1),
    owners as (select p.player_id, count(distinct p.team_id) n from public.fantasy_picks p join public.fantasy_teams ft on ft.id = p.team_id
               where ft.tournament_id = t.id and p.round_no = (select max(x.round_no) from public.fantasy_picks x where x.team_id = p.team_id) group by 1),
    managers as (select count(*) n from public.fantasy_teams where tournament_id = t.id),
    scores as (select * from private.fantasy_team_scores(t.id)),
    ranked as (select s.team_id, sum(s.pts)::int total, rank() over (order by sum(s.pts) desc) pos from scores s group by 1)
  select jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url),
    'enabled', t.fantasy_enabled, 'signed_in', auth.uid() is not null, 'open_round', open_round,
    'rules', jsonb_build_object('squad', 11, 'GK', jsonb_build_array(1, 1), 'DEF', jsonb_build_array(3, 5), 'MID', jsonb_build_array(2, 5), 'FWD', jsonb_build_array(1, 3), 'per_team', 3),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'team_id', p.team_id, 'team', p.team_name, 'slot', p.slot, 'jersey', p.jersey,
                  'points', coalesce(tt.pts, 0), 'apps', coalesce(tt.apps, 0),
                  'owned_pct', case when (select n from managers) > 0 then round(100.0 * coalesce(o.n, 0) / (select n from managers)) else 0 end) order by coalesce(tt.pts, 0) desc, p.name)
                from private.fantasy_pool(t.id) p left join totals tt on tt.player_id = p.id left join owners o on o.player_id = p.id), '[]'::jsonb),
    'team', case when team.id is not null then jsonb_build_object('id', team.id, 'name', team.name,
              'saved_round', snap, 'picks', (select coalesce(jsonb_agg(jsonb_build_object('player_id', player_id, 'slot', slot, 'captain', is_captain, 'vice', is_vice)), '[]'::jsonb) from public.fantasy_picks where team_id = team.id and round_no = snap),
              'total', coalesce((select total from ranked where team_id = team.id), 0), 'rank', (select pos from ranked where team_id = team.id),
              'history', (select coalesce(jsonb_agg(jsonb_build_object('round_no', round_no, 'points', pts) order by round_no), '[]'::jsonb) from scores where scores.team_id = team.id)) end,
    'managers', (select n from managers)));
end $function$;

-- Save the squad for the open round. p_players: [{ "id": "<tournament_player id>", "captain": true, "vice": false }, ...]
create or replace function public.skor_fantasy_save_team(p_tournament_id text, p_name text, p_players jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments; team public.fantasy_teams; r jsonb; rn int; ids text[]; cap text; vice text; c record;
begin
  if auth.uid() is null then raise exception 'Sign in to play fantasy' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  if not t.fantasy_enabled then raise exception 'The organiser has turned fantasy off'; end if;
  r := private.fantasy_open_round(t.id);
  if r is null then raise exception 'No upcoming round is open for changes'; end if;
  rn := (r->>'round_no')::int;
  if jsonb_typeof(p_players) <> 'array' then raise exception 'Choose your players'; end if;
  select array_agg(distinct x->>'id'), max(x->>'id') filter (where (x->>'captain')::boolean), max(x->>'id') filter (where (x->>'vice')::boolean)
    into ids, cap, vice from jsonb_array_elements(p_players) x;
  if coalesce(array_length(ids, 1), 0) <> 11 then raise exception 'Pick exactly 11 different players'; end if;
  if (select count(*) from private.fantasy_pool(t.id) p where p.id = any(ids)) <> 11 then raise exception 'Some players are not approved in this competition'; end if;
  select count(*) filter (where slot = 'GK') gk, count(*) filter (where slot = 'DEF') def, count(*) filter (where slot = 'MID') mid, count(*) filter (where slot = 'FWD') fwd
    into c from private.fantasy_pool(t.id) p where p.id = any(ids);
  if c.gk <> 1 then raise exception 'Pick exactly 1 goalkeeper'; end if;
  if c.def not between 3 and 5 then raise exception 'Pick 3 to 5 defenders'; end if;
  if c.mid not between 2 and 5 then raise exception 'Pick 2 to 5 midfielders'; end if;
  if c.fwd not between 1 and 3 then raise exception 'Pick 1 to 3 forwards'; end if;
  if exists (select 1 from private.fantasy_pool(t.id) p where p.id = any(ids) group by p.team_id having count(*) > 3) then raise exception 'No more than 3 players from one team'; end if;
  if cap is null or not cap = any(ids) then raise exception 'Choose a captain'; end if;
  if vice is null or not vice = any(ids) or vice = cap then raise exception 'Choose a different vice-captain'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Name your team'; end if;
  insert into public.fantasy_teams (tournament_id, user_id, name) values (t.id, auth.uid(), left(trim(p_name), 40))
  on conflict (tournament_id, user_id) do update set name = excluded.name, updated_at = now() returning * into team;
  delete from public.fantasy_picks where team_id = team.id and round_no = rn;
  insert into public.fantasy_picks (team_id, round_no, player_id, slot, is_captain, is_vice)
  select team.id, rn, p.id, p.slot, p.id = cap, p.id = vice from private.fantasy_pool(t.id) p where p.id = any(ids);
  return jsonb_build_object('team_id', team.id, 'round', r);
end $function$;

-- Table for a competition, optionally one round or one private league (shared with SKOR Predict).
create or replace function public.skor_fantasy_leaderboard(p_tournament_id text, p_league uuid default null, p_round int default null, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if p_league is not null and (auth.uid() is null or not exists (select 1 from public.prediction_league_members where league_id = p_league and user_id = auth.uid())) then
    raise exception 'Join this league to see its table' using errcode = '42501';
  end if;
  return (with s as (select * from private.fantasy_team_scores(p_tournament_id) where p_round is null or round_no = p_round),
    agg as (select ft.id, ft.name, ft.user_id, coalesce(sum(s.pts), 0)::int total, (select s2.pts from s s2 where s2.team_id = ft.id order by s2.round_no desc limit 1) last_round
            from public.fantasy_teams ft left join s on s.team_id = ft.id
            where ft.tournament_id = p_tournament_id
              and (p_league is null or ft.user_id in (select user_id from public.prediction_league_members where league_id = p_league))
            group by ft.id),
    ranked as (select a.*, rank() over (order by total desc) pos from agg a)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', pos, 'team', name, 'manager', private.predictor_name(user_id::text), 'points', total,
                'last_round', last_round, 'me', user_id = auth.uid()) order by pos, name) from (select * from ranked order by pos limit greatest(1, least(coalesce(p_limit, 50), 200))) x), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', pos, 'points', total, 'team', name) from ranked where user_id = auth.uid()),
    'teams', (select count(*) from agg)));
end $function$;

create or replace function public.skor_set_fantasy_enabled(p_tournament_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set fantasy_enabled = coalesce(p_enabled, true) where id = p_tournament_id;
end $function$;

create or replace function public.skor_fantasy_analytics(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return (with ft as (select * from public.fantasy_teams where tournament_id = p_tournament_id),
    cur as (select p.* from public.fantasy_picks p join ft on ft.id = p.team_id where p.round_no = (select max(x.round_no) from public.fantasy_picks x where x.team_id = p.team_id)),
    pool as (select * from private.fantasy_pool(p_tournament_id)),
    pp as (select * from private.fantasy_player_points(p_tournament_id)),
    sc as (select * from private.fantasy_team_scores(p_tournament_id))
  select jsonb_build_object(
    'enabled', (select fantasy_enabled from public.tournaments where id = p_tournament_id),
    'open_round', private.fantasy_open_round(p_tournament_id),
    'totals', jsonb_build_object('teams', (select count(*) from ft), 'new_7_days', (select count(*) from ft where created_at > now() - interval '7 days'),
      'updated_7_days', (select count(*) from ft where updated_at > now() - interval '7 days'),
      'avg_points', (select round(avg(t)) from (select sum(pts) t from sc group by team_id) z), 'rounds_scored', (select count(distinct round_no) from sc)),
    'most_picked', (select coalesce(jsonb_agg(jsonb_build_object('name', pool.name, 'team', pool.team_name, 'slot', pool.slot, 'teams', n, 'captain', c) order by n desc), '[]'::jsonb) from (
        select player_id, count(*) n, count(*) filter (where is_captain) c from cur group by 1 order by 2 desc limit 10) z join pool on pool.id = z.player_id),
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object('round_no', round_no, 'avg', a, 'best', b) order by round_no), '[]'::jsonb) from (
        select round_no, round(avg(pts)) a, max(pts) b from sc group by 1) z),
    'top_players', (select coalesce(jsonb_agg(jsonb_build_object('name', pool.name, 'team', pool.team_name, 'slot', pool.slot, 'points', t) order by t desc), '[]'::jsonb) from (
        select player_id, sum(pts) t from pp group by 1 order by 2 desc limit 10) z join pool on pool.id = z.player_id),
    'top_teams', (select coalesce(jsonb_agg(jsonb_build_object('team', ft.name, 'manager', private.predictor_name(ft.user_id::text), 'points', t) order by t desc), '[]'::jsonb) from (
        select team_id, sum(pts) t from sc group by 1 order by 2 desc limit 10) z join ft on ft.id = z.team_id)));
end $function$;

revoke all on function private.fantasy_round_no(public.matches), private.fantasy_slot(text), private.fantasy_player_points(text), private.fantasy_team_scores(text),
  private.fantasy_open_round(text), private.fantasy_pool(text) from public, anon, authenticated;
grant execute on function public.skor_fantasy_state(text), public.skor_fantasy_leaderboard(text, uuid, int, int) to anon, authenticated;
grant execute on function public.skor_fantasy_save_team(text, text, jsonb), public.skor_set_fantasy_enabled(text, boolean), public.skor_fantasy_analytics(text) to authenticated;
revoke execute on function public.skor_fantasy_save_team(text, text, jsonb), public.skor_set_fantasy_enabled(text, boolean), public.skor_fantasy_analytics(text) from anon;
