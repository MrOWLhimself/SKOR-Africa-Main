-- v379: individual plans (Athlete Pro, SKOR+) next to the organiser plans.
-- Reversible: see the DOWN block at the end.
alter table public.subscription_plans add column if not exists audience text not null default 'organizer';
comment on column public.subscription_plans.audience is 'Who the plan is for: organizer, athlete or fan. Each audience keeps its own subscription row per user.';

insert into public.subscription_plans (code, name, description, monthly_price_minor, annual_price_minor, currency, features, limits, is_active, display_order, audience)
values
  ('athlete_pro', 'Athlete Pro', 'For players who want to stand out to clubs, academies and scouts.', 200000, 2000000, 'NGN',
   '["athlete_pro_badge","athlete_verification_priority","ad_free"]'::jsonb, '{}'::jsonb, true, 10, 'athlete'),
  ('fan_plus', 'SKOR+', 'For fans who want SKOR without adverts and want to back grassroots coverage.', 100000, 1000000, 'NGN',
   '["fan_supporter_badge","ad_free"]'::jsonb, '{}'::jsonb, true, 20, 'fan')
on conflict do nothing;

alter table public.revenue_feature_config drop constraint if exists revenue_feature_config_revenue_product_check;
alter table public.revenue_feature_config add constraint revenue_feature_config_revenue_product_check
  check (revenue_product = any (array['competition_os', 'player_intelligence', 'transactions', 'sponsorship', 'individual']));

insert into public.revenue_feature_config (feature_key, name, description, revenue_product, is_enabled, requires_subscription, allowed_plans)
values
  ('ad_free', 'No adverts', 'Hides SKOR advert slots (competition sponsor slots stay).', 'individual', true, true, '["athlete_pro","fan_plus","starter","pro","elite"]'::jsonb),
  ('athlete_pro_badge', 'Athlete Pro badge', 'PRO badge on the public player page.', 'individual', true, true, '["athlete_pro"]'::jsonb),
  ('athlete_verification_priority', 'Priority ID verification', 'ID verification requests reviewed first.', 'individual', true, true, '["athlete_pro"]'::jsonb),
  ('fan_supporter_badge', 'SKOR+ supporter badge', 'Supporter badge on the fan hub.', 'individual', true, true, '["fan_plus"]'::jsonb)
on conflict do nothing;

-- Active individual plan codes for a user id (text). Used for public badges and queue priority only.
create or replace function private.active_plan_codes(p_user_id text)
returns text[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct lower(coalesce(s.plan_code, s.plan))), '{}')
  from public.organizer_subscriptions s
  where p_user_id is not null and s.user_id = p_user_id
    and lower(s.status) in ('active', 'trial')
    and coalesce(s.expires_at, s.current_period_end, 'infinity'::timestamptz) + make_interval(days => coalesce((select nullif(value, '')::int from public.platform_configs where key = 'subscription_grace_days' limit 1), 0)) >= now()
$$;
revoke all on function private.active_plan_codes(text) from public, anon, authenticated;

-- Public: is this player profile's owner on Athlete Pro? Returns only a yes/no for the badge.
create or replace function public.skor_profile_is_pro(p_profile_id text)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select 'athlete_pro' = any(private.active_plan_codes(p.user_id::text))
                   from public.player_profiles p where p.id::text = p_profile_id), false)
$$;
grant execute on function public.skor_profile_is_pro(text) to anon, authenticated;

-- Verification queue: Athlete Pro requests first, then oldest first; each row says whether it is priority.
do $mig$
declare v_old text; v_new text;
begin
  v_old := pg_get_functiondef('public.skor_player_verification_queue(text)'::regprocedure);
  if strpos(v_old, '''matches'', (select count(distinct pmr.match_id) from public.player_match_records pmr where pmr.profile_id::text = r.profile_id))') = 0 then raise exception 'queue: matches clause not found'; end if;
  if strpos(v_old, 'order by r.created_at)') = 0 then raise exception 'queue: order clause not found'; end if;
  v_new := replace(v_old,
    '''matches'', (select count(distinct pmr.match_id) from public.player_match_records pmr where pmr.profile_id::text = r.profile_id))',
    '''matches'', (select count(distinct pmr.match_id) from public.player_match_records pmr where pmr.profile_id::text = r.profile_id),
      ''priority'', ''athlete_pro'' = any(private.active_plan_codes(p.user_id::text)))');
  v_new := replace(v_new, 'order by r.created_at)', 'order by (''athlete_pro'' = any(private.active_plan_codes(p.user_id::text))) desc, r.created_at)');
  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('VERIFICATION_QUEUE_PRIORITY', 'function', 'skor_player_verification_queue', 'Athlete Pro verification requests listed first',
          jsonb_build_object('definition', v_old), jsonb_build_object('definition', v_new));
  execute v_new;
end $mig$;

insert into public.audit_logs(action_type, entity_type, entity_id, summary, new_value)
values ('INDIVIDUAL_PLANS_ADDED', 'subscription_plans', 'athlete_pro,fan_plus', 'Added Athlete Pro (NGN 2,000/mo) and SKOR+ (NGN 1,000/mo) with audience column',
        jsonb_build_object('features', array['ad_free','athlete_pro_badge','athlete_verification_priority','fan_supporter_badge']));

-- DOWN (manual):
--   restore skor_player_verification_queue from audit_logs where action_type='VERIFICATION_QUEUE_PRIORITY' (old_value->>'definition');
--   drop function public.skor_profile_is_pro(text); drop function private.active_plan_codes(text);
--   delete from public.revenue_feature_config where feature_key in ('ad_free','athlete_pro_badge','athlete_verification_priority','fan_supporter_badge');
--   update public.subscription_plans set is_active=false where code in ('athlete_pro','fan_plus');  -- keep rows if any payment references them
--   alter table public.subscription_plans drop column audience;
--   restore the check: check (revenue_product = any (array['competition_os','player_intelligence','transactions','sponsorship']));
