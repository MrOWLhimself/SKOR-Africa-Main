create view private.waug_public_events with(security_invoker=true) as
select e.id,e.game_id,e.sport_id,e.title,e.event_type,e.category,e.gender,e.stage,e.event_date,e.start_time,e.status,e.verification_status,e.venue_id,e.venue_area,e.is_medal_event,e.home_institution_id,e.away_institution_id,e.winner_institution_id,e.home_athlete_id,e.away_athlete_id,e.winner_athlete_id,e.home_name,e.away_name,e.source_match_id,e.next_event_id,e.next_slot,e.group_id,e.published_at,e.result_revision,
 s.name sport_name,s.slug sport_slug,v.name venue_name,
 case when (e.verification_status='official' and e.published_at is not null) or e.status='live' then e.home_score end home_score,
 case when (e.verification_status='official' and e.published_at is not null) or e.status='live' then e.away_score end away_score,
 case when e.verification_status='official' and e.published_at is not null then e.result_text end result_text,
 case when e.verification_status='official' and e.published_at is not null then e.result_method end result_method,
 case when e.verification_status='official' and e.published_at is not null then coalesce((select jsonb_agg(jsonb_build_object('athlete_id',p->>'athlete_id','institution_id',coalesce(a.institution_id::text,p->>'institution_id'),'name',coalesce(a.full_name,i.name),'institution',coalesce(ai.name,i.name),'position',p->>'position','mark',p->>'mark','unit',p->>'unit','status_code',p->>'status_code','medal',p->>'medal','record',p->>'record','wind',p->>'wind','lane',p->>'lane','qualified',p->>'qualified','attempts',p->'attempts','statistics',p->'statistics')) from jsonb_array_elements(coalesce(e.score_detail->'performances','[]')) p left join public.game_athletes a on a.id=nullif(p->>'athlete_id','')::uuid and a.game_id=e.game_id left join public.game_institutions i on i.id=nullif(p->>'institution_id','')::uuid and i.game_id=e.game_id left join public.game_institutions ai on ai.id=a.institution_id),'[]'::jsonb) else '[]'::jsonb end performances,
 case when (e.verification_status='official' and e.published_at is not null) or e.status='live' then coalesce(e.score_detail->'units','[]') else '[]'::jsonb end units
from public.game_events e join public.multi_sport_games g on g.id=e.game_id and g.slug='waug-2026' and g.is_public join public.game_sports s on s.id=e.sport_id left join public.game_venues v on v.id=e.venue_id;
revoke all on private.waug_public_events from public,anon,authenticated;

create function private.waug_medals(p_sport uuid default null,p_gender text default null) returns jsonb language sql stable security definer set search_path='' as $$
 with totals as (
 select i.id institution_id,i.name institution_name,i.short_name,i.logo_url,i.country_name,
 count(*) filter(where m.medal='gold')::int gold,count(*) filter(where m.medal='silver')::int silver,count(*) filter(where m.medal='bronze')::int bronze,count(*)::int total
 from public.game_medals m join public.game_events e on e.id=m.event_id and e.verification_status='official' and e.published_at is not null and e.is_medal_event join public.multi_sport_games g on g.id=m.game_id and g.slug='waug-2026' and g.is_public join public.game_institutions i on i.id=m.institution_id
 where (p_sport is null or m.sport_id=p_sport) and (p_gender is null or lower(e.gender)=lower(p_gender)) group by i.id)
 select coalesce(jsonb_agg(to_jsonb(r) order by gold desc,silver desc,bronze desc,institution_name),'[]'::jsonb) from(select dense_rank() over(order by gold desc,silver desc,bronze desc)::int rank_position,t.* from totals t)r;
$$;
revoke all on function private.waug_medals(uuid,text) from public;

