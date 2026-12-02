-- Public, confirmed match performance. Never use cached career counters.
create or replace function public.get_public_athlete_spotlight()
returns jsonb language sql stable security invoker set search_path = '' as $$
 select to_jsonb(x) from (
  select p.id,p.full_name,p.photo_url,p.public_slug,m.id as match_id,m.match_date,
    m.home_team_name,m.away_team_name,m.home_score,m.away_score,
    t.id as tournament_id,t.name as tournament_name,t.sport,c.slug as competition_slug,
    count(*) filter(where lower(e.event_type) in ('goal','penalty_goal')) as goals,
    count(*) filter(where lower(e.event_type)='assist') as assists,
    'Confirmed public match events'::text as source_label
  from public.match_events e join public.matches m on m.id=e.match_id
  join public.tournaments t on t.id=m.tournament_id
  left join public.competitions c on c.id=t.competition_id
  left join public.tournament_players tp on tp.id=e.player_id
  join public.player_profiles p on p.id=coalesce(e.profile_id,tp.profile_id)
  where p.is_public and t.is_public and coalesce(m.is_public,true)
    and lower(m.status) in ('completed','ended','finished','ft','full time','full_time')
    and m.match_date::text <= to_char(timezone('Africa/Lagos',now()),'YYYY-MM-DD')
    and lower(coalesce(m.publication_status,'published')) not in ('draft','hidden','private','withheld')
    and not coalesce(m.result_under_review,false)
    and (c.id is null or (c.is_public and lower(coalesce(c.status,'')) not in ('draft','cancelled')))
    and lower(e.status) in ('approved','confirmed') and lower(e.official_visibility)='public'
    and lower(e.event_type) in ('goal','penalty_goal','assist')
    and lower(t.sport) in ('football','futsal')
  group by p.id,m.id,t.id,c.slug
  order by m.match_date desc nulls last,count(*) desc,p.id,m.id limit 1
 ) x;
$$;
revoke all on function public.get_public_athlete_spotlight() from public;
grant execute on function public.get_public_athlete_spotlight() to anon,authenticated,service_role;
