-- Phase 6 completion fixes: canonical search presentation, trending and an honest initial ranking run.

create or replace function public.public_network_search(p_query text,p_types text[] default null,p_limit integer default 20)
returns jsonb language sql stable security definer set search_path=pg_catalog,public,extensions as $$
with q as (select lower(trim(p_query)) value), candidates as (
 select 'institution' entity_type,ip.id::text entity_id,so.name title,coalesce(so.short_name,'Institution') subtitle,'/'||ip.public_slug public_path,so.logo_url image_url,
 greatest(similarity(lower(so.name),(select value from q)),similarity(lower(coalesce(so.short_name,'')),(select value from q)),similarity(lower(ip.public_slug),(select value from q))) score
 from public.institution_profiles ip join public.sport_organizations so on so.id=ip.sport_organization_id where ip.status='active' and ip.public_slug is not null
 union all
 select 'athlete',sp.id::text,sp.full_name,coalesce(pp.primary_position,'Athlete'),'/players/'||coalesce(pp.public_slug,pp.id),coalesce(pp.photo_url,sp.photo_url),similarity(lower(sp.full_name),(select value from q))
 from public.sport_people sp join public.player_profiles pp on pp.sport_person_id=sp.id and pp.is_public=true where sp.status='active'
 union all
 select 'competition',c.id::text,c.name,coalesce(ps.name,c.sport),'/tournament/'||c.slug,c.logo_url,similarity(lower(c.name),(select value from q))
 from public.competitions c left join public.platform_sports ps on ps.id=c.platform_sport_id where c.is_public=true
 union all
 select a.entity_type,a.entity_id,
 case when a.entity_type='institution' then coalesce((select so.name from public.institution_profiles ip join public.sport_organizations so on so.id=ip.sport_organization_id where ip.id::text=a.entity_id),a.alias) else a.alias end,
 case when a.entity_type='institution' then 'Matched alias: '||a.alias else 'Alias match' end,
 case when a.entity_type='institution' then '/'||(select ip.public_slug from public.institution_profiles ip where ip.id::text=a.entity_id) else null end,null,similarity(a.normalized_alias,(select value from q))+0.15
 from public.network_search_aliases a where a.status='active'
), filtered as (select distinct on(entity_type,entity_id) * from candidates where score>0.08 and (p_types is null or entity_type=any(p_types)) order by entity_type,entity_id,score desc), page as (select * from filtered order by score desc,title limit greatest(1,least(coalesce(p_limit,20),50)))
select jsonb_build_object('query',p_query,'items',coalesce(jsonb_agg(to_jsonb(page) order by score desc,title),'[]'::jsonb),'ranking_note','Search relevance is not a sporting performance ranking.') from page;
$$;
revoke all on function public.public_network_search(text,text[],integer) from public;
grant execute on function public.public_network_search(text,text[],integer) to anon,authenticated;

