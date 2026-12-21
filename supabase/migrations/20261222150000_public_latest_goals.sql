-- v380: "Just in" goals feed for the homepage. Read-only, public matches and public tournaments only, approved goals.
-- DOWN: drop function public.get_public_latest_goals(integer);
create or replace function public.get_public_latest_goals(p_limit integer default 8)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.at desc), '[]'::jsonb) from (
    select e.id, e.match_id, e.player_name as player, e.minute, lower(e.event_type) as type, e.created_at as at,
      case when e.team_id = m.home_team_id then m.home_team_name when e.team_id = m.away_team_id then m.away_team_name end as team,
      m.home_team_name as home, m.away_team_name as away, m.home_score, m.away_score, m.status,
      t.name as competition,
      (select s.slug from public.match_public_slugs s where s.match_id = m.id and s.is_current limit 1) as slug
    from public.match_events e
    join public.matches m on m.id = e.match_id
    left join public.tournaments t on t.id = m.tournament_id
    where lower(e.event_type) in ('goal', 'penalty_goal', 'own_goal')
      and lower(coalesce(e.status, '')) in ('approved', 'confirmed')
      and coalesce(m.is_public, true) and coalesce(t.is_public, true)
      and e.created_at > now() - interval '21 days'
    order by e.created_at desc
    limit least(greatest(coalesce(p_limit, 8), 1), 20)
  ) x
$$;
grant execute on function public.get_public_latest_goals(integer) to anon, authenticated;
