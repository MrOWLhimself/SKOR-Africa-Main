-- Additive shared Games calendar. Detailed events and results remain separate.
alter table public.game_sports
 add column calendar_start_date date,
 add column calendar_end_date date,
 add column calendar_duration_days integer generated always as (calendar_end_date-calendar_start_date+1) stored,
 add column calendar_source_type text,
 add column calendar_verification_status text,
 add column calendar_source_reference text,
 add column programme_completed_at timestamptz,
 add constraint game_sport_calendar_dates check ((calendar_start_date is null and calendar_end_date is null) or (calendar_start_date is not null and calendar_end_date>=calendar_start_date)),
 add constraint game_sport_calendar_verification check(calendar_verification_status in ('provisional','confirmed')),
 add constraint game_sport_calendar_source check(calendar_source_type in ('official_organiser','organiser','other'));
alter table public.multi_sport_games add column competition_start_date date,add column closing_date date,
 add constraint games_competition_dates check(competition_start_date is null or closing_date>=competition_start_date);
create table public.game_calendar_activities(
 id uuid primary key default gen_random_uuid(),game_id uuid not null references public.multi_sport_games(id),
 slug text not null,title text not null,activity_type text not null check(activity_type in('meeting','ceremony','other')),
 activity_date date not null,start_time time,visibility text not null check(visibility in('public','operations')),
 status text not null default 'scheduled' check(status in('scheduled','delayed','postponed','cancelled','completed')),
 source_type text not null,verification_status text not null check(verification_status in('provisional','confirmed')),
 source_reference text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(game_id,slug));
create table public.game_data_readiness(
 game_id uuid not null references public.multi_sport_games(id),sport_id uuid not null references public.game_sports(id),
 requirement text not null check(requirement in('competition_format','institutions','athletes_rosters','groups','draws','event_programme','venue','technical_rules','results_official','verification_official')),
 status text not null default 'awaiting_waug' check(status in('received','partial','awaiting_waug','verified','imported')),
 notes text not null default '',updated_by uuid references auth.users(id),updated_at timestamptz not null default now(),primary key(sport_id,requirement));
alter table public.game_calendar_activities enable row level security;
alter table public.game_data_readiness enable row level security;
revoke all on public.game_calendar_activities,public.game_data_readiness from public,anon,authenticated;
create index game_calendar_activity_date on public.game_calendar_activities(game_id,activity_date);
create index game_sport_calendar_date on public.game_sports(game_id,calendar_start_date,calendar_end_date);
CREATE OR REPLACE FUNCTION public.hydrate_game_sport_from_canonical()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ declare e public.sport_engines%rowtype; r public.sport_rule_profiles%rowtype; begin if new.platform_sport_id is null then return new; end if; select * into e from public.sport_engines where platform_sport_id=new.platform_sport_id; if not found then return new; end if; new.sport_engine_id:=e.id; if new.calendar_verification_status='confirmed' and new.rule_profile_id is null and private.is_waug_game(new.game_id) then new.engine_type:=e.engine_type; new.engine_version:=e.version; new.automation_enabled:=false; new.is_engine_ready:=false; return new; end if; if new.rule_profile_id is null then select * into r from public.sport_rule_profiles where platform_sport_id=new.platform_sport_id and slug='platform-default' limit 1; if found then new.rule_profile_id:=r.id; end if; else select * into r from public.sport_rule_profiles where id=new.rule_profile_id; end if; new.engine_type:=e.engine_type; new.engine_version:=e.version; new.automation_enabled:=e.automation_enabled; if r.id is not null then new.competition_format:=r.competition_format; new.scoring_mode:=r.scoring_mode; new.best_of_default:=r.best_of_default; new.participant_mode:=case when r.participant_mode='team' then 'institution' else r.participant_mode end; new.rules:=r.rules; new.qualification_rule:=r.qualification_rule; end if; return new; end $function$;