create function public.waug_public_v1(p_section text default 'home',p_filters jsonb default '{}',p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g public.multi_sport_games%rowtype; sid uuid; iid uuid; aid uuid; eid uuid; dt date; filter_gender text; q text; st text; vid uuid; rows jsonb:='[]'; total bigint:=0; today date:=(now() at time zone 'Africa/Lagos')::date; base jsonb; begin
 select * into g from public.multi_sport_games where slug='waug-2026' and is_public; if not found then return jsonb_build_object('game',null,'rows','[]'::jsonb); end if;
 if octet_length(p_filters::text)>4000 then raise exception 'Filters are too large'; end if;
 sid:=nullif(p_filters->>'sport_id','')::uuid; iid:=nullif(p_filters->>'institution_id','')::uuid; aid:=nullif(p_filters->>'athlete_id','')::uuid; eid:=nullif(p_filters->>'event_id','')::uuid; vid:=nullif(p_filters->>'venue_id','')::uuid;
 dt:=nullif(p_filters->>'date','')::date; filter_gender:=nullif(p_filters->>'gender',''); st:=nullif(p_filters->>'status',''); q:=left(coalesce(p_filters->>'search',''),100);
 base:=jsonb_build_object('game',jsonb_build_object('id',g.id,'name',g.name,'short_name',g.short_name,'start_date',g.start_date,'end_date',g.end_date,'primary_venue',g.primary_venue,'timezone',g.timezone,'logo_url',g.logo_url,'medal_rule_status',g.medal_rule_status,'official_website_url',g.brand_config->>'official_website_url','partner_attribution',g.brand_config->>'partner_attribution'),'today',today);
 if p_section='lookup' then
 return base||jsonb_build_object('sports',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'slug',slug,'engine_type',engine_type,'participant_mode',participant_mode) order by display_order,name) from public.game_sports where game_id=g.id and status not in ('draft','cancelled')),'[]'::jsonb),'institutions',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'short_name',short_name,'country_name',country_name,'logo_url',logo_url,'slug',coalesce(registration_slug,id::text)) order by name) from public.game_institutions where game_id=g.id and status not in ('draft','rejected')),'[]'::jsonb),'venues',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)) from public.game_venues where game_id=g.id),'[]'::jsonb));
 elsif p_section='home' then
 return base||jsonb_build_object(
 'counts',jsonb_build_object('institutions',(select count(*) from public.game_institutions where game_id=g.id and status not in ('draft','rejected')),'athletes',(select count(*) from public.game_athletes where game_id=g.id and registration_status='approved'),'sports',(select count(*) from public.game_sports where game_id=g.id and status not in ('draft','cancelled')),'official_results',(select count(*) from private.waug_public_events where verification_status='official' and published_at is not null)),
 'live',coalesce((select jsonb_agg(to_jsonb(t)) from(select * from private.waug_public_events where status='live' order by start_time,id limit 8)t),'[]'::jsonb),
 'today_events',coalesce((select jsonb_agg(to_jsonb(t)) from(select * from private.waug_public_events where event_date=today order by start_time,id limit 8)t),'[]'::jsonb),
 'upcoming',coalesce((select jsonb_agg(to_jsonb(t)) from(select * from private.waug_public_events where event_date>=today and status in ('scheduled','upcoming','delayed') order by event_date,start_time,id limit 8)t),'[]'::jsonb),
 'results',coalesce((select jsonb_agg(to_jsonb(t)) from(select * from private.waug_public_events where verification_status='official' and published_at is not null order by published_at desc,id limit 8)t),'[]'::jsonb),
 'medals',private.waug_medals(),'athletes',(public.waug_public_v1('athletes','{}',0)->'rows'),'institutions',(public.waug_public_v1('institutions','{}',0)->'rows'),'records',(public.waug_public_v1('records','{}',0)->'rows'),'news',(public.waug_public_v1('news','{}',0)->'rows'));
 elsif p_section in ('schedule','results','live','event') then
 select count(*) into total from private.waug_public_events e where (sid is null or e.sport_id=sid) and (dt is null or e.event_date=dt) and (filter_gender is null or lower(e.gender)=lower(filter_gender)) and (vid is null or e.venue_id=vid) and (st is null or e.status=st) and (eid is null or e.id=eid) and (q='' or concat_ws(' ',e.title,e.home_name,e.away_name,e.sport_name) ilike '%'||q||'%')
 and (iid is null or iid in (e.home_institution_id,e.away_institution_id,e.winner_institution_id) or exists(select 1 from public.game_event_participants where event_id=e.id and institution_id=iid))
 and (aid is null or exists(select 1 from public.game_event_participants where event_id=e.id and athlete_id=aid))
 and (p_section<>'results' or (e.verification_status='official' and e.published_at is not null)) and (p_section<>'live' or e.status='live') and (coalesce(p_filters->>'medal_only','false')<>'true' or e.is_medal_event);
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select e.* from private.waug_public_events e where (sid is null or e.sport_id=sid) and (dt is null or e.event_date=dt) and (filter_gender is null or lower(e.gender)=lower(filter_gender)) and (vid is null or e.venue_id=vid) and (st is null or e.status=st) and (eid is null or e.id=eid) and (q='' or concat_ws(' ',e.title,e.home_name,e.away_name,e.sport_name) ilike '%'||q||'%')
 and (iid is null or iid in (e.home_institution_id,e.away_institution_id,e.winner_institution_id) or exists(select 1 from public.game_event_participants where event_id=e.id and institution_id=iid)) and (aid is null or exists(select 1 from public.game_event_participants where event_id=e.id and athlete_id=aid))
 and (p_section<>'results' or (e.verification_status='official' and e.published_at is not null)) and (p_section<>'live' or e.status='live') and (coalesce(p_filters->>'medal_only','false')<>'true' or e.is_medal_event)
 order by case when p_section='results' then e.published_at end desc,e.event_date,e.start_time,e.id limit 50 offset greatest(0,least(p_offset,100000)))t;
 elsif p_section='medals' then rows:=private.waug_medals(sid,filter_gender); total:=jsonb_array_length(rows);
 elsif p_section='sports' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select s.id,s.name,s.slug,s.engine_type,s.participant_mode,s.scoring_mode,s.rules,s.competition_id,s.tournament_id,(select count(*) from public.game_events where sport_id=s.id) events from public.game_sports s where game_id=g.id and status not in ('draft','cancelled') order by display_order,name limit 100)t; total:=jsonb_array_length(rows);
 elsif p_section='institutions' then
 select count(*) into total from public.game_institutions i where game_id=g.id and status not in ('draft','rejected') and (iid is null or id=iid) and concat_ws(' ',name,short_name,country_name) ilike '%'||q||'%';
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select i.id,i.name,i.short_name,i.logo_url,i.country_name,coalesce(i.registration_slug,i.id::text) slug,i.sport_organization_id,
 (select count(*) from public.game_athletes where institution_id=i.id and registration_status='approved') athletes,
 (select count(distinct sport_id) from public.game_institution_sport_entries where institution_id=i.id and status not in ('rejected','withdrawn')) sports,
 (select count(*) from public.game_institution_sport_entries where institution_id=i.id and status not in ('rejected','withdrawn')) teams,
 (select count(*) from public.game_medals m join public.game_events e on e.id=m.event_id where m.institution_id=i.id and e.verification_status='official' and e.published_at is not null) medals
 from public.game_institutions i where game_id=g.id and status not in ('draft','rejected') and (iid is null or id=iid) and concat_ws(' ',name,short_name,country_name) ilike '%'||q||'%' order by name,id limit 50 offset greatest(p_offset,0))t;
 elsif p_section='athletes' then
 select count(*) into total from public.game_athletes a join public.game_institutions i on i.id=a.institution_id where a.game_id=g.id and a.registration_status='approved' and (aid is null or a.id=aid) and (iid is null or a.institution_id=iid) and (sid is null or exists(select 1 from public.game_athlete_sport_entries where athlete_id=a.id and sport_id=sid) or exists(select 1 from public.game_event_participants ep join public.game_events e on e.id=ep.event_id where ep.athlete_id=a.id and e.sport_id=sid)) and concat_ws(' ',a.full_name,i.name,i.country_name) ilike '%'||q||'%';
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select a.id,a.full_name,a.photo_url,a.gender,a.institution_id,i.name institution_name,i.country_name,a.sport_person_id,
 (select coalesce(jsonb_agg(distinct jsonb_build_object('id',s.id,'name',s.name,'slug',s.slug,'bib',en.bib_number)),'[]'::jsonb) from public.game_athlete_sport_entries en join public.game_sports s on s.id=en.sport_id where en.athlete_id=a.id) sports,
 (select count(*) from public.game_medals m join public.game_events e on e.id=m.event_id where m.athlete_id=a.id and e.verification_status='official' and e.published_at is not null) medals
 from public.game_athletes a join public.game_institutions i on i.id=a.institution_id where a.game_id=g.id and a.registration_status='approved' and (aid is null or a.id=aid) and (iid is null or a.institution_id=iid)
 and (sid is null or exists(select 1 from public.game_athlete_sport_entries where athlete_id=a.id and sport_id=sid) or exists(select 1 from public.game_event_participants ep join public.game_events e on e.id=ep.event_id where ep.athlete_id=a.id and e.sport_id=sid)) and concat_ws(' ',a.full_name,i.name,i.country_name) ilike '%'||q||'%' order by full_name,a.id limit 50 offset greatest(p_offset,0))t;
 elsif p_section='records' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select e.id event_id,e.title,e.sport_name,e.sport_id,e.event_date,e.venue_name,p.value performance from private.waug_public_events e cross join lateral jsonb_array_elements(e.performances)p(value) where e.verification_status='official' and e.published_at is not null and p.value->>'record' in ('games_record','waug_2026_record') and (sid is null or e.sport_id=sid) and (iid is null or p.value->>'institution_id'=iid::text) and (aid is null or p.value->>'athlete_id'=aid::text) order by e.event_date desc,e.id limit 50 offset greatest(p_offset,0))t; total:=jsonb_array_length(rows);
 elsif p_section='news' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select id,title,slug,excerpt,cover_image_url,published_at from public.blog_posts where game_id=g.id and lower(status)='published' and (sid is null or gatig_sport_id=sid) and (iid is null or gatig_institution_id=iid) and (aid is null or gatig_athlete_id=aid) order by published_at desc,id limit 50 offset greatest(p_offset,0))t; total:=jsonb_array_length(rows);
 elsif p_section='standings' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select gs.group_id,gr.name group_name,gs.institution_id,i.name institution_name,gs.rank,gs.played,gs.won,gs.drawn,gs.lost,gs.points_for,gs.points_against,gs.score_difference,gs.table_points from public.game_group_standings gs join public.game_groups gr on gr.id=gs.group_id join public.game_institutions i on i.id=gs.institution_id where gs.game_id=g.id and (sid is null or gs.sport_id=sid) order by gr.name,gs.rank,i.name limit 200)t; total:=jsonb_array_length(rows);
 else raise exception 'Unsupported public section'; end if;
 return base||jsonb_build_object('rows',rows,'total',total);
