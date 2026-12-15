-- SKOR News: compact match data for story cards (crests, score, round, top-rated player photo) in one call.
create or replace function public.news_match_minis(p_ids text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(m.id, jsonb_build_object(
    'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status,
    'round', m.round_name, 'date', m.match_date, 'time', m.match_time,
    'home_logo', (select tm.logo_url from public.teams tm where tm.id = m.home_team_id),
    'away_logo', (select tm.logo_url from public.teams tm where tm.id = m.away_team_id),
    'competition', (select coalesce(c.display_name, private.news_title_case(c.name)) from public.competitions c where c.id = coalesce(m.competition_id, (select t.competition_id from public.tournaments t where t.id = m.tournament_id))),
    'star', (select jsonb_build_object('name', tp.display_name, 'photo', tp.photo_url, 'rating', round(r.final_rating, 1))
      from public.player_match_ratings r join public.tournament_players tp on tp.id = r.tournament_player_id
      where r.match_id = m.id and r.eligible and r.final_rating is not null and coalesce(tp.photo_url, '') <> '' order by r.final_rating desc limit 1))), '{}'::jsonb)
  from public.matches m where m.id = any(p_ids[1:60]) and coalesce(m.is_public, true)
$$;
grant execute on function public.news_match_minis(text[]) to anon, authenticated;
