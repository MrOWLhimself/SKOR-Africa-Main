CREATE OR REPLACE FUNCTION private.competition_audience_report_v2(p_competition_id text, p_days integer DEFAULT 30, p_tournament_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_slug text; v_from timestamptz; v_previous timestamptz; result jsonb;
begin
 if auth.uid() is null or not coalesce(private.can_manage_competition(p_competition_id),false) then
 raise exception 'Competition management access required' using errcode='42501'; end if;
 if p_days is not null and (p_days<1 or p_days>366) then raise exception 'Days must be between 1 and 366, or null for all time'; end if;
 select slug into v_slug from public.competitions where id=p_competition_id;
 if not found then raise exception 'Competition not found'; end if;
 if p_tournament_id is not null and not exists(
 select 1 from public.tournaments t where t.id=p_tournament_id and
 (t.competition_id=p_competition_id or exists(select 1 from public.seasons s where s.competition_id=p_competition_id and s.tournament_id=t.id)))
 then raise exception 'Tournament does not belong to this competition'; end if;
 v_from:=case when p_days is null then '-infinity'::timestamptz else now()-make_interval(days=>p_days) end;
 v_previous:=case when p_days is null then v_from else v_from-make_interval(days=>p_days) end;
 with tids as materialized (
 select t.id,t.name,t.slug from public.tournaments t where (t.competition_id=p_competition_id or exists(select 1 from public.seasons s where s.competition_id=p_competition_id and s.tournament_id=t.id))
 and (p_tournament_id is null or t.id=p_tournament_id)
 ), mids as materialized (
 select m.id,m.tournament_id from public.matches m where m.tournament_id in(select id from tids)
 or (p_tournament_id is null and m.competition_id=p_competition_id)
 ), base as materialized (
 select pv.created_at,nullif(pv.visitor_id,'') visitor,nullif(pv.session_id,'') session,
 coalesce(nullif(lower(trim(pv.traffic_source)),''),'unknown') traffic_source,
 coalesce(nullif(lower(trim(pv.device_type)),''),'unknown') device_type,
 case when pv.entity_type='competition' then 'competition' when pv.entity_type='match' or mt.id is not null then 'match' else 'tournament' end page_kind,
 coalesce(mt.tournament_id,et.id) tournament_id,
 case when pv.entity_type='competition' then p_competition_id when pv.entity_type='match' or mt.id is not null then coalesce(mt.id,'unresolved_match') else et.id end page_id,
 greatest(pv.time_on_page_seconds,0) seconds,
 pv.time_on_page_seconds is not null duration_recorded
 from public.page_views pv
 left join lateral (
 select t.id from tids t where pv.entity_type in('tournament','match') and
 (t.id=pv.entity_id or t.slug=pv.entity_id or
 (pv.entity_type='tournament' and t.slug=substring(pv.page_path from '^/tournament/([^/?#]+)')))
 order by (t.id=pv.entity_id) desc nulls last,t.id limit 1
 ) et on true
 left join mids mt on (pv.entity_type='match' or pv.page_path ~ '^/matches/[^/?#]+') and mt.id=coalesce(
 substring(pv.page_path from '[?&]match=([^&#]+)'),
 substring(pv.page_path from '^/matches/([^/?#]+)'),
 case when pv.page_path ~ '^/(match-day|matchday|match-event)([/?]|$)' then substring(pv.page_path from '[?&]id=([^&#]+)') end,
 pv.entity_id)
 where pv.created_at>=v_previous and pv.created_at<=now() and
 ((p_tournament_id is null and pv.entity_type='competition' and pv.entity_id in(p_competition_id,v_slug))
 or (pv.entity_type in('tournament','match') and et.id is not null) or mt.id is not null)
 ), cur as materialized (select * from base where created_at>=v_from),
 prior as (select count(*) n from base where created_at<v_from),
 tab as materialized (
 select tv.tournament_id,coalesce(nullif(lower(trim(tv.page_section)),''),'overview') section,
 nullif(tv.session_id,'') session,tv.created_at,
 tv.time_spent_seconds
 from public.tournament_page_views tv join tids t on t.id=tv.tournament_id
 where tv.created_at>=v_from and tv.created_at<=now()
 ), f as materialized(
 select tf.* from public.tournament_followers tf where
 (p_tournament_id is null and tf.competition_id=p_competition_id)
 or tf.tournament_id in(select id from tids)
 ), ev as materialized (
 select ae.event_type,ae.entity_type from public.analytics_events ae
 where ae.created_at>=v_from and ae.created_at<=now()
 and ae.event_type not in('page_view','tournament_view','competition_view','match_view','player_view','club_view','blog_view')
 and ((p_tournament_id is null and ae.entity_type='competition' and ae.entity_id in(p_competition_id,v_slug))
 or (ae.entity_type='tournament' and ae.entity_id in(select id from tids))
 or (ae.entity_type='match' and ae.entity_id in(select id from mids)))
 ), visitors as(select visitor,count(distinct session) visits from cur where visitor is not null group by visitor),
 sections as (select section,count(*) views,count(distinct session) sessions from tab group by section),
 sources as(select traffic_source source,count(*) views from cur group by traffic_source),
 totals as(select count(*) views,count(distinct visitor) visitors,count(distinct session) sessions,count(*)filter(where visitor is null) unidentified_views,
 count(*)filter(where duration_recorded) timed_views,round(avg(seconds)filter(where duration_recorded),1) avg_seconds from cur)
 select jsonb_build_object(
 'schema_version',2,'measurement_version',3,'competition_name',(select name from public.competitions where id=p_competition_id),'competition_id',p_competition_id,'tournament_id',p_tournament_id,'range_days',p_days,'from',case when p_days is null then null else v_from end,'generated_at',now(),'timezone','Africa/Lagos',
 'summary',(select to_jsonb(t)||jsonb_build_object('competition_page_views',(select count(*)from cur where page_kind='competition'),'tournament_page_views',(select count(*)from cur where page_kind='tournament'),'match_page_views',(select count(*)from cur where page_kind='match'),'unassigned_edition_match_views',(select count(*)from cur where page_kind='match' and tournament_id is null),'previous_period_page_views',(select case when p_days is null then null else n end from prior),'page_view_change_percent',(select case when p_days is null or n=0 then null else round((t.views-n)*100.0/n,1) end from prior),'returning_identified_visitors',(select count(*)from visitors where visits>1),'tab_openings',(select count(*)from tab)) from totals t),
 'scope',jsonb_build_object('includes_competition_page',p_tournament_id is null,'label',case when p_tournament_id is null then 'Whole competition' else 'Selected edition only' end),
 'page_types',coalesce((select jsonb_agg(to_jsonb(r))from(select page_kind,count(*) views,count(distinct visitor) identified_visitors from cur group by page_kind order by count(*)desc)r),'[]'::jsonb),
 'pages',coalesce((select jsonb_agg(to_jsonb(r))from(select page_kind,page_id,tournament_id,count(*) views,count(distinct visitor) identified_visitors from cur group by page_kind,page_id,tournament_id order by count(*)desc,page_id)r),'[]'::jsonb),
 'editions',coalesce((select jsonb_agg(to_jsonb(r))from(select t.id,t.name,(select count(*)from cur c where c.tournament_id=t.id)page_views,(select count(*)from tab b where b.tournament_id=t.id)tab_openings from tids t order by t.name)r),'[]'::jsonb),
 'tabs',coalesce((select jsonb_agg(to_jsonb(r))from(select s.*,round(s.views*100.0/nullif((select count(*)from tab),0),1)share_percent from sections s order by views desc,section)r),'[]'::jsonb),
 'tabs_by_edition',coalesce((select jsonb_agg(to_jsonb(r))from(select tournament_id,section,count(*)openings,count(distinct session)sessions from tab group by tournament_id,section order by count(*)desc)r),'[]'::jsonb),
 'traffic_sources',coalesce((select jsonb_agg(to_jsonb(r))from(select s.*,round(s.views*100.0/nullif((select views from totals),0),1)share_percent from sources s order by views desc,source)r),'[]'::jsonb),
 'devices',coalesce((select jsonb_agg(to_jsonb(r))from(select device_type,count(*)views from cur group by device_type order by count(*)desc)r),'[]'::jsonb),
 'daily',coalesce((select jsonb_agg(to_jsonb(r))from(select (created_at at time zone 'Africa/Lagos')::date as day_label,count(*)page_views,count(distinct visitor)identified_visitors from cur group by 1 order by 1)r),'[]'::jsonb),
 'hourly',coalesce((select jsonb_agg(to_jsonb(r))from(select extract(hour from created_at at time zone 'Africa/Lagos')::int as hour_lagos,count(*)page_views from cur group by 1 order by 1)r),'[]'::jsonb),
 'followers',jsonb_build_object('current_subscriptions',(select count(*)from f),'distinct_linked_accounts',(select count(distinct nullif(user_id,''))from f),'subscriptions_created_in_range',(select count(*)from f where created_at>=v_from),'email_opted_in',(select count(*)from f where notify_email),'telegram_opted_in',(select count(*)from f where notify_telegram)),
 'interactions',coalesce((select jsonb_agg(to_jsonb(r))from(select event_type,count(*)events from ev group by event_type order by count(*)desc)r),'[]'::jsonb),
 'focus',jsonb_build_object('most_opened_tab',(select section from sections order by views desc,section limit 1),'least_opened_recorded_tab',(select section from sections order by views,section limit 1),'largest_recorded_traffic_source',(select source from sources order by views desc,source limit 1),'busiest_hour_lagos',(select extract(hour from created_at at time zone 'Africa/Lagos')::int from cur group by 1 order by count(*)desc,1 limit 1)),
 'data_quality',jsonb_build_object('unidentified_page_views',(select unidentified_views from totals),'unresolved_match_page_views',(select count(*)from cur where page_kind='match' and page_id='unresolved_match'),'tabs_with_duration',(select count(*)from tab where time_spent_seconds is not null),'collection_last_seen',(select max(created_at)from cur)),
 'definitions',jsonb_build_object('page_views','Recorded page visits from page_views only. Mirrored analytics events and tab openings are not added.','tab_openings','Separate tournament section tracker. A tab opening is not an additional page view.','identified_visitors','Distinct recorded browser visitor identifiers, not verified people. Unknown identifiers are excluded.','returning_identified_visitors','Identified browsers with more than one recorded session in this range.','followers','Current subscription snapshot; range count covers creation dates of surviving subscriptions, not historical net growth or visitor conversion.','duration','Recorded page time only; may include idle time. Null means no measurement.','attribution','Competition ID or slug, linked tournament IDs or exact tournament slug routes, and identified match routes. Each page-view row is counted once. Shared player pages and unattributable visits are excluded.','edition_filter','Selecting an edition excludes shared competition landing page visits.','focus','Observed traffic ranking, not a judgement of content quality. Low views alone do not prove low interest.','totals','Server-side aggregates over all matching rows, not a 1000-row client sample.')
 ) into result;
 return result;
end $function$;

CREATE OR REPLACE FUNCTION public.get_competition_audience_report_v2(p_competition_id text, p_days integer DEFAULT 30, p_tournament_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select private.competition_audience_report_v2(p_competition_id,p_days,p_tournament_id);
$function$;

revoke all on function private.competition_audience_report_v2(text,integer,text) from public,anon;
grant execute on function private.competition_audience_report_v2(text,integer,text) to authenticated;
revoke all on function public.get_competition_audience_report_v2(text,integer,text) from public,anon;
grant execute on function public.get_competition_audience_report_v2(text,integer,text) to authenticated;

