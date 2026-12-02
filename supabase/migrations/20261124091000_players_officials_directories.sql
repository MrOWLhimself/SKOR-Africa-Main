-- v324b: athletes and officials across every sport.
-- 1. Players directory: the public Players page loaded at most 5,000 rows from each source in the browser, so with
--    7,000+ footballers the basketball, table tennis, tennis and scrabble athletes mostly never appeared, and every
--    card said "Footballer" with goals and assists. The directory is now built on the server for every sport, with a
--    sport filter, search, paging and sport-aware numbers.
-- 2. Competition officials: a public list of the referees and match officials of a competition (all sports), from
--    match appointments, the competition's referee pool and the referee named on each match.
-- 3. Officials directory: every match official, not only the 6 who created a profile, filterable by sport.
-- No phone numbers or emails are returned. Safe to re-run.

create or replace function private.skor_sport_key(p text) returns text language sql immutable set search_path to '' as $$
  select case when s in ('soccer') then 'football' else s end
  from (select regexp_replace(lower(trim(coalesce(p, ''))), '[-_\s]+', ' ', 'g') as s) x;
$$;

create or replace function public.skor_players_directory(p_sport text default null, p_search text default null, p_sort text default 'apps',
  p_limit int default 48, p_offset int default 0) returns jsonb
