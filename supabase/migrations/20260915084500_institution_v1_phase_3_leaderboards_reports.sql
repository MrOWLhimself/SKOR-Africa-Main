-- Public-safe historical leaderboards and Institution report data.
create or replace function public.public_institution_leaderboards(p_slug text,p_metric text default 'goals',p_scope_type text default 'institution',p_scope_id text default null,p_limit integer default 20)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with ip as (select id from public.institution_profiles where slug=p_slug and status='active'), base as (
 select tp.sport_person_id,sp.full_name,sp.photo_url,ps.id platform_sport_id,ps.name sport_name,l.unit_id,u.unit_type,
  sum(coalesce(tp.goals,0)) goals,sum(coalesce(tp.assists,0)) assists,sum(coalesce(tp.appearances,0)) appearances,
  sum(coalesce(tp.yellow_cards,0)) yellow_cards,sum(coalesce(tp.red_cards,0)) red_cards,sum(coalesce(tp.clean_sheets,0)) clean_sheets,
  sum(coalesce(tp.motm_awards,0)) motm
 from ip join public.institution_competition_scopes cs on cs.institution_id=ip.id
 join public.tournament_players tp on tp.tournament_id=cs.tournament_id or (tp.competition_id=cs.competition_id and cs.tournament_id is null)
 join public.sport_people sp on sp.id=tp.sport_person_id and sp.status='active'
 join public.team_sport_organization_links l on l.team_id=tp.team_id and l.institution_id=ip.id
 left join public.institution_units u on u.id=l.unit_id
 left join public.platform_sports ps on ps.id=l.platform_sport_id
 where p_scope_type='institution' or (p_scope_type in ('faculty','department','sug') and u.unit_type=p_scope_type and u.id::text=p_scope_id)
 group by tp.sport_person_id,sp.full_name,sp.photo_url,ps.id,ps.name,l.unit_id,u.unit_type
), scored as (
 select *,case p_metric when 'goals' then goals when 'assists' then assists when 'appearances' then appearances when 'yellow_cards' then yellow_cards when 'red_cards' then red_cards when 'clean_sheets' then clean_sheets when 'motm' then motm else 0 end metric_value from base
)
select jsonb_build_object('metric',p_metric,'scope_type',p_scope_type,'scope_id',p_scope_id,'methodology','Sum of verified SKOR tournament-player statistics inside the selected Institution scope.','rows',coalesce((select jsonb_agg(to_jsonb(x) order by metric_value desc,full_name) from (select * from scored where metric_value>0 order by metric_value desc,full_name limit greatest(1,least(coalesce(p_limit,20),100))) x),'[]'::jsonb))
$$;

create or replace function public.public_institution_historical_report(p_slug text,p_academic_session_id uuid default null)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with ip as (select id,sport_organization_id from public.institution_profiles where slug=p_slug and status='active'), scoped as (
 select * from public.institution_competition_scopes where institution_id=(select id from ip) and (p_academic_session_id is null or academic_session_id=p_academic_session_id)
), linked_matches as (
 select distinct m.* from public.matches m join scoped s on s.competition_id=m.competition_id or s.tournament_id=m.tournament_id
), reps as (select * from public.institution_external_representations where institution_id=(select id from ip) and verification_status='verified')
select jsonb_build_object(
 'athletes',(select count(distinct sport_person_id) from public.institution_academic_memberships where institution_id=(select id from ip) and (p_academic_session_id is null or academic_session_id=p_academic_session_id)),
 'sports',(select count(distinct platform_sport_id) from public.institution_sport_activations where institution_id=(select id from ip) and (p_academic_session_id is null or academic_session_id=p_academic_session_id)),
 'competitions',(select count(*) from scoped),'matches',(select count(*) from linked_matches),
 'completed_matches',(select count(*) from linked_matches where status in ('completed','finished','full_time')),
 'records',(select count(*) from public.sport_record_events where institution_id=(select id from ip) and status='current' and (p_academic_session_id is null or academic_session_id=p_academic_session_id)),
 'milestones',(select count(*) from public.sport_achievements where institution_id=(select id from ip) and achievement_type='milestone' and verification_status='verified' and (p_academic_session_id is null or academic_session_id=p_academic_session_id)),
 'external_representations',(select count(*) from reps),
 'external_medals',(select count(*) from public.game_medals gm join reps r on r.game_id=gm.game_id and r.game_institution_id=gm.institution_id),
 'faculties',(select count(*) from public.institution_units where institution_id=(select id from ip) and unit_type='faculty' and status='active'),
 'departments',(select count(*) from public.institution_units where institution_id=(select id from ip) and unit_type='department' and status='active'),
 'calculation_version','institution-v1-phase3','calculated_at',now()
)
$$;

revoke execute on function public.public_institution_leaderboards(text,text,text,text,integer),public.public_institution_historical_report(text,uuid) from public;
grant execute on function public.public_institution_leaderboards(text,text,text,text,integer),public.public_institution_historical_report(text,uuid) to anon,authenticated;
