-- Sponsor reporting fixes.
-- 1. season_sponsorship_summary joined sponsors to every metric row before summing, so package value and amount paid were
--    multiplied by the number of metric rows (TASFUED 7.0: ₦500,000 x 18 rows = ₦9,000,000).
-- 2. The only sponsor_metrics rows were written by the organiser's browser on each recorded match event
--    (+1 "impression", +1/+5 "engagements", +₦250/₦1,000 "campaign value"). They are estimates, not views or clicks.
--    They are relabelled live_event_estimate and kept out of impressions, engagements, clicks and value.
-- 3. Real tracking for tournament sponsors: public.skor_track_sponsor records a sponsor actually seen on screen
--    (impression) and website / WhatsApp clicks, one row per sponsor, placement and day (metric_type 'tracked').

update public.sponsor_metrics set metric_type = 'live_event_estimate'
where metric_type = 'live_event' and sponsor_id = 'platform';

create unique index if not exists sponsor_metrics_tracked_day
  on public.sponsor_metrics (sponsor_id, placement, date) where metric_type = 'tracked';

-- p_event: 'impression' | 'click_website' | 'click_whatsapp'. p_new_reach: first time this browser saw the sponsor today.
create or replace function public.skor_track_sponsor(p_sponsor_id text, p_event text, p_placement text, p_page text default null, p_new_reach boolean default false)
returns void language plpgsql security definer set search_path to '' as $$
declare s public.tournament_sponsors; v_day date := (now() at time zone 'Africa/Lagos')::date; v_place text;
begin
  if p_event not in ('impression', 'click_website', 'click_whatsapp') then return; end if;
  select * into s from public.tournament_sponsors where id = p_sponsor_id and coalesce(is_active, true);
  if s.id is null then return; end if;
  v_place := left(regexp_replace(coalesce(nullif(p_placement, ''), 'competition_page'), '[^a-z0-9_]', '', 'g'), 40)
             || case when p_event = 'click_whatsapp' then ':whatsapp' when p_event = 'click_website' then ':website' else '' end;
  insert into public.sponsor_metrics (sponsor_id, sponsor_name, tournament_id, competition_id, season_id, placement, metric_type, page_path, date,
                                      impressions, clicks, unique_reach, last_event_type, last_event_at)
  values (s.id, s.company_name, s.tournament_id, s.competition_id, s.season_id, v_place, 'tracked', left(p_page, 200), v_day,
          (p_event = 'impression')::int, (p_event like 'click%')::int, (p_event = 'impression' and coalesce(p_new_reach, false))::int, p_event, now())
  on conflict (sponsor_id, placement, date) where metric_type = 'tracked' do update set
    impressions = public.sponsor_metrics.impressions + excluded.impressions,
    clicks = public.sponsor_metrics.clicks + excluded.clicks,
    unique_reach = public.sponsor_metrics.unique_reach + excluded.unique_reach,
    last_event_type = excluded.last_event_type, last_event_at = now(), updated_at = now();
end $$;
grant execute on function public.skor_track_sponsor(text, text, text, text, boolean) to anon, authenticated;

-- Summary: sponsors and metrics aggregated separately (no multiplication); estimates kept apart.
create or replace view public.season_sponsorship_summary with (security_invoker = true) as
with sp as (
  select ts.season_id, count(distinct ts.id) active_sponsors, coalesce(sum(ts.package_price), 0)::numeric package_value, coalesce(sum(ts.amount_paid), 0)::numeric amount_paid
  from public.tournament_sponsors ts where coalesce(ts.is_active, true) group by ts.season_id),
mt as (
  select sm.season_id,
    coalesce(sum(sm.impressions) filter (where sm.metric_type is distinct from 'live_event_estimate'), 0)::bigint impressions,
    coalesce(sum(sm.engagements) filter (where sm.metric_type is distinct from 'live_event_estimate'), 0)::bigint engagements,
    coalesce(sum(sm.clicks) filter (where sm.metric_type is distinct from 'live_event_estimate'), 0)::bigint clicks,
    coalesce(sum(sm.checkins), 0)::bigint checkins,
    coalesce(sum(sm.lead_captures), 0)::bigint lead_captures,
    coalesce(sum(sm.campaign_value) filter (where sm.metric_type is distinct from 'live_event_estimate'), 0)::numeric measured_campaign_value,
    coalesce(sum(sm.impressions) filter (where sm.metric_type = 'live_event_estimate'), 0)::bigint estimated_live_events
  from public.sponsor_metrics sm group by sm.season_id)
select s.id as season_id, s.competition_id, s.tournament_id,
  coalesce(sp.active_sponsors, 0) active_sponsors, coalesce(sp.package_value, 0::numeric) package_value, coalesce(sp.amount_paid, 0::numeric) amount_paid,
  coalesce(mt.impressions, 0) impressions, coalesce(mt.engagements, 0) engagements, coalesce(mt.clicks, 0) clicks,
  coalesce(mt.checkins, 0) checkins, coalesce(mt.lead_captures, 0) lead_captures, coalesce(mt.measured_campaign_value, 0::numeric) measured_campaign_value,
  coalesce(mt.estimated_live_events, 0) estimated_live_events
from public.seasons s left join sp on sp.season_id = s.id left join mt on mt.season_id = s.id;

-- The organiser sponsor report reads legacy metrics too: leave the estimates out of it.
do $d$ declare def text; begin
  def := pg_get_functiondef('public.build_competition_sponsor_report_v1(text, text, integer)'::regprocedure);
  if position('live_event_estimate' in def) > 0 then return; end if;
  if position('(p_sponsor_id is null or m.sponsor_id=p_sponsor_id)' in def) = 0 then raise exception 'legacy metrics filter not found'; end if;
  def := replace(def, '(p_sponsor_id is null or m.sponsor_id=p_sponsor_id)', '(p_sponsor_id is null or m.sponsor_id=p_sponsor_id) and m.metric_type is distinct from ''live_event_estimate''');
  execute def;
end $d$;
