-- Phase 6 public-safe network RPCs. All responses omit private student and contact data.

create or replace function public.public_institution_directory(
  p_country text default null,
  p_region text default null,
  p_institution_type text default null,
  p_sport_slug text default null,
  p_limit integer default 24,
  p_offset integer default 0
) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with filtered as (
 select ip.id,ip.public_slug,ip.institution_type,ip.cover_media_asset_id,
        so.id sport_organization_id,so.name,so.short_name,so.logo_url,so.country,so.state,
        count(distinct iam.sport_person_id) athlete_count,
        count(distinct tsl.team_id) team_count,
        count(distinct ics.competition_id) competition_count,
        count(distinct isa.platform_sport_id) sport_count,
        max(a.session_code) filter(where a.is_current) active_session,
        bool_or(ier.id is not null) has_external_representation
 from public.institution_profiles ip
 join public.sport_organizations so on so.id=ip.sport_organization_id
 left join public.institution_academic_memberships iam on iam.institution_id=ip.id and iam.status in ('active','graduated','transferred')
 left join public.team_sport_organization_links tsl on tsl.institution_id=ip.id
 left join public.institution_competition_scopes ics on ics.institution_id=ip.id
 left join public.institution_sport_activations isa on isa.institution_id=ip.id and isa.status='active'
 left join public.platform_sports ps on ps.id=isa.platform_sport_id
 left join public.academic_sessions a on a.institution_id=ip.id
 left join public.institution_external_representations ier on ier.institution_id=ip.id and ier.verification_status='verified'
 where ip.status='active' and ip.public_slug is not null
   and (p_country is null or lower(so.country)=lower(p_country))
   and (p_region is null or lower(so.state)=lower(p_region))
   and (p_institution_type is null or ip.institution_type=p_institution_type)
   and (p_sport_slug is null or lower(ps.slug)=lower(p_sport_slug))
 group by ip.id,so.id
), page as (select * from filtered order by name limit greatest(1,least(coalesce(p_limit,24),50)) offset greatest(coalesce(p_offset,0),0))
select jsonb_build_object(
 'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'public_slug',public_slug,'canonical_path','/'||public_slug,'institution_type',institution_type,'sport_organization_id',sport_organization_id,'name',name,'short_name',short_name,'logo_url',logo_url,'cover_media_asset_id',cover_media_asset_id,'country',country,'region',state,'athlete_count',athlete_count,'team_count',team_count,'competition_count',competition_count,'sport_count',sport_count,'active_session',active_session,'has_external_representation',has_external_representation) order by name) from page),'[]'::jsonb),
 'total',(select count(*) from filtered),
 'coverage_note','Directory lists only active Institutions onboarded to SKOR. Counts describe recorded coverage, not sporting superiority.'
);
$$;

create or replace function public.public_institution_comparison(
 p_slugs text[], p_session_code text default null, p_sport_slug text default null
) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with institutions as (
 select ip.id,ip.public_slug,ip.slug,ip.institution_type,so.name,so.short_name,so.logo_url
 from public.institution_profiles ip join public.sport_organizations so on so.id=ip.sport_organization_id
 where ip.status='active' and (ip.public_slug=any(p_slugs) or ip.slug=any(p_slugs))
), metrics as (
 select i.*,
   count(distinct iam.sport_person_id) filter(where p_session_code is null or a.session_code=p_session_code) athletes,
   count(distinct tsl.team_id) filter(where p_sport_slug is null or ps.slug=p_sport_slug) teams,
   count(distinct ics.competition_id) filter(where p_session_code is null or acs.session_code=p_session_code) competitions,
   count(distinct isa.platform_sport_id) sports,
   count(distinct ier.id) filter(where ier.verification_status='verified') verified_external_representations
 from institutions i
 left join public.institution_academic_memberships iam on iam.institution_id=i.id
 left join public.academic_sessions a on a.id=iam.academic_session_id
 left join public.team_sport_organization_links tsl on tsl.institution_id=i.id
 left join public.platform_sports ps on ps.id=tsl.platform_sport_id
 left join public.institution_competition_scopes ics on ics.institution_id=i.id
 left join public.academic_sessions acs on acs.id=ics.academic_session_id
 left join public.institution_sport_activations isa on isa.institution_id=i.id and isa.status='active'
 left join public.institution_external_representations ier on ier.institution_id=i.id
 group by i.id,i.public_slug,i.slug,i.institution_type,i.name,i.short_name,i.logo_url
)
select jsonb_build_object(
 'institutions',coalesce(jsonb_agg(to_jsonb(metrics) order by name),'[]'::jsonb),
 'scope',jsonb_build_object('session_code',p_session_code,'sport_slug',p_sport_slug),
 'coverage',jsonb_build_object('institution_count',count(*),'coverage_basis','SKOR-recorded canonical Institution data'),
 'interpretation','Registration and activity counts describe SKOR data coverage. They do not determine which Institution is better.'
) from metrics;
$$;

