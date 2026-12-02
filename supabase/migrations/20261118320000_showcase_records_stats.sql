-- Records across sports (Records page, sport pages) and live numbers for case studies. Public, read-only.

-- Single-game / single-match highs, meet records and champions for one sport.
create or replace function public.skor_sport_records(p_sport text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare s text := lower(trim(coalesce(p_sport, ''))); cats jsonb := '[]'::jsonb; champs jsonb; k text; lbl text;
begin
  if s in ('basketball', 'basketball 3x3') then
    foreach k in array array['points', 'reb', 'ast', 'blk', 'stl'] loop
      lbl := case k when 'points' then 'Points in a game' when 'reb' then 'Rebounds in a game' when 'ast' then 'Assists in a game' when 'blk' then 'Blocks in a game' else 'Steals in a game' end;
      cats := cats || jsonb_build_array(jsonb_build_object('key', k, 'label', lbl, 'rows', coalesce((select jsonb_agg(x) from (
        select coalesce(pp.full_name, st.player_name) name, st.team_name team, pp.id profile_id, pp.public_slug,
          (to_jsonb(st) ->> k)::int value, m.id match_id,
          case when m.home_team_id = st.team_id then 'v ' || m.away_team_name else 'v ' || m.home_team_name end context, m.match_date date
        from public.basketball_player_stats st join public.matches m on m.id = st.match_id
        join public.tournaments t on t.id = m.tournament_id and lower(t.sport) = s
        left join public.tournament_players tp on tp.id = st.player_id
        left join public.player_profiles pp on pp.id = tp.profile_id and coalesce(pp.is_public, true)
        where coalesce((to_jsonb(st) ->> k)::int, 0) > 0
        order by (to_jsonb(st) ->> k)::int desc, m.match_date desc nulls last limit 5) x), '[]'::jsonb)));
    end loop;
  elsif s in ('volleyball', 'beach volleyball') then
    foreach k in array array['points', 'kills', 'aces', 'blocks', 'digs'] loop
      lbl := case k when 'points' then 'Points in a match' when 'kills' then 'Kills in a match' when 'aces' then 'Aces in a match' when 'blocks' then 'Blocks in a match' else 'Digs in a match' end;
      cats := cats || jsonb_build_array(jsonb_build_object('key', k, 'label', lbl, 'rows', coalesce((select jsonb_agg(x) from (
        select coalesce(pp.full_name, st.player_name) name, st.team_name team, pp.id profile_id, pp.public_slug,
          (to_jsonb(st) ->> k)::int value, m.id match_id,
          case when m.home_team_id = st.team_id then 'v ' || m.away_team_name else 'v ' || m.home_team_name end context, m.match_date date
        from public.volleyball_player_stats st join public.matches m on m.id = st.match_id
        join public.tournaments t on t.id = m.tournament_id and lower(t.sport) = s
        left join public.tournament_players tp on tp.id = st.player_id
        left join public.player_profiles pp on pp.id = tp.profile_id and coalesce(pp.is_public, true)
        where coalesce((to_jsonb(st) ->> k)::int, 0) > 0
        order by (to_jsonb(st) ->> k)::int desc limit 5) x), '[]'::jsonb)));
    end loop;
  elsif s = 'athletics' then
    cats := jsonb_build_array(jsonb_build_object('key', 'meet_records', 'label', 'Meet records', 'rows', coalesce((select jsonb_agg(x order by x.context) from (
        select r.athlete_name name, r.team_name team, r.result_display value, r.discipline || coalesce(' (' || r.gender || ')', '') context, r.set_at date, t.name competition
        from public.athletics_records r left join public.tournaments t on t.id = r.tournament_id where r.record_type = 'meet') x), '[]'::jsonb)))
      || jsonb_build_array(jsonb_build_object('key', 'best_marks', 'label', 'Best marks on SKOR', 'rows', public.skor_sport_leaders('athletics', 60)));
  elsif s in ('tennis', 'table tennis', 'badminton', 'squash') then
    cats := jsonb_build_array(jsonb_build_object('key', 'wins', 'label', 'Most match wins', 'rows', public.skor_sport_leaders(s, 10)));
  end if;

  -- Champions: table winners of finished league / group competitions in this sport.
  select coalesce(jsonb_agg(x order by x.date desc nulls last), '[]'::jsonb) into champs from (
    select t.id tournament_id, t.name competition, st.team_name champion, st.points, coalesce(t.end_date, t.start_date) date
    from public.tournaments t join public.standings st on st.tournament_id = t.id and st.stage_id is null and st.rank_position = 1 and coalesce(st.group_name, '') = ''
    where lower(coalesce(t.sport, 'football')) = case when s = '' then 'football' else s end
      and lower(coalesce(t.status, '')) in ('completed', 'ended', 'finished', 'closed') and coalesce(t.is_public, true)
    limit 30) x;
  return jsonb_build_object('sport', s, 'categories', cats, 'champions', champs);
end $$;

-- Live numbers for case studies.
create or replace function public.skor_showcase_stats(p_competitions text[], p_games text[]) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'competitions', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug,
        'sports', (select jsonb_agg(distinct lower(t.sport)) from public.tournaments t where t.competition_id = c.id),
        'editions', (select count(*) from public.tournaments t where t.competition_id = c.id),
        'matches', (select count(*) from public.matches m join public.tournaments t on t.id = m.tournament_id where t.competition_id = c.id),
        'completed', (select count(*) from public.matches m join public.tournaments t on t.id = m.tournament_id where t.competition_id = c.id and lower(m.status) = 'completed'),
        'teams', (select count(*) from public.teams tm join public.tournaments t on t.id = tm.tournament_id where t.competition_id = c.id),
        'players', (select count(*) from public.tournament_players tp join public.tournaments t on t.id = tp.tournament_id where t.competition_id = c.id),
        'events', (select count(*) from public.match_events e join public.tournaments t on t.id = e.tournament_id where t.competition_id = c.id)))
      from public.competitions c where c.id = any(p_competitions)), '[]'::jsonb),
    'games', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'slug', g.slug,
        'events', (select count(*) from public.game_events e where e.game_id = g.id),
        'sports', (select count(distinct e.sport_id) from public.game_events e where e.game_id = g.id),
        'athletes', (select count(*) from public.game_athletes a where a.game_id = g.id),
        'institutions', (select count(*) from public.game_institutions i where i.game_id = g.id),
        'medals', (select count(*) from public.game_medals md where md.game_id = g.id)))
      from public.multi_sport_games g where g.id::text = any(p_games) or g.slug = any(p_games)), '[]'::jsonb))
$$;

grant execute on function public.skor_sport_records(text) to anon, authenticated;
grant execute on function public.skor_showcase_stats(text[], text[]) to anon, authenticated;