-- Reuse platform identities; these two names have no existing canonical identity.
insert into public.platform_sports(name,slug,category,icon_key,is_active,is_competition_sport)
select v.name,v.slug,v.category,'trophy',true,true from(values('Squash','squash','racket'),('Esports','esports','esports'))v(name,slug,category)
where not exists(select 1 from public.platform_sports p where p.slug=v.slug or lower(trim(p.name))=lower(v.name));
do $$declare g uuid; r record; sid uuid; ps uuid; before_row jsonb;begin
select id into strict g from public.multi_sport_games where slug='waug-2026';
perform set_config('skor.waug_operation','enabled',true);
update public.multi_sport_games set competition_start_date='2026-10-03',closing_date='2026-10-11',timezone='Africa/Lagos',updated_at=now() where id=g;
for r in select * from(values
('Football','football',3,11,1),('Basketball','basketball',4,10,2),('Volleyball','volleyball',5,10,3),('Hockey','hockey',7,10,4),('Handball','handball',7,10,5),('Cricket','cricket',7,10,6),('Tennis','tennis',4,10,7),('Badminton','badminton',8,10,8),('Table Tennis','table-tennis',4,10,9),('Squash','squash',6,10,10),('Chess','chess',4,10,11),('Scrabble','scrabble',4,10,12),('Esports','esports',7,10,13),('Swimming','swimming',4,9,14),('Judo','judo',4,7,15),('Taekwondo','taekwondo',4,7,16),('Athletics','athletics',6,10,17))v(name,slug,start_day,end_day,ord) loop
 select id into strict ps from public.platform_sports where slug=r.slug;
 if (select count(*) from public.game_sports where game_id=g and (platform_sport_id=ps or regexp_replace(lower(name),'[^a-z0-9]','','g')=regexp_replace(lower(r.name),'[^a-z0-9]','','g') or slug=r.slug))>1 then raise exception 'Duplicate programme requires review: %',r.name;end if;
 select id,to_jsonb(s) into sid,before_row from public.game_sports s where game_id=g and (platform_sport_id=ps or regexp_replace(lower(name),'[^a-z0-9]','','g')=regexp_replace(lower(r.name),'[^a-z0-9]','','g') or slug=r.slug);
 if sid is null then
 insert into public.game_sports(game_id,name,slug,platform_sport_id,status,display_order,calendar_start_date,calendar_end_date,calendar_source_type,calendar_verification_status,calendar_source_reference,is_engine_ready)
 values(g,r.name,r.slug,ps,'active',r.ord,make_date(2026,10,r.start_day),make_date(2026,10,r.end_day),'official_organiser','confirmed','WAUG team, high-level calendar supplied 3 October 2026',false) returning id into sid;
 else
 update public.game_sports set calendar_start_date=make_date(2026,10,r.start_day),calendar_end_date=make_date(2026,10,r.end_day),calendar_source_type='official_organiser',calendar_verification_status='confirmed',calendar_source_reference='WAUG team, high-level calendar supplied 3 October 2026',display_order=r.ord,updated_at=now() where id=sid;
 end if;
 perform private.waug_audit(g,'sport_calendar',sid,'official_calendar_import',before_row,(select to_jsonb(s) from public.game_sports s where id=sid),'WAUG-supplied sport window only; no fixtures or rules inferred');
 insert into public.game_data_readiness(game_id,sport_id,requirement) select g,sid,unnest(array['competition_format','institutions','athletes_rosters','groups','draws','event_programme','venue','technical_rules','results_official','verification_official']) on conflict do nothing;
