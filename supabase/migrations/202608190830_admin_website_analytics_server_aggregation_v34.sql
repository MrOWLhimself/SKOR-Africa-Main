-- V34: exact server-side website analytics.
-- Replaces client-side counting of PageView rows, which is unsafe once PostgREST
-- reaches its configured row-response cap. Uses page_views.created_at as the
-- canonical event timestamp.
create or replace function public.admin_website_analytics(p_days integer default 30, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days,30),3650));
  v_offset integer := greatest(0, least(coalesce(p_offset,0),3650));
  v_today date := (now() at time zone 'Africa/Lagos')::date;
  v_start timestamptz;
  v_end timestamptz;
  v_week_start timestamptz;
  v_month_start timestamptz;
  result jsonb;
begin
  if not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  v_start := ((v_today - v_offset - (v_days - 1))::timestamp at time zone 'Africa/Lagos');
  v_end := ((v_today - v_offset + 1)::timestamp at time zone 'Africa/Lagos');
  v_week_start := (date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');
  v_month_start := (date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos');

  with range_pv as (select * from public.page_views where created_at >= v_start and created_at < v_end),
  range_sessions as (select * from public.visitor_sessions where created_at >= v_start and created_at < v_end),
  overview as (
    select
      (select count(*) from public.page_views) total_views,
      (select count(*) from range_pv) range_views,
      (select count(*) from public.page_views where created_at >= (v_today::timestamp at time zone 'Africa/Lagos') and created_at < ((v_today+1)::timestamp at time zone 'Africa/Lagos')) today_views,
      (select count(*) from public.page_views where created_at >= v_week_start) week_views,
      (select count(*) from public.page_views where created_at >= v_month_start) month_views,
      (select count(distinct nullif(visitor_id,'')) from range_pv) unique_visitors,
      (select count(distinct nullif(session_id,'')) from range_pv) sessions,
      (select count(distinct nullif(visitor_id,'')) from range_sessions where is_returning is true) returning_visitors,
      (select coalesce(avg(duration_seconds),0) from range_sessions where duration_seconds is not null) avg_session_duration,
      (select count(*) from range_pv where is_bounce is true) bounce_count,
      (select count(distinct nullif(visitor_id,'')) from public.page_views where created_at >= now()-interval '5 minutes') active_now
  ),
  daily as (select to_char((created_at at time zone 'Africa/Lagos')::date,'YYYY-MM-DD') day,count(*) page_views,count(distinct nullif(visitor_id,'')) visitors from range_pv group by 1 order by 1),
  sources as (select coalesce(nullif(traffic_source,''),'direct') name,count(*) value from range_pv group by 1 order by 2 desc limit 12),
  devices as (select coalesce(nullif(device_type,''),'unknown') name,count(*) value from range_pv group by 1 order by 2 desc limit 10),
  browsers as (select coalesce(nullif(browser,''),'unknown') name,count(*) value from range_pv group by 1 order by 2 desc limit 10),
  oss as (select coalesce(nullif(os,''),'unknown') name,count(*) value from range_pv group by 1 order by 2 desc limit 10),
  countries as (select coalesce(nullif(country,''),'Unknown') name,count(*) value from range_pv group by 1 order by 2 desc limit 20),
  cities as (select coalesce(nullif(city,''),'Unknown') name,count(*) value from range_pv group by 1 order by 2 desc limit 20),
  page_types as (select coalesce(nullif(page_type,''),'other') name,count(*) value from range_pv group by 1 order by 2 desc limit 20),
  top_pages as (
    select coalesce(nullif(page_path,''),'/') page,count(*) views,count(distinct nullif(visitor_id,'')) visitors,
      coalesce(round(avg(time_on_page_seconds)::numeric,2),0) avg_time_seconds,
      count(*) filter(where is_bounce is true) bounces,
      case when count(*)=0 then 0 else round((100.0*count(*) filter(where is_bounce is true)/count(*))::numeric,1) end bounce_rate
    from range_pv group by 1 order by 2 desc limit 50
  ),
  realtime_pages as (select coalesce(nullif(page_path,''),'/') name,count(*) value from public.page_views where created_at >= now()-interval '5 minutes' group by 1 order by 2 desc limit 20)
  select jsonb_build_object(
    'generated_at',now(),'timezone','Africa/Lagos','period',jsonb_build_object('days',v_days,'offset',v_offset,'start',v_start,'end',v_end),
    'overview',(select jsonb_build_object(
      'total_views',total_views,'range_views',range_views,'today_views',today_views,'week_views',week_views,'month_views',month_views,
      'unique_visitors',unique_visitors,'sessions',sessions,'returning_visitors',returning_visitors,'active_now',active_now,
      'avg_session_duration_seconds',round(avg_session_duration::numeric,2),
      'pages_per_session',case when sessions=0 then 0 else round((range_views::numeric/sessions),2) end,
      'bounce_count',bounce_count,'bounce_rate',case when range_views=0 then 0 else round((100.0*bounce_count/range_views)::numeric,1) end
    ) from overview),
    'daily_traffic',coalesce((select jsonb_agg(jsonb_build_object('date',day,'pageViews',page_views,'visitors',visitors) order by day) from daily),'[]'::jsonb),
    'traffic_sources',coalesce((select jsonb_agg(to_jsonb(sources)) from sources),'[]'::jsonb),
    'devices',coalesce((select jsonb_agg(to_jsonb(devices)) from devices),'[]'::jsonb),
    'browsers',coalesce((select jsonb_agg(to_jsonb(browsers)) from browsers),'[]'::jsonb),
    'operating_systems',coalesce((select jsonb_agg(to_jsonb(oss)) from oss),'[]'::jsonb),
    'countries',coalesce((select jsonb_agg(to_jsonb(countries)) from countries),'[]'::jsonb),
    'cities',coalesce((select jsonb_agg(to_jsonb(cities)) from cities),'[]'::jsonb),
    'page_types',coalesce((select jsonb_agg(to_jsonb(page_types)) from page_types),'[]'::jsonb),
    'top_pages',coalesce((select jsonb_agg(to_jsonb(top_pages)) from top_pages),'[]'::jsonb),
    'realtime_pages',coalesce((select jsonb_agg(to_jsonb(realtime_pages)) from realtime_pages),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_website_analytics(integer,integer) from public, anon;
grant execute on function public.admin_website_analytics(integer,integer) to authenticated;
create index if not exists page_views_created_at_idx on public.page_views(created_at desc);
create index if not exists page_views_created_at_visitor_idx on public.page_views(created_at desc, visitor_id);
create index if not exists page_views_created_at_session_idx on public.page_views(created_at desc, session_id);
create index if not exists visitor_sessions_created_at_idx on public.visitor_sessions(created_at desc);
