-- Cookie-free page counts for visitors who have not accepted analytics cookies.
-- No visitor ID, session, IP or device storage: one daily counter per page and coarse context.
create table if not exists public.analytics_anonymous_daily (
  day date not null,
  page_path text not null,
  page_type text not null default '',
  entity_type text not null default '',
  entity_id text not null default '',
  traffic_source text not null default '',
  device_type text not null default '',
  country text not null default 'Unknown',
  consent_state text not null default 'none' check (consent_state in ('none','rejected')),
  views integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, page_path, page_type, entity_type, entity_id, traffic_source, device_type, country, consent_state)
);
create index if not exists idx_analytics_anonymous_daily_day on public.analytics_anonymous_daily (day);
create index if not exists idx_analytics_anonymous_daily_entity on public.analytics_anonymous_daily (entity_type, entity_id, day) where entity_id <> '';
alter table public.analytics_anonymous_daily enable row level security;
drop policy if exists analytics_anonymous_daily_admin_read on public.analytics_anonymous_daily;
create policy analytics_anonymous_daily_admin_read on public.analytics_anonymous_daily for select to authenticated using (private.current_user_is_admin());

-- Called only by the public_analytics edge function (service role).
create or replace function public.analytics_anon_hit(p_page_path text, p_page_type text, p_entity_type text, p_entity_id text,
  p_traffic_source text, p_device_type text, p_country text, p_consent_state text)
returns void language sql security definer set search_path to '' as $$
  insert into public.analytics_anonymous_daily as a (day, page_path, page_type, entity_type, entity_id, traffic_source, device_type, country, consent_state, views)
  values ((now() at time zone 'Africa/Lagos')::date, left(split_part(coalesce(p_page_path, '/'), '?', 1), 300), left(coalesce(p_page_type, ''), 60),
          left(coalesce(p_entity_type, ''), 60), left(coalesce(p_entity_id, ''), 150), left(coalesce(p_traffic_source, ''), 60),
          left(coalesce(p_device_type, ''), 30), left(coalesce(nullif(p_country, ''), 'Unknown'), 80),
          case when p_consent_state = 'rejected' then 'rejected' else 'none' end, 1)
  on conflict (day, page_path, page_type, entity_type, entity_id, traffic_source, device_type, country, consent_state)
  do update set views = a.views + 1, updated_at = now();
$$;
revoke all on function public.analytics_anon_hit(text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.analytics_anon_hit(text, text, text, text, text, text, text, text) to service_role;

-- Daily traffic for the admin dashboard, counted on the server (not limited to the latest 10,000 rows).
create or replace function public.admin_traffic_daily(p_days integer default 30)
returns table (day date, tracked_views bigint, tracked_visitors bigint, cookie_free_views bigint)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.current_user_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  return query
  with days as (select generate_series((now() at time zone 'Africa/Lagos')::date - (greatest(1, least(p_days, 180)) - 1), (now() at time zone 'Africa/Lagos')::date, interval '1 day')::date d),
  pv as (select (created_at at time zone 'Africa/Lagos')::date d, count(*) n, count(distinct visitor_id) v from public.page_views
          where created_at >= now() - make_interval(days => greatest(1, least(p_days, 180)) + 1) group by 1),
  an as (select a.day d, sum(a.views)::bigint n from public.analytics_anonymous_daily a
          where a.day >= (now() at time zone 'Africa/Lagos')::date - greatest(1, least(p_days, 180)) group by 1)
  select days.d, coalesce(pv.n, 0), coalesce(pv.v, 0), coalesce(an.n, 0)
  from days left join pv on pv.d = days.d left join an on an.d = days.d order by days.d;
end $$;
revoke all on function public.admin_traffic_daily(integer) from public, anon;
grant execute on function public.admin_traffic_daily(integer) to authenticated;