end loop;
insert into public.game_calendar_activities(game_id,slug,title,activity_type,activity_date,start_time,visibility,source_type,verification_status,source_reference)
select g,v.slug,v.title,v.kind,v.dt::date,v.tm::time,v.vis,'official_organiser','confirmed','WAUG team, high-level calendar supplied 3 October 2026'
from(values('heads-of-delegates-meeting','Heads of Delegates Meeting','meeting','2026-10-03','11:00','operations'),('technical-meeting','Technical Meeting','meeting','2026-10-03','13:00','operations'),('opening-ceremony','Opening Ceremony','ceremony','2026-10-03','16:00','public'),('closing-ceremony','Closing Ceremony','ceremony','2026-10-11','10:00','public'))v(slug,title,kind,dt,tm,vis)
on conflict(game_id,slug) do update set activity_date=excluded.activity_date,start_time=excluded.start_time,verification_status=excluded.verification_status,source_reference=excluded.source_reference,updated_at=now();
perform private.waug_audit(g,'games_calendar',g,'official_calendar_import',null,jsonb_build_object('sports',17,'activities',4,'football_closing_confirmation','required','sport_count_confirmation','brief says 16, list contains 17'),'Supplied values retained; confirmation required');
end$$;

create function public.waug_calendar_v1(p_date date default null) returns jsonb language sql stable security definer set search_path='' as $$
with g as(select * from public.multi_sport_games where slug='waug-2026' and is_public),d as(select coalesce(p_date,(now() at time zone 'Africa/Lagos')::date) dt)
select coalesce((select jsonb_build_object('today',dt,'competition_start_date',g.competition_start_date,'closing_date',g.closing_date,'sports',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'slug',s.slug,'start_date',s.calendar_start_date,'end_date',s.calendar_end_date,'duration_days',s.calendar_duration_days,'verification_status',s.calendar_verification_status,'status',case when s.programme_completed_at is not null or s.status='completed' then 'completed' when dt<s.calendar_start_date then 'upcoming' when dt=s.calendar_start_date then 'starts_today' when dt<=s.calendar_end_date then 'in_progress' when exists(select 1 from public.game_events where sport_id=s.id and status not in('completed','cancelled')) then 'in_progress' else 'awaiting_completion' end,'active_today',dt between s.calendar_start_date and s.calendar_end_date,'starts_today',dt=s.calendar_start_date,'starts_tomorrow',s.calendar_start_date=dt+1,'engine_type',s.engine_type,'participant_mode',s.participant_mode,'scoring_mode',s.scoring_mode) order by s.display_order,s.name) from public.game_sports s where s.game_id=g.id and s.calendar_start_date is not null and s.status not in('draft','cancelled')),'[]'::jsonb),'activities',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'activity_type',a.activity_type,'date',a.activity_date,'time',to_char(a.start_time,'HH24:MI'),'status',a.status,'verification_status',a.verification_status) order by a.activity_date,a.start_time) from public.game_calendar_activities a where a.game_id=g.id and a.visibility='public' and a.verification_status='confirmed' and a.status<>'cancelled'),'[]'::jsonb)) from g cross join d),'{}'::jsonb);
$$;
revoke all on function public.waug_calendar_v1(date) from public;
grant execute on function public.waug_calendar_v1(date) to anon,authenticated;