create or replace function public.public_network_trending_athletes(p_days integer default 30,p_limit integer default 12)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with performance as (
 select sp.id sport_person_id,sp.full_name,sp.public_code,coalesce(pp.photo_url,sp.photo_url) photo_url,pp.public_slug,pp.primary_position,ps.name sport_name,
 count(distinct pmr.match_id) verified_matches,sum(coalesce(pmr.goals,0)) goals,sum(coalesce(pmr.assists,0)) assists,
 count(*) filter(where pmr.player_of_match) motm,
 (sum(coalesce(pmr.goals,0))*10+sum(coalesce(pmr.assists,0))*7+count(*) filter(where pmr.player_of_match)*12+count(distinct pmr.match_id)*2)::numeric trend_score,
 max(pmr.updated_at) latest_activity
 from public.player_match_records pmr join public.player_profiles pp on pp.id=pmr.profile_id and pp.is_public=true join public.sport_people sp on sp.id=pp.sport_person_id and sp.status='active' left join public.platform_sports ps on ps.id=pp.primary_sport_id
 where pmr.verification_status in ('verified','official') and pmr.updated_at>=now()-make_interval(days=>greatest(1,least(coalesce(p_days,30),90)))
 group by sp.id,sp.full_name,sp.public_code,sp.photo_url,pp.photo_url,pp.public_slug,pp.primary_position,ps.name
), ranked as (select *,dense_rank() over(order by trend_score desc,latest_activity desc,full_name) trend_rank from performance where verified_matches>0)
select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('sport_person_id',sport_person_id,'full_name',full_name,'public_code',public_code,'photo_url',photo_url,'public_path','/players/'||coalesce(public_slug,sport_person_id::text),'primary_position',primary_position,'sport_name',sport_name,'verified_matches',verified_matches,'goals',goals,'assists',assists,'motm',motm,'trend_score',trend_score,'trend_rank',trend_rank,'reason',concat_ws(' · ',verified_matches||' verified matches',nullif(goals,0)||' goals',nullif(assists,0)||' assists',nullif(motm,0)||' MOTM')) order by trend_rank),'[]'::jsonb),'period_days',p_days,'label','Trending on SKOR','method_note','Recent verified performance drives the score. Page views are not used.')
from (select * from ranked order by trend_rank limit greatest(1,least(coalesce(p_limit,12),50))) x;
$$;
revoke all on function public.public_network_trending_athletes(integer,integer) from public;
grant execute on function public.public_network_trending_athletes(integer,integer) to anon,authenticated;

create or replace function public.public_network_rankings(p_methodology_key text,p_period_key text default null,p_limit integer default 50)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with methodology as (
 select m.*,ps.slug sport_slug from public.network_ranking_methodologies m left join public.platform_sports ps on ps.id=m.platform_sport_id where m.methodology_key=p_methodology_key and m.status='active' order by m.published_at desc,m.created_at desc limit 1
), selected as (
 select r.id run_id,r.period_key,r.period_starts_on,r.period_ends_on,r.coverage,r.calculated_at,r.calculation_version from public.network_ranking_runs r join methodology m on m.id=r.methodology_id where r.status='completed' and (p_period_key is null or r.period_key=p_period_key) order by r.calculated_at desc limit 1
), entries as (select e.* from public.network_ranking_entries e join selected s on s.run_id=e.run_id order by e.rank limit greatest(1,least(coalesce(p_limit,50),100)))
select jsonb_build_object('methodology',coalesce((select jsonb_build_object('methodology_key',m.methodology_key,'methodology_version',m.version,'name',m.name,'description',m.description,'factors',m.factors,'minimum_participation',m.minimum_participation,'verification_required',m.verification_required,'coverage_rule',m.coverage_rule,'sport_slug',m.sport_slug,'period_key',s.period_key,'period_starts_on',s.period_starts_on,'period_ends_on',s.period_ends_on,'coverage',s.coverage,'calculated_at',s.calculated_at,'calculation_version',s.calculation_version) from methodology m left join selected s on true),'{}'::jsonb),'entries',coalesce((select jsonb_agg(to_jsonb(e) order by e.rank) from entries e),'[]'::jsonb),'type','ranking');
$$;
revoke all on function public.public_network_rankings(text,text,integer) from public;
grant execute on function public.public_network_rankings(text,text,integer) to anon,authenticated;

insert into public.network_ranking_runs(methodology_id,period_key,scope,inputs,coverage,status,calculation_version,source_revision,calculated_at)
select id,'2026/27','{"network":"skor_institutions","sport":"football"}'::jsonb,'{"source":"published verified matches","factors":["verified_results","result_points_rate","recent_form"]}'::jsonb,
jsonb_build_object('active_institutions',(select count(*) from public.institution_profiles where status='active'),'eligible_institutions',0,'note','No active Institution currently meets the three-match verified minimum.'),'completed',1,'phase6-initial-'||current_date,now()
from public.network_ranking_methodologies where methodology_key='institution-football' and version='1.0'
on conflict(methodology_id,period_key,calculation_version) do nothing;

notify pgrst, 'reload schema';
