-- Read-only reporting repair. Existing management checks and function ACLs are retained.
-- Audience uses the same aggregator as the organizer audience report.
-- Qualified ad events and older manually recorded metrics are never added together.
CREATE OR REPLACE FUNCTION public.build_competition_sponsor_report_v1(p_competition_id text, p_sponsor_id text DEFAULT NULL::text, p_days integer DEFAULT 90)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare audience_report jsonb; sponsor jsonb; result jsonb; v_cutoff timestamptz;
begin
 if auth.uid() is null or not coalesce(private.can_manage_competition(p_competition_id),false) then
  raise exception 'Competition management access required' using errcode='42501';
 end if;
 audience_report:=private.competition_audience_report_v2(p_competition_id,p_days,null);
 v_cutoff:=case when p_days is null then '-infinity'::timestamptz else (audience_report->>'from')::timestamptz end;
 if p_sponsor_id is not null then
  select jsonb_build_object('id',s.id,'company_name',s.brand_name) into sponsor
  from public.commercial_sponsors s where s.id::text=p_sponsor_id and exists(select 1 from public.commercial_campaigns c where c.sponsor_id=s.id and c.competition_id=p_competition_id);
  if sponsor is null then
   select jsonb_build_object('id',s.id,'company_name',s.company_name,'logo_url',s.logo_url,'accent_color',s.accent_color,'legacy',true) into sponsor
   from public.tournament_sponsors s where s.id=p_sponsor_id and s.competition_id=p_competition_id;
  end if;
  if sponsor is null then raise exception 'Sponsor does not belong to this competition' using errcode='42501'; end if;
 end if;
 with campaigns as materialized(
  select c.* from public.commercial_campaigns c where c.competition_id=p_competition_id and (p_sponsor_id is null or c.sponsor_id::text=p_sponsor_id)
 ), ads as materialized(
  select e.*,p.placement_key,p.surface from public.commercial_ad_events e
  join public.commercial_campaign_placements cp on cp.id=e.campaign_placement_id
  join campaigns c on c.id=cp.campaign_id
  join public.commercial_placements p on p.id=cp.placement_id
  where cp.competition_id=p_competition_id and e.occurred_at>=v_cutoff and e.occurred_at<=now()
 ), legacy as materialized(
  select m.* from public.sponsor_metrics m where m.competition_id=p_competition_id and m.created_at>=v_cutoff and m.created_at<=now() and (p_sponsor_id is null or m.sponsor_id=p_sponsor_id)
 ), totals as (
  select count(*)filter(where qualified and event_type='qualified_impression') impressions,
   count(*)filter(where qualified and event_type='click') clicks,
   count(distinct nullif(session_hash,''))filter(where qualified) unique_sessions,
   count(*)filter(where event_type='render') renders from ads
 )
 select jsonb_build_object(
 'measurement_version',3,
 'competition',(select jsonb_build_object('id',id,'name',name,'slug',slug,'logo_url',logo_url,'banner_url',banner_url) from public.competitions where id=p_competition_id),
 'sponsor',coalesce(sponsor,'{}'::jsonb),
 'sponsor_options',coalesce((select jsonb_agg(x order by x.company_name) from (
  select s.id::text id,s.brand_name company_name,'campaigns' kind from public.commercial_sponsors s where exists(select 1 from public.commercial_campaigns c where c.competition_id=p_competition_id and c.sponsor_id=s.id)
  union all select s.id,s.company_name,'recorded metrics' kind from public.tournament_sponsors s where s.competition_id=p_competition_id
 )x),'[]'::jsonb),
 'period',jsonb_build_object('days',p_days,'from',case when p_days is null then '1970-01-01T00:00:00Z' else v_cutoff::text end,'to',audience_report->>'generated_at','timezone','Africa/Lagos'),
 'audience',jsonb_build_object('page_views',audience_report#>'{summary,views}','unique_visitors',audience_report#>'{summary,visitors}','sessions',audience_report#>'{summary,sessions}','returning_visitors',audience_report#>'{summary,returning_identified_visitors}','followers',audience_report#>'{followers,current_subscriptions}'),
 'audience_report',audience_report,
 'engagement',jsonb_build_object('tracked_actions',coalesce((select sum((x->>'events')::bigint) from jsonb_array_elements(audience_report->'interactions')x),0),'shares',coalesce((select sum((x->>'events')::bigint) from jsonb_array_elements(audience_report->'interactions')x where x->>'event_type' ilike '%share%'),0),'match_detail_views',audience_report#>'{summary,match_page_views}'),
 'sponsor_performance',(select to_jsonb(t)||jsonb_build_object('source','qualified_ad_events','engagements',t.clicks,'checkins',null,'leads',null,'declared_campaign_value',null,
 'ctr_percent',case when t.impressions>0 then round(t.clicks*100.0/t.impressions,2) else null end,
 'sponsors',(select count(distinct sponsor_id) from campaigns),'live_campaigns',(select count(*)from campaigns where lower(status)in('live','active')),
 'placements',coalesce((select jsonb_agg(x order by x.impressions desc)from(select placement_key placement,surface,count(*)filter(where qualified and event_type='qualified_impression')impressions,count(*)filter(where qualified and event_type='click')clicks from ads group by placement_key,surface)x),'[]'::jsonb),
 'daily',coalesce((select jsonb_agg(x order by x.metric_day)from(select (occurred_at at time zone 'Africa/Lagos')::date metric_day,count(*)filter(where qualified and event_type='qualified_impression')impressions,count(*)filter(where qualified and event_type='click')clicks from ads group by 1)x),'[]'::jsonb)) from totals t),
 'recorded_sponsor_metrics',jsonb_build_object('source','recorded_sponsor_metrics','impressions',coalesce((select sum(impressions)from legacy),0),'clicks',coalesce((select sum(clicks)from legacy),0),'engagements',coalesce((select sum(engagements)from legacy),0),'checkins',coalesce((select sum(checkins)from legacy),0),'leads',coalesce((select sum(lead_captures)from legacy),0),'declared_campaign_value',coalesce((select sum(campaign_value)from legacy),0)),
 'definitions',jsonb_build_object('scope','Competition public page, all linked editions and their match pages. Sponsor selection filters advertising, not the competition audience.','ad_impressions','Qualified viewable ad events only, using the same source as campaign reporting. Repeat impressions can exceed page views.','sessions','Distinct recorded ad session hashes. These are separate from audience browser/session identifiers and cannot be combined.','recorded_metrics','Older recorded sponsor metrics are shown separately. They may overlap ad events and are never added to delivery totals.','snapshots','Published snapshots retain the figures and date range at publication. They do not refresh automatically.'),
 'generated_at',audience_report->>'generated_at') into result;
 return result;
end $function$;