create or replace function public.public_network_schedule(
 p_date date default current_date,p_sport_slug text default null,p_institution_slug text default null,p_status text default null,p_limit integer default 50,p_offset integer default 0
) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with rows as (
 select 'match'::text source_type,m.id::text source_id,m.match_date event_date,m.match_time start_time,m.status,
        coalesce(ps.slug,lower(c.sport)) sport_slug,coalesce(ps.name,c.sport) sport_name,
        c.id::text competition_id,c.name competition_name,c.slug competition_slug,
        m.home_team_name,m.away_team_name,m.home_score::numeric,m.away_score::numeric,m.venue,
        ip.public_slug institution_slug,('/matches/'||m.id)::text public_path,
        m.publication_status,m.updated_at
 from public.matches m
 join public.competitions c on c.id=m.competition_id
 left join public.platform_sports ps on ps.id=c.platform_sport_id
 left join public.institution_competition_scopes ics on ics.competition_id=m.competition_id
 left join public.institution_profiles ip on ip.id=ics.institution_id
 where m.match_date=p_date and c.is_public=true
   and (p_sport_slug is null or lower(coalesce(ps.slug,c.sport))=lower(p_sport_slug))
   and (p_institution_slug is null or ip.public_slug=p_institution_slug or ip.slug=p_institution_slug)
   and (p_status is null or lower(m.status)=lower(p_status))
 union all
 select 'game_event',ge.id::text,ge.event_date,ge.start_time,ge.status,
        ps.slug,ps.name,null::text,g.name,null::text,ge.home_name,ge.away_name,ge.home_score,ge.away_score,
        ge.venue_area,ip.public_slug,coalesce(ier.public_path,'/gatig')::text,'published',ge.updated_at
 from public.game_events ge
 join public.multi_sport_games g on g.id=ge.game_id and g.is_public=true
 left join public.game_sports gs on gs.id=ge.sport_id
 left join public.platform_sports ps on ps.id=gs.platform_sport_id
 left join public.institution_external_representations ier on ier.game_id=ge.game_id and (ier.game_institution_id=ge.home_institution_id or ier.game_institution_id=ge.away_institution_id)
 left join public.institution_profiles ip on ip.id=ier.institution_id
 where ge.event_date=p_date
   and (p_sport_slug is null or lower(ps.slug)=lower(p_sport_slug))
   and (p_institution_slug is null or ip.public_slug=p_institution_slug or ip.slug=p_institution_slug)
   and (p_status is null or lower(ge.status)=lower(p_status))
), page as (select * from rows order by event_date,start_time nulls last limit greatest(1,least(coalesce(p_limit,50),100)) offset greatest(coalesce(p_offset,0),0))
select jsonb_build_object('date',p_date,'items',coalesce((select jsonb_agg(to_jsonb(page) order by event_date,start_time nulls last) from page),'[]'::jsonb),'total',(select count(*) from rows),'source_note','Uses canonical SKOR matches and multi-sport game events.');
$$;