end $$;
revoke all on function public.waug_public_v1(text,jsonb,integer) from public;
grant execute on function public.waug_public_v1(text,jsonb,integer) to anon,authenticated;

-- Keep legacy authority checks unchanged for every other Games edition.
create or replace function private.can_manage_game(target_game_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select case when private.is_waug_game(target_game_id) then private.waug_can(target_game_id,'admin') else
 exists(select 1 from public.multi_sport_games g where g.id=target_game_id and g.owner_user_id=auth.uid()) or exists(select 1 from public.game_staff gs where gs.game_id=target_game_id and gs.user_id=auth.uid() and gs.status='active') or private.current_user_is_admin() end;
$$;
-- The old demonstration snapshot bypassed RLS. Route WAUG through its safe projection.
do $$ declare def text; begin
 select pg_get_functiondef('public.gatig_public_snapshot(uuid)'::regprocedure) into def;
 def:=replace(def,'public.gatig_public_snapshot','private.gatig_public_snapshot_legacy'); execute def;
 revoke all on function private.gatig_public_snapshot_legacy(uuid) from public,anon,authenticated;
end $$;
create or replace function public.gatig_public_snapshot(p_game_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.is_waug_game(p_game_id) then public.waug_public_v1('home') else private.gatig_public_snapshot_legacy(p_game_id) end;
$$;

create index if not exists waug_events_filters_idx on public.game_events(game_id,event_date,sport_id,status);
create index if not exists waug_athletes_search_idx on public.game_athletes(game_id,institution_id,registration_status,full_name);
create index if not exists waug_medals_event_idx on public.game_medals(game_id,event_id,institution_id);
