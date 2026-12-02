-- Multi-sport showcase: live numbers per sport (sport pages, Discover, About), per-player stats in every sport
-- (player page "Sports" section), per-sport leaderboards (Rankings) and the sports a club plays (club page).
-- Public, read-only, no contact details.

create or replace function private.match_sport(p_match public.matches) returns text
language sql stable security definer set search_path to '' as $$
  select lower(trim(coalesce(nullif(p_match.sport, ''), (select t.sport from public.tournaments t where t.id = p_match.tournament_id), 'football')))
$$;

-- Counts across the platform per sport.
create or replace function public.skor_sports_summary() returns jsonb
language sql stable security definer set search_path to '' as $$
  with t as (select id, lower(trim(coalesce(sport, 'football'))) sport from public.tournaments where coalesce(is_public, true)),
  m as (select lower(trim(coalesce(nullif(m.sport, ''), t.sport))) sport, m.status from public.matches m join t on t.id = m.tournament_id),
  p as (select t.sport, count(*) n from public.tournament_players tp join t on t.id = tp.tournament_id
        where lower(coalesce(tp.status, '')) not in ('rejected', 'withdrawn') group by t.sport)
  select coalesce(jsonb_agg(jsonb_build_object('sport', s.sport, 'competitions', s.n,
      'matches', (select count(*) from m where m.sport = s.sport), 'completed', (select count(*) from m where m.sport = s.sport and lower(m.status) = 'completed'),
      'live', (select count(*) from m where m.sport = s.sport and lower(m.status) in ('live', 'half time', 'in progress')),
      'players', coalesce((select n from p where p.sport = s.sport), 0)) order by s.n desc), '[]'::jsonb)
  from (select sport, count(*) n from t group by sport) s
$$;

-- One sport: numbers, latest competitions, live / upcoming / recent matches. p_sports = names used for the sport.
create or replace function public.skor_sport_overview(p_sports text[]) returns jsonb
language sql stable security definer set search_path to '' as $$
  with names as (select lower(trim(x)) s from unnest(p_sports) x),
  t as (select t.* from public.tournaments t where lower(trim(coalesce(t.sport, ''))) in (select s from names) and coalesce(t.is_public, true)),
  m as (select m.* from public.matches m where m.tournament_id in (select id from t) or lower(trim(coalesce(m.sport, ''))) in (select s from names))
  select jsonb_build_object(
    'competitions', (select count(*) from t),
    'matches', (select count(*) from m),
    'completed', (select count(*) from m where lower(m.status) = 'completed'),
    'players', (select count(*) from public.tournament_players tp where tp.tournament_id in (select id from t) and lower(coalesce(tp.status, '')) not in ('rejected', 'withdrawn')),
    'recent_competitions', coalesce((select jsonb_agg(x) from (select t.id, t.name, t.status, t.start_date, t.competition_id, c.slug competition_slug, t.logo_url
        from t left join public.competitions c on c.id = t.competition_id order by t.created_at desc limit 8) x), '[]'::jsonb),
    'live', coalesce((select jsonb_agg(x) from (select m.id, m.home_team_name, m.away_team_name, m.home_score, m.away_score, m.status, m.match_date, m.match_time
        from m where lower(m.status) in ('live', 'half time', 'in progress') order by m.updated_at desc limit 8) x), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(x) from (select m.id, m.home_team_name, m.away_team_name, m.match_date, m.match_time, m.venue
        from m where lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', '') and m.match_date >= current_date order by m.match_date, m.match_time limit 8) x), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(x) from (select m.id, m.home_team_name, m.away_team_name, m.home_score, m.away_score, m.match_date
        from m where lower(m.status) = 'completed' order by m.match_date desc nulls last, m.updated_at desc limit 8) x), '[]'::jsonb))
$$;