create or replace function public.public_network_results(
 p_sport_slug text default null,p_institution_slug text default null,p_date_from date default null,p_date_to date default null,p_limit integer default 50,p_offset integer default 0
) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with rows as (
 select m.id::text match_id,m.match_date,m.status,coalesce(ps.slug,lower(c.sport)) sport_slug,c.id::text competition_id,c.name competition_name,
 m.home_team_name,m.away_team_name,m.home_score,m.away_score,m.result_type,m.publication_status,m.final_score_confirmation_status,m.updated_at,
 ip.public_slug institution_slug,('/matches/'||m.id)::text public_path
 from public.matches m join public.competitions c on c.id=m.competition_id
 left join public.platform_sports ps on ps.id=c.platform_sport_id
 left join public.institution_competition_scopes ics on ics.competition_id=m.competition_id
 left join public.institution_profiles ip on ip.id=ics.institution_id
 where c.is_public=true and lower(m.status) in ('completed','finished','full_time','ft') and coalesce(m.publication_status,'published')='published'
 and (p_date_from is null or m.match_date>=p_date_from) and (p_date_to is null or m.match_date<=p_date_to)
 and (p_sport_slug is null or lower(coalesce(ps.slug,c.sport))=lower(p_sport_slug))
 and (p_institution_slug is null or ip.public_slug=p_institution_slug or ip.slug=p_institution_slug)
), page as (select * from rows order by match_date desc,updated_at desc limit greatest(1,least(coalesce(p_limit,50),100)) offset greatest(coalesce(p_offset,0),0))
select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page) order by match_date desc,updated_at desc) from page),'[]'::jsonb),'total',(select count(*) from rows),'coverage_note','Published SKOR-recorded results only.');
$$;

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
 select a.entity_type,a.entity_id,a.alias,'Alias match',case when a.entity_type='institution' then '/'||(select ip.public_slug from public.institution_profiles ip where ip.id::text=a.entity_id) else null end,null,similarity(a.normalized_alias,(select value from q))+0.15
 from public.network_search_aliases a where a.status='active'
), filtered as (select distinct on(entity_type,entity_id) * from candidates where score>0.08 and (p_types is null or entity_type=any(p_types)) order by entity_type,entity_id,score desc), page as (select * from filtered order by score desc,title limit greatest(1,least(coalesce(p_limit,20),50)))
select jsonb_build_object('query',p_query,'items',coalesce(jsonb_agg(to_jsonb(page) order by score desc,title),'[]'::jsonb),'ranking_note','Search relevance is not a sporting performance ranking.') from page;
$$;

create or replace function public.public_network_athletes(
 p_sport_slug text default null,p_position text default null,p_institution_slug text default null,p_verified_only boolean default false,p_limit integer default 24,p_offset integer default 0
) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with rows as (
 select distinct sp.id sport_person_id,sp.public_code,sp.full_name,coalesce(pp.photo_url,sp.photo_url) photo_url,pp.public_slug,pp.primary_position,
 ps.slug sport_slug,ps.name sport_name,ip.public_slug institution_slug,so.name institution_name,iam.academic_session_id,
 pp.verification_status,coalesce(pp.career_appearances,0) recorded_appearances
 from public.sport_people sp join public.player_profiles pp on pp.sport_person_id=sp.id and pp.is_public=true
 left join public.platform_sports ps on ps.id=pp.primary_sport_id
 left join public.institution_academic_memberships iam on iam.sport_person_id=sp.id and iam.is_primary=true
 left join public.institution_profiles ip on ip.id=iam.institution_id and ip.status='active'
 left join public.sport_organizations so on so.id=ip.sport_organization_id
 where sp.status='active' and (p_sport_slug is null or ps.slug=p_sport_slug) and (p_position is null or lower(pp.primary_position)=lower(p_position))
 and (p_institution_slug is null or ip.public_slug=p_institution_slug or ip.slug=p_institution_slug)
 and (not p_verified_only or pp.verification_status in ('verified','official'))
), page as (select * from rows order by full_name limit greatest(1,least(coalesce(p_limit,24),50)) offset greatest(coalesce(p_offset,0),0))
select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page) order by full_name) from page),'[]'::jsonb),'total',(select count(*) from rows),'ordering_note','Alphabetical discovery results. This is not a ranking.','privacy_note','Private academic and contact fields are excluded.');
$$;

