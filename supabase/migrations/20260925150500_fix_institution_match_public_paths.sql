-- V74.6.66: canonical institution fixture/result links must open MatchDay.
-- The frontend canonical match detail route is /matches/:matchId, not /match-centre/:matchId.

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
