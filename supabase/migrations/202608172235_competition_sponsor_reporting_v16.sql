-- Sponsor reporting snapshots
create table if not exists public.sponsor_report_snapshots (
 id uuid primary key default gen_random_uuid(),
 competition_id text not null references public.competitions(id) on delete cascade,
 sponsor_id text,
 report_name text not null,
 range_days integer,
 period_start date,
 period_end date,
 status text not null default 'published' check(status in ('draft','published','revoked')),
 share_token text not null unique default replace(gen_random_uuid()::text,'-',''),
 snapshot jsonb not null,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 revoked_at timestamptz
);
create index if not exists idx_sponsor_report_comp on public.sponsor_report_snapshots(competition_id,created_at desc);
alter table public.sponsor_report_snapshots enable row level security;
drop policy if exists sponsor_report_snapshots_manage on public.sponsor_report_snapshots;
create policy sponsor_report_snapshots_manage on public.sponsor_report_snapshots for all to authenticated
using(private.can_manage_competition(competition_id)) with check(private.can_manage_competition(competition_id));

create or replace function public.build_competition_sponsor_report_v1(p_competition_id text,p_sponsor_id text default null,p_days integer default 90)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_cutoff timestamptz; v_slug text; result jsonb;
begin
 if not private.can_manage_competition(p_competition_id) then raise exception 'Competition management access required'; end if;
 select slug into v_slug from public.competitions where id=p_competition_id;
 v_cutoff:=case when p_days is null then '1970-01-01'::timestamptz else now()-(p_days||' days')::interval end;
 with tids as (select tournament_id from public.seasons where competition_id=p_competition_id and tournament_id is not null),
 mids as (select id from public.matches where competition_id=p_competition_id or tournament_id in(select tournament_id from tids)),
 relevant_views as (select * from public.page_views pv where pv.created_at>=v_cutoff and ((pv.entity_type='competition' and pv.entity_id in(p_competition_id,coalesce(v_slug,p_competition_id))) or (pv.entity_type='tournament' and pv.entity_id in(select tournament_id from tids)) or (pv.entity_type='match' and pv.entity_id in(select id from mids)))),
 relevant_events as (select * from public.analytics_events ae where ae.created_at>=v_cutoff and ((ae.entity_type='competition' and ae.entity_id in(p_competition_id,coalesce(v_slug,p_competition_id))) or (ae.entity_type='tournament' and ae.entity_id in(select tournament_id from tids)) or (ae.entity_type='match' and ae.entity_id in(select id from mids)))),
 sm as (select * from public.sponsor_metrics m where m.created_at>=v_cutoff and m.competition_id=p_competition_id and (p_sponsor_id is null or m.sponsor_id=p_sponsor_id)),
 sp as (select * from public.tournament_sponsors s where s.competition_id=p_competition_id and (p_sponsor_id is null or s.id=p_sponsor_id) order by display_order nulls last,created_at limit 1)
 select jsonb_build_object(
   'competition',(select to_jsonb(c) from (select id,name,slug,sport,logo_url,banner_url from public.competitions where id=p_competition_id) c),
   'sponsor',(select coalesce(to_jsonb(sp),'{}'::jsonb) from sp),
   'period',jsonb_build_object('days',p_days,'from',v_cutoff,'to',now()),
   'audience',jsonb_build_object('page_views',(select count(*) from relevant_views),'unique_visitors',(select count(distinct nullif(visitor_id,'')) from relevant_views),'returning_visitors',(select count(*) from (select visitor_id from relevant_views where nullif(visitor_id,'') is not null group by visitor_id having count(*)>1)x),'followers',(select count(*) from public.tournament_followers where competition_id=p_competition_id)),
   'engagement',jsonb_build_object('tracked_actions',(select count(*) from relevant_events),'shares',(select count(*) from relevant_events where event_type ilike '%share%'),'match_detail_views',(select count(*) from relevant_views where entity_type='match')),
   'sponsor_performance',jsonb_build_object('impressions',coalesce((select sum(impressions) from sm),0),'engagements',coalesce((select sum(engagements) from sm),0),'clicks',coalesce((select sum(clicks) from sm),0),'checkins',coalesce((select sum(checkins) from sm),0),'leads',coalesce((select sum(lead_captures) from sm),0),'declared_campaign_value',coalesce((select sum(campaign_value) from sm),0),'ctr_percent',case when coalesce((select sum(impressions) from sm),0)>0 then round((coalesce((select sum(clicks) from sm),0)::numeric/coalesce((select sum(impressions) from sm),1))*100,2) else 0 end),
   'placements',coalesce((select jsonb_agg(x order by impressions desc) from (select placement,sum(impressions) impressions,sum(clicks) clicks,sum(engagements) engagements from sm group by placement)x),'[]'::jsonb),
   'daily',coalesce((select jsonb_agg(x order by metric_day) from (select coalesce(date,created_at::date) metric_day,sum(impressions) impressions,sum(clicks) clicks,sum(engagements) engagements from sm group by coalesce(date,created_at::date))x),'[]'::jsonb),
   'generated_at',now()) into result;
 return result;
end $$;

create or replace function public.create_competition_sponsor_report_snapshot(p_competition_id text,p_sponsor_id text default null,p_days integer default 90,p_report_name text default null)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare snap jsonb; rid uuid; tok text; nm text;
begin
 if not private.can_manage_competition(p_competition_id) then raise exception 'Competition management access required'; end if;
 snap:=public.build_competition_sponsor_report_v1(p_competition_id,p_sponsor_id,p_days);
 nm:=coalesce(nullif(p_report_name,''),coalesce(snap#>>'{sponsor,company_name}','Sponsor')||' — '||coalesce(snap#>>'{competition,name}','Competition')||' Performance Report');
 insert into public.sponsor_report_snapshots(competition_id,sponsor_id,report_name,range_days,period_start,period_end,snapshot)
 values(p_competition_id,p_sponsor_id,nm,p_days,(snap#>>'{period,from}')::timestamptz::date,(snap#>>'{period,to}')::timestamptz::date,snap)
 returning id,share_token into rid,tok;
 return jsonb_build_object('success',true,'id',rid,'share_token',tok,'report_name',nm);
end $$;

create or replace function public.get_competition_sponsor_report_by_token(p_token text)
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object('id',id,'report_name',report_name,'competition_id',competition_id,'sponsor_id',sponsor_id,'created_at',created_at,'snapshot',snapshot)
 from public.sponsor_report_snapshots where share_token=p_token and status='published' limit 1
$$;

grant execute on function public.get_competition_sponsor_report_by_token(text) to anon,authenticated;