language sql stable security definer set search_path to '' as $$
  with base as (
    select coalesce(tp.profile_id::text, tp.sport_person_id::text, tp.id) as pkey, tp.id as tp_id, tp.profile_id::text as profile_id,
      tp.display_name, tp.photo_url, tp.position, coalesce(tp.appearances, 0) apps, coalesce(tp.goals, 0) goals, coalesce(tp.assists, 0) assists,
      coalesce(tp.motm_awards, 0) motm, tm.name as team_name, t.id as tournament_id, t.name as tournament_name,
      private.skor_sport_key(coalesce(t.sport, 'football')) as sport, coalesce(t.start_date::timestamptz, t.created_at, tp.created_at) as seen_at
    from public.tournament_players tp
    join public.tournaments t on t.id = tp.tournament_id
    left join public.teams tm on tm.id = tp.team_id
    where coalesce(tp.display_name, '') <> '' and lower(coalesce(t.status, '')) not in ('draft', 'cancelled', 'deleted')
      and lower(coalesce(tp.status, 'active')) not in ('rejected', 'deleted', 'removed', 'withdrawn')
  ), agg as (
    select b.pkey, max(b.profile_id) profile_id,
      (array_agg(b.display_name order by b.seen_at desc))[1] display_name,
      (array_agg(b.photo_url order by (b.photo_url is null), b.seen_at desc))[1] photo_url,
      (array_agg(nullif(b.position, '') order by (nullif(b.position, '') is null), b.seen_at desc))[1] as position,
      (array_agg(b.team_name order by b.seen_at desc))[1] team_name,
      (array_agg(b.tournament_name order by b.seen_at desc))[1] competition,
      (array_agg(b.tournament_id order by b.seen_at desc))[1] tournament_id,
      (array_agg(b.sport order by b.seen_at desc))[1] sport,
      array_agg(distinct b.sport) sports,
      sum(b.apps)::int apps, sum(b.goals)::int goals, sum(b.assists)::int assists, sum(b.motm)::int motm,
      count(distinct b.tournament_id)::int competitions
    from base b
    where p_sport is null or p_sport = '' or lower(p_sport) = 'all' or b.sport = private.skor_sport_key(p_sport)
    group by b.pkey
  ), shown as (
    select a.*, coalesce(pp.full_name, a.display_name) as name, coalesce(pp.photo_url, a.photo_url) as photo,
      case when pp.id is not null and pp.is_public is not false then coalesce(pp.public_slug, pp.id::text) end as profile_link,
      (lower(coalesce(pp.verification_status, '')) in ('verified', 'approved')) verified
    from agg a left join public.player_profiles pp on pp.id::text = a.profile_id
    where p_search is null or p_search = '' or concat_ws(' ', coalesce(pp.full_name, a.display_name), a.team_name, a.competition) ilike '%' || p_search || '%'
  )
  select jsonb_build_object(
    'total', (select count(*) from shown),
    'sports', (select coalesce(jsonb_agg(jsonb_build_object('sport', s.sport, 'players', s.n) order by s.n desc), '[]'::jsonb)
               from (select b.sport, count(distinct b.pkey) n from base b group by b.sport) s),
    'rows', (select coalesce(jsonb_agg(to_jsonb(r) - 'pkey' - 'display_name' - 'photo_url'), '[]'::jsonb) from (
      select * from shown
      order by case when p_sort = 'name' then name end asc,
        case p_sort when 'goals' then goals when 'assists' then assists when 'motm' then motm when 'competitions' then competitions else apps end desc nulls last,
        goals desc, name
      limit least(greatest(coalesce(p_limit, 48), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) r));
$$;

create or replace function private.skor_official_role_label(p text) returns text language sql immutable set search_path to '' as $$
  select case lower(coalesce(p, 'referee'))
    when 'referee' then 'Referee' when 'centre_referee' then 'Referee' when 'assistant_referee_1' then 'Assistant referee 1'
    when 'assistant_referee_2' then 'Assistant referee 2' when 'fourth_official' then 'Fourth official' when 'reserve_official' then 'Reserve official'
    when 'commissioner' then 'Match commissioner' when 'assessor' then 'Referee assessor' when 'umpire' then 'Umpire' when 'judge' then 'Judge'
    else initcap(replace(lower(p), '_', ' ')) end;
$$;

-- Every official appointment, from the three places they are recorded.
create or replace function private.skor_official_appearances() returns table (okey text, referee_profile_id text, name text, role text, match_id text, tournament_id text)
language sql stable security definer set search_path to '' as $$
  select coalesce(ma.referee_profile_id::text, 'name:' || lower(trim(ma.official_display_name))), ma.referee_profile_id::text,
    coalesce(rp.full_name, ma.official_display_name), private.skor_official_role_label(ma.role), ma.match_id, coalesce(ma.tournament_id, m.tournament_id)
  from public.match_assignments ma
  left join public.referee_profiles rp on rp.id::text = ma.referee_profile_id::text
  left join public.matches m on m.id = ma.match_id
  where lower(coalesce(ma.status, '')) not in ('revoked', 'declined', 'cancelled', 'replaced')
    and lower(coalesce(ma.role, '')) not in ('match_analyst', 'analyst', 'scorer', 'data_entry', 'media')
    and (ma.referee_profile_id is not null or coalesce(trim(ma.official_display_name), '') <> '')
  union all
  -- the referee named on the match, when no appointment covers it
  -- (a crew typed as "Name A; Name B; Name C" is split: the first is the referee)
  select 'name:' || lower(trim(nm.n)), null, trim(nm.n), case when nm.i = 1 then 'Referee' else 'Match official' end, m.id, m.tournament_id
  from public.matches m
  cross join lateral regexp_split_to_table(m.referee_name, '\s*[;|/]\s*') with ordinality as nm(n, i)
  where coalesce(trim(m.referee_name), '') <> '' and coalesce(trim(nm.n), '') <> ''
    and not exists (select 1 from public.match_assignments ma left join public.referee_profiles rp on rp.id::text = ma.referee_profile_id::text
      where ma.match_id = m.id and lower(coalesce(ma.status, '')) not in ('revoked', 'declined', 'cancelled', 'replaced')
        and lower(trim(coalesce(rp.full_name, ma.official_display_name, ''))) = lower(trim(nm.n)));
$$;

create or replace function public.skor_competition_officials(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with a as (select * from private.skor_official_appearances() x where x.tournament_id = p_tournament_id),
  pool as (
    select coalesce(tr.referee_profile_id::text, 'name:' || lower(trim(tr.name))) okey, tr.referee_profile_id::text referee_profile_id,
      coalesce(rp.full_name, tr.name) name
    from public.tournament_referees tr left join public.referee_profiles rp on rp.id::text = tr.referee_profile_id::text
    where tr.tournament_id = p_tournament_id and lower(coalesce(tr.status, 'active')) in ('active', 'accepted', 'confirmed')
      and coalesce(rp.full_name, tr.name, '') <> ''
  ), people as (
    select okey, max(referee_profile_id) referee_profile_id, max(name) name from (
      select okey, referee_profile_id, name from a union all select okey, referee_profile_id, name from pool) u group by okey
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'name', p.name, 'referee_id', case when rp.is_public then rp.id end, 'photo', case when rp.is_public then rp.photo_url end,
      'badge', rp.badge_level, 'verified', coalesce(rp.is_verified, false), 'rating', case when rp.is_public then rp.skor_rating end,
      'roles', coalesce((select jsonb_agg(distinct a.role) from a where a.okey = p.okey), '["Referee"]'::jsonb),
      'matches', (select count(distinct a.match_id) from a where a.okey = p.okey),
      'centre', (select count(distinct a.match_id) from a where a.okey = p.okey and a.role = 'Referee'))
    order by (select count(distinct a.match_id) from a where a.okey = p.okey) desc, p.name), '[]'::jsonb)
  from people p left join public.referee_profiles rp on rp.id::text = p.referee_profile_id;
$$;

create or replace function public.skor_officials_directory(p_sport text default null, p_search text default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  with a as (
    select x.*, private.skor_sport_key(coalesce(t.sport, 'football')) sport, t.name tournament_name
    from private.skor_official_appearances() x left join public.tournaments t on t.id = x.tournament_id
  ), people as (
    -- public profiles (even with no appointment yet) and everyone who has officiated
    select rp.id::text okey, rp.id::text referee_profile_id, rp.full_name name from public.referee_profiles rp where rp.is_public and coalesce(rp.full_name, '') <> ''
    union
    select a.okey, max(a.referee_profile_id), max(a.name) from a group by a.okey
  ), rows as (
    select p.okey, p.name, rp.id referee_id, rp.photo_url photo, rp.badge_level badge, coalesce(rp.is_verified, false) verified, rp.skor_rating rating,
      greatest(coalesce(rp.matches_officiated, 0), (select count(distinct a.match_id) from a where a.okey = p.okey)) matches,
      (select count(distinct a.tournament_id) from a where a.okey = p.okey) competitions,
      coalesce((select jsonb_agg(distinct a.sport) from a where a.okey = p.okey), case when rp.sports is not null then to_jsonb(rp.sports) end, '[]'::jsonb) sports,
      coalesce((select jsonb_agg(distinct a.role) from a where a.okey = p.okey), '["Referee"]'::jsonb) roles,
      (select string_agg(distinct a.tournament_name, ', ') from a where a.okey = p.okey) competition_names,
      rp.id is not null has_profile
    from people p left join public.referee_profiles rp on rp.id::text = p.referee_profile_id and rp.is_public
    where p.okey not like 'name:%' or rp.id is null
  )
  select jsonb_build_object(
    'sports', (select coalesce(jsonb_agg(jsonb_build_object('sport', s.sport, 'officials', s.n) order by s.n desc), '[]'::jsonb)
               from (select a.sport, count(distinct a.okey) n from a group by a.sport) s),
    'rows', coalesce((select jsonb_agg(to_jsonb(r) - 'okey' order by r.has_profile desc, coalesce(r.rating, 0) desc, r.matches desc, r.name) from rows r
      where (p_sport is null or p_sport = '' or lower(p_sport) = 'all' or r.sports ? private.skor_sport_key(p_sport))
        and (p_search is null or p_search = '' or concat_ws(' ', r.name, r.competition_names) ilike '%' || p_search || '%')), '[]'::jsonb));
$$;

-- 4. Official Player of the Week (the one chosen by Team of the Week), latest first, for the Players page and the
--    competition page. Before, the Players page worked out its own "player of the week" with a different formula.
create or replace function public.skor_latest_potw(p_tournament_id text default null, p_limit int default 6) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x order by x.published_at desc), '[]'::jsonb) from (
    select r.tournament_id, t.name competition, r.round_no, coalesce(r.label, 'Round ' || r.round_no) label, r.published_at,
      tp.id player_id, coalesce(pp.full_name, tp.display_name) name, coalesce(tp.photo_url, pp.photo_url) photo, tm.name team,
      case when pp.id is not null and pp.is_public is not false then coalesce(pp.public_slug, pp.id::text) end profile_link,
      (select n.stats_score from public.totw_nominees n where n.round_id = r.id and n.player_id = r.potw_player_id limit 1) score,
      (select n.detail from public.totw_nominees n where n.round_id = r.id and n.player_id = r.potw_player_id limit 1) detail
    from public.totw_rounds r
    join public.tournaments t on t.id = r.tournament_id
    join public.tournament_players tp on tp.id = r.potw_player_id
    left join public.player_profiles pp on pp.id::text = tp.profile_id::text
    left join public.teams tm on tm.id = tp.team_id
    where r.status = 'published' and (p_tournament_id is null or r.tournament_id = p_tournament_id)
    order by r.published_at desc nulls last limit least(greatest(coalesce(p_limit, 6), 1), 30)) x;
