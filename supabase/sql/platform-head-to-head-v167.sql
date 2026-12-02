-- Read-only replacement. Keep the existing API and grants; obey caller RLS.
create or replace function public.public_team_head_to_head(
 p_team_a_id text, p_team_b_id text, p_competition_id text default null
) returns jsonb language sql stable security invoker set search_path='' as $$
with anchors as (
 select
  coalesce((select club_id from public.teams where id=p_team_a_id),(select id from public.clubs where id=p_team_a_id)) a_club,
  coalesce((select club_id from public.teams where id=p_team_b_id),(select id from public.clubs where id=p_team_b_id)) b_club,
  lower(coalesce((select nullif(t.sport,'') from public.teams tm join public.tournaments t on t.id=tm.tournament_id where tm.id=p_team_a_id),'football')) a_sport,
  lower(coalesce((select nullif(t.sport,'') from public.teams tm join public.tournaments t on t.id=tm.tournament_id where tm.id=p_team_b_id),'football')) b_sport
), identities as (
 select a.*,
  array(select id from public.teams where id=p_team_a_id or club_id=a.a_club union select p_team_a_id union select a.a_club where a.a_club is not null) a_ids,
  array(select id from public.teams where id=p_team_b_id or club_id=a.b_club union select p_team_b_id union select a.b_club where a.b_club is not null) b_ids
 from anchors a
), candidates as (
 select m.*,c.name competition_name,t.name tournament_name,
  (m.home_team_id=any(i.a_ids) or m.home_club_id=i.a_club) is_a_home
 from public.matches m cross join identities i
 left join public.tournaments t on t.id=m.tournament_id
 left join public.competitions c on c.id=m.competition_id
 where p_team_a_id is not null and p_team_b_id is not null and p_team_a_id<>p_team_b_id
  and not(i.a_ids && i.b_ids)
  and i.a_sport=i.b_sport
  and lower(coalesce(nullif(m.sport,''),nullif(t.sport,''),'football'))=i.a_sport
  and (((m.home_team_id=any(i.a_ids) or m.home_club_id=i.a_club) and (m.away_team_id=any(i.b_ids) or m.away_club_id=i.b_club))
    or ((m.home_team_id=any(i.b_ids) or m.home_club_id=i.b_club) and (m.away_team_id=any(i.a_ids) or m.away_club_id=i.a_club)))
  and lower(trim(coalesce(m.status,''))) in('completed','ended','finished','full time','full_time','ft','closed')
  and m.home_score is not null and m.away_score is not null
  and m.is_public is distinct from false
  and upper(coalesce(m.publication_status,'PUBLISHED')) in('PUBLISHED','LIVE')
  and (p_competition_id is null or m.competition_id=p_competition_id)
), normalized as (
 select id match_id,competition_id,competition_name,tournament_id,tournament_name,season_id,match_date date,created_at,
  home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,result_type,
  coalesce(home_score_pens,home_penalty_score) home_score_pens,coalesce(away_score_pens,away_penalty_score) away_score_pens,
  case when is_a_home then home_score else away_score end a_score,
  case when is_a_home then away_score else home_score end b_score,
  lower(coalesce(result_type,''))='walkover' walkover,
  case when is_a_home then coalesce(home_score_pens,home_penalty_score) else coalesce(away_score_pens,away_penalty_score) end a_pens,
  case when is_a_home then coalesce(away_score_pens,away_penalty_score) else coalesce(home_score_pens,home_penalty_score) end b_pens
 from candidates
), payload as (
 select coalesce(jsonb_agg(to_jsonb(n) order by date desc nulls last,created_at desc,match_id),'[]'::jsonb) matches from normalized n
)
select jsonb_build_object(
 'team_a_id',p_team_a_id,'team_b_id',p_team_b_id,'competition_id',p_competition_id,
 'team_a_club_id',(select a_club from anchors),'team_b_club_id',(select b_club from anchors),
 'scope',case when p_competition_id is null then 'platform' else 'competition' end,
 'coverage_note','Published completed matches linked by club identity or exact team ID. Unlinked names are not guessed.',
 'meetings',count(*),'played_meetings',count(*) filter(where not walkover),'walkovers',count(*) filter(where walkover),
 'team_a_wins',count(*) filter(where a_score>b_score),'draws',count(*) filter(where a_score=b_score),'team_b_wins',count(*) filter(where b_score>a_score),
 'team_a_goals',coalesce(sum(a_score) filter(where not walkover),0),'team_b_goals',coalesce(sum(b_score) filter(where not walkover),0),
 'team_a_awarded_goals',coalesce(sum(a_score) filter(where walkover),0),'team_b_awarded_goals',coalesce(sum(b_score) filter(where walkover),0),
 'team_a_shootout_wins',count(*) filter(where a_pens>b_pens),'team_b_shootout_wins',count(*) filter(where b_pens>a_pens),
 'matches',(select matches from payload),
 'last_five',(select coalesce(jsonb_agg(to_jsonb(r) order by date desc nulls last,created_at desc,match_id),'[]'::jsonb) from (select * from normalized order by date desc nulls last,created_at desc,match_id limit 5) r)
) from normalized;
$$;
