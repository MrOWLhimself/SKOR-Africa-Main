CREATE OR REPLACE FUNCTION public.get_public_homepage_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tournament_id text;
  v_result jsonb;
begin
  select id::text into v_tournament_id
  from public.tournaments
  where coalesce(is_public, true)
  order by
    case lower(coalesce(status,'')) when 'live' then 0 when 'open' then 1 when 'scheduled' then 2 else 3 end,
    start_date desc nulls last,
    updated_at desc nulls last
  limit 1;

  select jsonb_build_object(
    'generated_at', now(),
    'counts', jsonb_build_object(
      'tournaments', (select count(*) from public.tournaments where coalesce(is_public,true)),
      'teams', (select count(*) from public.teams),
      'players', (select count(*) from public.player_profiles where coalesce(is_public,true)),
      'clubs', (select count(*) from public.clubs),
      'matches', (select count(*) from public.matches)
    ),
    'competitions', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.competitions where coalesce(is_public,true)
      order by updated_at desc nulls last limit 6
    ) x), '[]'::jsonb),
    'tournaments', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.tournaments where coalesce(is_public,true)
      order by start_date desc nulls last, updated_at desc nulls last limit 12
    ) x), '[]'::jsonb),
    'live_matches', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.matches where lower(coalesce(status,'')) = 'live'
      order by match_date asc nulls last, match_time asc nulls last limit 20
    ) x), '[]'::jsonb),
    'completed_matches', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.matches where lower(coalesce(status,'')) in ('completed','ended','finished','ft','full time','full_time')
      order by match_date desc nulls last, updated_at desc nulls last limit 8
    ) x), '[]'::jsonb),
    'upcoming_matches', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.matches where lower(coalesce(status,'')) in ('scheduled','upcoming') and match_date::text >= to_char(timezone('Africa/Lagos',now()),'YYYY-MM-DD')
      order by match_date asc nulls last, match_time asc nulls last limit 8
    ) x), '[]'::jsonb),
    'top_players', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select id,full_name,photo_url,primary_position,career_goals,career_appearances from public.player_profiles where coalesce(is_public,true)
      order by coalesce(career_goals,0) desc, coalesce(career_appearances,0) desc, full_name asc limit 8
    ) x), '[]'::jsonb),
    'clubs', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.clubs order by updated_at desc nulls last limit 8
    ) x), '[]'::jsonb),
    'standings', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.standings
      where tournament_id::text = v_tournament_id
      order by rank_position asc nulls last, points desc, goal_difference desc limit 8
    ) x), '[]'::jsonb),
    'news', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.blog_posts where lower(coalesce(status,'')) = 'published'
      order by published_at desc nulls last, updated_at desc nulls last limit 8
    ) x), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$