$$;

-- Team of the Week rounds.
-- a) Knockout matches reuse round numbers 0-3, the same numbers as league matchdays, so they were mixed into old
--    matchday rounds and never got a Team of the Week of their own (IHFL's week 3 was even called "Final"). Knockout
--    rounds now have their own numbers (1000 + round).
-- b) When round names ("Round 2") do not match matchday numbers, several weeks had the same name (Ability Cup
--    matchdays 4, 5 and 6 were all "Round 2"). Those are now "Matchday N".
-- c) Competitions that ended more than 2 days ago do not get new automatic rounds.
create or replace function private.totw_period_no(m public.matches) returns integer
language sql stable security definer set search_path to '' as $$
  select case
    when m.match_date is not null and (select t.totw_period from public.tournaments t where t.id = m.tournament_id) = 'week'
      then 100000 + ((date_trunc('week', m.match_date)::date - date '2000-01-03') / 7)
    when lower(coalesce(m.stage, '')) like '%knock%' then 1000 + coalesce(m.round_number, 0)
    else private.fantasy_round_no(m) end;
$$;

create or replace function private.totw_round_label(p_tournament_id text, p_round_no integer) returns text
language sql stable security definer set search_path to '' as $$
  select case
    when p_round_no >= 100000 then 'Week of ' || to_char(date '2000-01-03' + (p_round_no - 100000) * 7, 'DD Mon')
    when p_round_no >= 1000 then coalesce((select min(m.round_name) from public.matches m where m.tournament_id = p_tournament_id
        and lower(coalesce(m.stage, '')) like '%knock%' and coalesce(m.round_number, 0) = p_round_no - 1000), 'Knockout round')
    else coalesce((select case when n is null or (n ~* '^\s*(round|matchday|md|week)\s*\d+\s*$' and n !~ ('\m' || p_round_no || '\s*$')) then null else n end
                   from (select min(m.round_name) n from public.matches m where m.tournament_id = p_tournament_id and m.round_number = p_round_no
                           and lower(coalesce(m.stage, '')) not like '%knock%') x),
                  'Matchday ' || p_round_no) end;