create or replace function public.public_network_rankings(p_methodology_key text,p_period_key text default null,p_limit integer default 50)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with selected as (
 select r.id run_id,r.period_key,r.period_starts_on,r.period_ends_on,r.coverage,r.calculated_at,r.calculation_version,m.methodology_key,m.version methodology_version,m.name,m.description,m.factors,m.minimum_participation,m.verification_required,m.coverage_rule,ps.slug sport_slug
 from public.network_ranking_runs r join public.network_ranking_methodologies m on m.id=r.methodology_id left join public.platform_sports ps on ps.id=m.platform_sport_id
 where m.methodology_key=p_methodology_key and m.status='active' and r.status='completed' and (p_period_key is null or r.period_key=p_period_key)
 order by r.calculated_at desc limit 1
), entries as (select e.* from public.network_ranking_entries e join selected s on s.run_id=e.run_id order by e.rank limit greatest(1,least(coalesce(p_limit,50),100)))
select jsonb_build_object('methodology',coalesce((select to_jsonb(s)-'run_id' from selected s),'{}'::jsonb),'entries',coalesce((select jsonb_agg(to_jsonb(e) order by e.rank) from entries e),'[]'::jsonb),'type','ranking') ;
$$;

create or replace function public.public_network_leaderboard(p_leaderboard_key text,p_period_key text default null,p_limit integer default 50)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
select jsonb_build_object('definition',to_jsonb(d),'period_key',p_period_key,'rows',coalesce((
 select jsonb_agg(x order by (x->>'value')::numeric desc) from (
  select jsonb_build_object('sport_person_id',sp.id,'name',sp.full_name,'public_code',sp.public_code,'public_path','/players/'||coalesce(pp.public_slug,pp.id),'value',sum(pmr.goals),'appearances',count(*) filter(where coalesce(pmr.appearance,true)),'verified_records',count(*),'coverage',jsonb_build_object('records',count(*),'source','player_match_records')) x
  from public.player_match_records pmr join public.player_profiles pp on pp.id=pmr.profile_id join public.sport_people sp on sp.id=pp.sport_person_id
  where d.metric_key='goals' and pmr.verification_status in ('verified','official') and pmr.appearance_confirmed=true
  group by sp.id,sp.full_name,sp.public_code,pp.public_slug,pp.id having count(*) filter(where coalesce(pmr.appearance,true))>=d.minimum_participation
  order by sum(pmr.goals) desc,sp.full_name limit greatest(1,least(coalesce(p_limit,50),100))
 ) z),'[]'::jsonb),'type','leaderboard','coverage_note',d.coverage_note)
from public.network_leaderboard_definitions d where d.leaderboard_key=p_leaderboard_key and d.status='active';
$$;

create or replace function public.public_institution_network_h2h(p_left_slug text,p_right_slug text,p_sport_slug text default null)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with institutions as (
 select ip.id,ip.public_slug,so.id org_id,so.name from public.institution_profiles ip join public.sport_organizations so on so.id=ip.sport_organization_id
 where ip.status='active' and (ip.public_slug in(p_left_slug,p_right_slug) or ip.slug in(p_left_slug,p_right_slug))
), teams_map as (select distinct i.public_slug,i.name,l.team_id from institutions i join public.team_sport_organization_links l on l.institution_id=i.id), meetings as (
 select m.*,h.public_slug home_institution,a.public_slug away_institution,c.name competition_name,coalesce(ps.slug,lower(c.sport)) sport_slug
 from public.matches m join teams_map h on h.team_id=m.home_team_id join teams_map a on a.team_id=m.away_team_id join public.competitions c on c.id=m.competition_id left join public.platform_sports ps on ps.id=c.platform_sport_id
 where h.public_slug<>a.public_slug and h.public_slug in(p_left_slug,p_right_slug) and a.public_slug in(p_left_slug,p_right_slug) and coalesce(m.publication_status,'published')='published' and (p_sport_slug is null or lower(coalesce(ps.slug,c.sport))=lower(p_sport_slug))
)
select jsonb_build_object('left',p_left_slug,'right',p_right_slug,'sport_slug',p_sport_slug,'meetings',count(*),'left_wins',count(*) filter(where (home_institution=p_left_slug and home_score>away_score) or (away_institution=p_left_slug and away_score>home_score)),'draws',count(*) filter(where home_score=away_score),'right_wins',count(*) filter(where (home_institution=p_right_slug and home_score>away_score) or (away_institution=p_right_slug and away_score>home_score)),'recent_meetings',coalesce(jsonb_agg(jsonb_build_object('match_id',id,'date',match_date,'competition',competition_name,'home',home_team_name,'away',away_team_name,'home_score',home_score,'away_score',away_score,'path','/matches/'||id) order by match_date desc) filter(where id is not null),'[]'::jsonb),'coverage_note','Canonical team-to-organisation links and published SKOR matches only.') from meetings;
$$;