-- Everything a player has done outside football (football stays in skor_player_page).
create or replace function public.skor_player_sport_stats(p_profile_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with tp as (select tp.id, tp.team_id, tp.tournament_id, lower(trim(coalesce(t.sport, ''))) sport, t.name tournament
              from public.tournament_players tp join public.tournaments t on t.id = tp.tournament_id
              where tp.profile_id = p_profile_id and lower(coalesce(tp.status, '')) not in ('rejected', 'withdrawn')),
  bb as (select count(*) g, sum(s.points) pts, sum(coalesce(s.reb, s.oreb + s.dreb)) reb, sum(s.ast) ast, sum(s.stl) stl, sum(s.blk) blk,
           sum(s.fgm) fgm, sum(s.fga) fga, sum(s.three_pm) tpm, sum(s.three_pa) tpa, sum(s.ftm) ftm, sum(s.fta) fta, max(s.points) best
         from public.basketball_player_stats s where s.player_id in (select id from tp) and not coalesce(s.did_not_play, false)),
  vb as (select count(*) g, sum(points) pts, sum(kills) kills, sum(blocks) blocks, sum(aces) aces, sum(digs) digs, sum(assists) ast, sum(attack_errors) aerr
         from public.volleyball_player_stats where player_id in (select id from tp)),
  rk as (select tp.sport, count(*) g,
           count(*) filter (where (m.home_team_id = tp.team_id and m.home_score > m.away_score) or (m.away_team_id = tp.team_id and m.away_score > m.home_score)) w,
           sum(case when m.home_team_id = tp.team_id then m.home_score else m.away_score end) sf,
           sum(case when m.home_team_id = tp.team_id then m.away_score else m.home_score end) sa
         from tp join public.matches m on tp.team_id in (m.home_team_id, m.away_team_id) and lower(m.status) = 'completed'
         where tp.sport in ('tennis', 'table tennis', 'badminton', 'squash')
           and (select count(*) from public.tournament_players x where x.team_id = tp.team_id) <= 2
         group by tp.sport),
  ties as (select count(*) g, count(*) filter (where (r.winner_side = 'home' and tp.id = any(r.home_players)) or (r.winner_side = 'away' and tp.id = any(r.away_players))) w
           from public.sport_tie_rubbers r join tp on tp.id = any(r.home_players) or tp.id = any(r.away_players) where r.status in ('completed', 'walkover')),
  ath as (select e.event_id, ev.event_name, ev.discipline, ev.result_type, e.result_value, e.result_display, e.position, rd.is_final, e.is_personal_best, e.is_meet_record
          from public.athletics_registrations ar join public.athletics_entrys e on e.athlete_id = ar.id
          join public.athletics_events ev on ev.id = e.event_id left join public.athletics_rounds rd on rd.id = e.round_id
          where ar.profile_id = p_profile_id and e.special_code is null and e.result_value is not null)
  select jsonb_strip_nulls(jsonb_build_object(
    'basketball', (select case when g > 0 then jsonb_build_object('games', g, 'points', pts, 'ppg', round(pts::numeric / g, 1), 'rpg', round(reb::numeric / g, 1),
      'apg', round(ast::numeric / g, 1), 'steals', stl, 'blocks', blk, 'fg_pct', case when fga > 0 then round(100.0 * fgm / fga, 1) end,
      'three_pct', case when tpa > 0 then round(100.0 * tpm / tpa, 1) end, 'ft_pct', case when fta > 0 then round(100.0 * ftm / fta, 1) end, 'best_points', best) end from bb),
    'volleyball', (select case when g > 0 then jsonb_build_object('matches', g, 'points', pts, 'kills', kills, 'blocks', blocks, 'aces', aces, 'digs', digs, 'assists', ast,
      'points_per_match', round(pts::numeric / g, 1)) end from vb),
    'racket', (select case when count(*) > 0 then jsonb_agg(jsonb_build_object('sport', sport, 'matches', g, 'wins', w, 'losses', g - w, 'sets_won', sf, 'sets_lost', sa)) end from rk),
    'team_ties', (select case when g > 0 then jsonb_build_object('rubbers', g, 'won', w, 'lost', g - w) end from ties),
    'athletics', (select case when count(*) > 0 then jsonb_build_object(
        'events', count(distinct event_id),
        'medals', jsonb_build_object('gold', count(*) filter (where is_final and position = 1), 'silver', count(*) filter (where is_final and position = 2), 'bronze', count(*) filter (where is_final and position = 3)),
        'bests', (select jsonb_agg(b) from (select distinct on (discipline) discipline, result_display, result_value
                  from ath a2 order by discipline, case when a2.result_type = 'time' then a2.result_value else -a2.result_value end) b)) end from ath),
    'competitions', (select jsonb_agg(distinct jsonb_build_object('sport', sport, 'tournament_id', tournament_id, 'name', tournament)) from tp where sport not in ('football', 'soccer', ''))
  ))
$$;

-- Leaders per sport (Rankings). Basketball by points per game, volleyball by points, racket sports by wins,
-- athletics: best mark per discipline.
create or replace function public.skor_sport_leaders(p_sport text, p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare s text := lower(trim(coalesce(p_sport, ''))); lim int := least(greatest(coalesce(p_limit, 20), 1), 100); out jsonb;
begin
  if s in ('basketball', 'basketball 3x3') then
    select coalesce(jsonb_agg(x), '[]'::jsonb) into out from (
      select pp.id profile_id, pp.public_slug, coalesce(pp.full_name, max(st.player_name)) name, pp.photo_url, max(st.team_name) team,
        count(*) games, sum(st.points) points, round(sum(st.points)::numeric / count(*), 1) ppg, round(sum(coalesce(st.reb, 0))::numeric / count(*), 1) rpg,
        round(sum(coalesce(st.ast, 0))::numeric / count(*), 1) apg, sum(coalesce(st.blk, 0)) blocks, sum(coalesce(st.stl, 0)) steals
      from public.basketball_player_stats st join public.tournament_players tp on tp.id = st.player_id
      join public.tournaments t on t.id = tp.tournament_id and lower(t.sport) = s
      left join public.player_profiles pp on pp.id = tp.profile_id and coalesce(pp.is_public, true)
      where not coalesce(st.did_not_play, false)
      group by pp.id, pp.public_slug, pp.full_name, pp.photo_url, coalesce(pp.id, tp.id)
      order by ppg desc, points desc limit lim) x;
  elsif s in ('volleyball', 'beach volleyball') then
    select coalesce(jsonb_agg(x), '[]'::jsonb) into out from (
      select pp.id profile_id, pp.public_slug, coalesce(pp.full_name, max(st.player_name)) name, pp.photo_url, max(st.team_name) team,
        count(*) matches, sum(st.points) points, sum(st.kills) kills, sum(st.blocks) blocks, sum(st.aces) aces, sum(st.digs) digs
      from public.volleyball_player_stats st join public.tournament_players tp on tp.id = st.player_id
      join public.tournaments t on t.id = tp.tournament_id and lower(t.sport) = s
      left join public.player_profiles pp on pp.id = tp.profile_id and coalesce(pp.is_public, true)
      group by pp.id, pp.public_slug, pp.full_name, pp.photo_url, coalesce(pp.id, tp.id)
      order by points desc, kills desc limit lim) x;
  elsif s in ('tennis', 'table tennis', 'badminton', 'squash') then
    select coalesce(jsonb_agg(x), '[]'::jsonb) into out from (
      select pp.id profile_id, pp.public_slug, coalesce(pp.full_name, max(tp.display_name)) name, pp.photo_url, count(*) matches,
        count(*) filter (where (m.home_team_id = tp.team_id and m.home_score > m.away_score) or (m.away_team_id = tp.team_id and m.away_score > m.home_score)) wins
      from public.tournament_players tp join public.tournaments t on t.id = tp.tournament_id and lower(t.sport) = s
      join public.matches m on tp.team_id in (m.home_team_id, m.away_team_id) and lower(m.status) = 'completed'
      left join public.player_profiles pp on pp.id = tp.profile_id and coalesce(pp.is_public, true)
      where (select count(*) from public.tournament_players x where x.team_id = tp.team_id) <= 2
      group by pp.id, pp.public_slug, pp.full_name, pp.photo_url, coalesce(pp.id, tp.id)
      order by wins desc, matches asc limit lim) x;
  elsif s = 'athletics' then
    select coalesce(jsonb_agg(x order by x.discipline), '[]'::jsonb) into out from (
      select distinct on (ev.discipline, ev.gender) ev.discipline, ev.gender, e.result_display mark, e.athlete_name name, e.team_name team,
        pp.id profile_id, pp.public_slug
      from public.athletics_entrys e join public.athletics_events ev on ev.id = e.event_id
      left join public.athletics_registrations ar on ar.id = e.athlete_id
      left join public.player_profiles pp on pp.id = ar.profile_id and coalesce(pp.is_public, true)
      where e.special_code is null and e.result_value is not null
      order by ev.discipline, ev.gender, case when ev.result_type = 'time' then e.result_value else -e.result_value end) x;
  else
    out := '[]'::jsonb;
  end if;
  return out;
end $$;

-- Sports a club plays: its teams per sport and competition.
create or replace function public.skor_club_sports(p_club_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with tm as (select tm.id, lower(trim(coalesce(t.sport, 'football'))) sport, t.id tournament_id, t.name, t.status
              from public.teams tm join public.tournaments t on t.id = tm.tournament_id
              where tm.club_id = p_club_id and lower(coalesce(tm.registration_status, '')) not in ('rejected', 'withdrawn')),
  g as (select sport, count(distinct id) teams, array_agg(id) ids,
          jsonb_agg(distinct jsonb_build_object('tournament_id', tournament_id, 'name', name, 'team_id', id, 'status', status)) competitions
        from tm group by sport)
  select coalesce(jsonb_agg(jsonb_build_object('sport', g.sport, 'teams', g.teams, 'competitions', g.competitions,
      'matches', (select count(*) from public.matches m where m.home_team_id = any(g.ids) or m.away_team_id = any(g.ids))) order by g.sport), '[]'::jsonb)
  from g
$$;

grant execute on function public.skor_sports_summary() to anon, authenticated;
grant execute on function public.skor_sport_overview(text[]) to anon, authenticated;
grant execute on function public.skor_player_sport_stats(text) to anon, authenticated;
grant execute on function public.skor_sport_leaders(text, int) to anon, authenticated;
grant execute on function public.skor_club_sports(text) to anon, authenticated;