create function public.waug_calendar_operations_v1(p_sport uuid default null,p_requirement text default null,p_status text default null,p_notes text default '',p_complete boolean default null,p_reason text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid;s public.game_sports%rowtype;before_row jsonb;today date:=(now() at time zone 'Africa/Lagos')::date;begin
select id into g from public.multi_sport_games where slug='waug-2026';
if not private.waug_can(g,'view',p_sport) then raise exception 'Operator access required' using errcode='42501';end if;
if p_requirement is not null or p_complete is not null then
if p_sport is null or not private.waug_can(g,'setup',p_sport) then raise exception 'Sport setup permission required' using errcode='42501';end if;
select * into s from public.game_sports where id=p_sport and game_id=g for update;if not found then raise exception 'Unknown WAUG sport';end if;
if length(coalesce(p_notes,''))>2000 then raise exception 'Notes too long';end if;
if p_requirement is not null then
select to_jsonb(r) into before_row from public.game_data_readiness r where sport_id=s.id and requirement=p_requirement;
update public.game_data_readiness set status=p_status,notes=coalesce(p_notes,''),updated_by=auth.uid(),updated_at=now() where sport_id=s.id and requirement=p_requirement;
if not found then raise exception 'Unknown requirement';end if;
perform private.waug_audit(g,'data_readiness',s.id,'update',before_row,jsonb_build_object('requirement',p_requirement,'status',p_status,'notes',p_notes),null);
end if;
if p_complete is not null then
if length(trim(coalesce(p_reason,'')))<5 then raise exception 'Completion change needs a reason';end if;
if p_complete and exists(select 1 from public.game_events where sport_id=s.id and (status not in('completed','cancelled') or (status='completed' and (verification_status<>'official' or published_at is null)))) then raise exception 'Resolve unfinished events and unpublished results first';end if;
perform set_config('skor.waug_operation','enabled',true);
update public.game_sports set programme_completed_at=case when p_complete then now() end,updated_at=now() where id=s.id;
perform private.waug_audit(g,'sport_calendar',s.id,'completion',to_jsonb(s),jsonb_build_object('completed',p_complete),p_reason);
end if;end if;
return jsonb_build_object('today',today,'confirmation_items',jsonb_build_array('CONFIRMATION REQUIRED: supplied list has 17 sports, brief says 16.','CONFIRMATION REQUIRED: football programme on 11 October relative to Closing Ceremony at 10:00 AM.'),'activities',coalesce((select jsonb_agg(to_jsonb(a) order by activity_date,start_time) from public.game_calendar_activities a where game_id=g),'[]'::jsonb),'sports',coalesce((select jsonb_agg(jsonb_build_object('id',sp.id,'name',sp.name,'start_date',sp.calendar_start_date,'end_date',sp.calendar_end_date,'completed',sp.programme_completed_at is not null,'engine_ready',sp.is_engine_ready and sp.engine_binding_id is not null,'engine_type',sp.engine_type,'requirements',coalesce((select jsonb_agg(jsonb_build_object('requirement',r.requirement,'status',r.status,'notes',r.notes) order by requirement) from public.game_data_readiness r where r.sport_id=sp.id),'[]'::jsonb),'participants',(select count(*) from public.game_athlete_sport_entries where sport_id=sp.id),'events',(select count(*) from public.game_events where sport_id=sp.id),'alerts',jsonb_build_array(case when sp.calendar_start_date=today and not exists(select 1 from public.game_events where sport_id=sp.id) then 'SPORT STARTS TODAY, NO DETAILED SCHEDULE' end,case when sp.calendar_start_date=today+1 and not exists(select 1 from public.game_athlete_sport_entries where sport_id=sp.id) then 'SPORT STARTS TOMORROW, NO PARTICIPANTS' end)) order by sp.calendar_start_date,sp.display_order) from public.game_sports sp where game_id=g and (p_sport is null or sp.id=p_sport) and private.waug_can(g,'view',sp.id)),'[]'::jsonb));end$$;
revoke all on function public.waug_calendar_operations_v1(uuid,text,text,text,boolean,text) from public,anon;
grant execute on function public.waug_calendar_operations_v1(uuid,text,text,text,boolean,text) to authenticated;
CREATE OR REPLACE FUNCTION public.waug_public_v1(p_section text DEFAULT 'home'::text, p_filters jsonb DEFAULT '{}'::jsonb, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g public.multi_sport_games%rowtype; sid uuid; iid uuid; aid uuid; eid uuid; dt date; filter_gender text; q text; st text; vid uuid; rows jsonb:='[]'; total bigint:=0; today date:=(now() at time zone 'Africa/Lagos')::date; base jsonb; begin
 select * into g from public.multi_sport_games where slug='waug-2026' and is_public; if not found then return jsonb_build_object('game',null,'rows','[]'::jsonb); end if;
 if octet_length(p_filters::text)>4000 then raise exception 'Filters are too large'; end if;
 sid:=nullif(p_filters->>'sport_id','')::uuid; iid:=nullif(p_filters->>'institution_id','')::uuid; aid:=nullif(p_filters->>'athlete_id','')::uuid; eid:=nullif(p_filters->>'event_id','')::uuid; vid:=nullif(p_filters->>'venue_id','')::uuid;
 dt:=nullif(p_filters->>'date','')::date; filter_gender:=nullif(p_filters->>'gender',''); st:=nullif(p_filters->>'status',''); q:=left(coalesce(p_filters->>'search',''),100);
 base:=jsonb_build_object('game',jsonb_build_object('id',g.id,'name',g.name,'short_name',g.short_name,'start_date',g.start_date,'end_date',g.end_date,'primary_venue',g.primary_venue,'timezone',g.timezone,'competition_start_date',g.competition_start_date,'closing_date',g.closing_date,'logo_url',g.logo_url,'medal_rule_status',g.medal_rule_status,'official_website_url',g.brand_config->>'official_website_url','partner_attribution',g.brand_config->>'partner_attribution'),'today',today); if p_section in ('home','schedule','sports','lookup') then base:=base||jsonb_build_object('calendar',public.waug_calendar_v1(dt));end if;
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
 (select count(*) from public.game_medals m join public.game_events e on e.id=m.event_id where (m.athlete_id=a.id or exists(select 1 from private.waug_medal_athletes member where member.medal_id=m.id and member.athlete_id=a.id)) and e.verification_status='official' and e.published_at is not null) medals
 from public.game_athletes a join public.game_institutions i on i.id=a.institution_id where a.game_id=g.id and a.registration_status='approved' and (aid is null or a.id=aid) and (iid is null or a.institution_id=iid)
 and (sid is null or exists(select 1 from public.game_athlete_sport_entries where athlete_id=a.id and sport_id=sid) or exists(select 1 from public.game_event_participants ep join public.game_events e on e.id=ep.event_id where ep.athlete_id=a.id and e.sport_id=sid)) and concat_ws(' ',a.full_name,i.name,i.country_name) ilike '%'||q||'%' order by full_name,a.id limit 50 offset greatest(p_offset,0))t;
 elsif p_section='records' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select e.id event_id,e.title,e.sport_name,e.sport_id,e.event_date,e.venue_name,p.value performance from private.waug_public_events e cross join lateral jsonb_array_elements(e.performances)p(value) where e.verification_status='official' and e.published_at is not null and p.value->>'record' in ('games_record','waug_2026_record') and (sid is null or e.sport_id=sid) and (iid is null or p.value->>'institution_id'=iid::text) and (aid is null or p.value->>'athlete_id'=aid::text) order by e.event_date desc,e.id limit 50 offset greatest(p_offset,0))t; total:=jsonb_array_length(rows);
 elsif p_section='news' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select id,title,slug,excerpt,cover_image_url,published_at from public.blog_posts where game_id=g.id and lower(status)='published' and (sid is null or coalesce(game_sport_id,gatig_sport_id)=sid) and (iid is null or coalesce(game_institution_id,gatig_institution_id)=iid) and (aid is null or coalesce(game_athlete_id,gatig_athlete_id)=aid) order by published_at desc,id limit 50 offset greatest(p_offset,0))t; total:=jsonb_array_length(rows);
 elsif p_section='standings' then
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into rows from(select gs.group_id,gr.name group_name,gs.institution_id,i.name institution_name,gs.rank,gs.played,gs.won,gs.drawn,gs.lost,gs.points_for,gs.points_against,gs.score_difference,gs.table_points from public.game_group_standings gs join public.game_groups gr on gr.id=gs.group_id join public.game_institutions i on i.id=gs.institution_id where gs.game_id=g.id and (sid is null or gs.sport_id=sid) order by gr.name,gs.rank,i.name limit 200)t; total:=jsonb_array_length(rows);
 else raise exception 'Unsupported public section'; end if;
 return base||jsonb_build_object('rows',rows,'total',total);
end $function$;