create or replace function public.public_network_opportunities(p_sport_slug text default null,p_type text default null,p_limit integer default 24,p_offset integer default 0)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with rows as (select o.id,o.title,o.opportunity_type,o.position_event,o.location,o.deadline,o.requirements,o.description,o.verification_status,ps.slug sport_slug,ps.name sport_name,so.name organization_name
from public.recruitment_opportunities o left join public.platform_sports ps on ps.id=o.platform_sport_id left join public.sport_organizations so on so.id=o.organization_id
where o.status='published' and o.verification_status='verified' and (o.deadline is null or o.deadline>=now()) and (p_sport_slug is null or ps.slug=p_sport_slug) and (p_type is null or o.opportunity_type=p_type)), page as (select * from rows order by deadline nulls last, title limit greatest(1,least(coalesce(p_limit,24),50)) offset greatest(coalesce(p_offset,0),0))
select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page) order by deadline nulls last,title) from page),'[]'::jsonb),'total',(select count(*) from rows),'verification_note','Only published and verified opportunities are listed.');
$$;

create or replace function public.my_skor_network_feed(p_limit integer default 30,p_before timestamptz default null)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with me as (select (select auth.uid())::text user_id), follows as (select ef.entity_type,ef.entity_id from public.entity_follows ef,me where ef.user_id=me.user_id), items as (
 select f.id::text id,f.activity_type category,f.title,f.summary,f.public_path,f.published_at occurred_at,f.target_type entity_type,f.target_id entity_id
 from public.institution_activity_feed f join follows x on (x.entity_type='institution' and x.entity_id=f.institution_id::text) or (x.entity_type='unit' and x.entity_id=f.unit_id::text)
 where f.visibility='public' and (p_before is null or f.published_at<p_before)
 union all
 select n.id::text,lower(n.type),n.title,n.body,n.action_url,n.created_at,n.entity_type,n.entity_id from public.app_notifications n,me where n.user_id::text=me.user_id and (p_before is null or n.created_at<p_before)
), page as(select * from items order by occurred_at desc limit greatest(1,least(coalesce(p_limit,30),100)))
select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(page) order by occurred_at desc),'[]'::jsonb),'next_cursor',min(occurred_at)) from page where (select user_id from me) is not null;
$$;

do $$ begin
 execute 'revoke all on function public.public_institution_directory(text,text,text,text,integer,integer), public.public_institution_comparison(text[],text,text), public.public_network_schedule(date,text,text,text,integer,integer), public.public_network_results(text,text,date,date,integer,integer), public.public_network_search(text,text[],integer), public.public_network_athletes(text,text,text,boolean,integer,integer), public.public_network_rankings(text,text,integer), public.public_network_leaderboard(text,text,integer), public.public_institution_network_h2h(text,text,text), public.public_network_opportunities(text,text,integer,integer), public.my_skor_network_feed(integer,timestamptz) from public';
end $$;
grant execute on function public.public_institution_directory(text,text,text,text,integer,integer), public.public_institution_comparison(text[],text,text), public.public_network_schedule(date,text,text,text,integer,integer), public.public_network_results(text,text,date,date,integer,integer), public.public_network_search(text,text[],integer), public.public_network_athletes(text,text,text,boolean,integer,integer), public.public_network_rankings(text,text,integer), public.public_network_leaderboard(text,text,integer), public.public_institution_network_h2h(text,text,text), public.public_network_opportunities(text,text,integer,integer) to anon,authenticated;
grant execute on function public.my_skor_network_feed(integer,timestamptz) to authenticated;

comment on function public.public_institution_comparison(text[],text,text) is 'Coverage-aware comparison. Activity counts are never labelled as sporting superiority.';
comment on function public.public_network_search(text,text[],integer) is 'Canonical public search. Private student/contact fields are excluded.';