$$;
update public.totw_rounds r set label = private.totw_round_label(r.tournament_id, r.round_no)
where r.round_no < 1000 and r.label is distinct from private.totw_round_label(r.tournament_id, r.round_no)
  and exists (select 1 from public.tournaments t where t.id = r.tournament_id and lower(coalesce(t.status, '')) not in ('ended', 'completed', 'archived'));

do $$
declare v text; n text;
begin
  v := pg_get_functiondef('private.totw_auto_tick()'::regprocedure);
  if position('interval ''2 days''' in v) = 0 then
    n := replace(v, 'where t.totw_auto and ', $r$where t.totw_auto and not (lower(coalesce(t.status, '')) in ('ended', 'completed', 'archived') and coalesce(t.updated_at, now()) < now() - interval '2 days') and $r$);
    if n = v then raise exception 'totw_auto_tick: filter not found; not patched'; end if;
    execute n;
  end if;
end $$;

-- 5. Player rankings: a player needed only 1 appearance and 1 minute, so a 1-minute cameo with a goal topped
--    "goals per 90" with 90.0 and short cameos topped the rating table. Now 2 appearances and 45 minutes.
update public.rating_configurations set minimum_appearances_for_leaderboard = 2, minimum_minutes_for_leaderboard = 45, updated_at = now()
where sport = 'football' and active and (minimum_appearances_for_leaderboard < 2 or minimum_minutes_for_leaderboard < 45);

revoke all on function private.skor_official_appearances() from public, anon, authenticated;
grant execute on function public.skor_players_directory(text, text, text, int, int) to anon, authenticated;
grant execute on function public.skor_competition_officials(text) to anon, authenticated;
grant execute on function public.skor_officials_directory(text, text) to anon, authenticated;
grant execute on function public.skor_latest_potw(text, int) to anon, authenticated;

-- Check: players per sport, IHFL officials, officials directory size.
select public.skor_players_directory(null, null, 'apps', 1, 0) -> 'sports' as players_by_sport,
  jsonb_array_length(public.skor_competition_officials('f83b5470-8da8-4192-a4e1-da641a5fcd87')) as ihfl_officials,
  jsonb_array_length(public.skor_officials_directory() -> 'rows') as officials_listed;
