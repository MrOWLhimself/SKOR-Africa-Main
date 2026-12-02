-- Phase 5 security completion: private resolver, admin policies and OOU office pilot.

create or replace function app_private.resolve_commercial_entitlement(p_owner_type text,p_owner_id text,p_feature_key text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  with account as (
    select id from public.commercial_billing_accounts where owner_type=p_owner_type and owner_id=p_owner_id and status='active'
  )
  select exists(
    select 1 from public.commercial_entitlement_grants g join public.commercial_features f on f.id=g.feature_id
    where g.billing_account_id in(select id from account) and f.feature_key=p_feature_key and g.status='active'
      and g.starts_at<=now() and (g.expires_at is null or g.expires_at>now())
      and coalesce((g.entitlement_value #>> '{}')::boolean,true)
  ) or exists(
    select 1 from public.commercial_subscriptions s join public.commercial_plan_features pf on pf.plan_id=s.plan_id join public.commercial_features f on f.id=pf.feature_id
    where s.billing_account_id in(select id from account) and f.feature_key=p_feature_key
      and s.status in('active','trialing','grace_period') and s.starts_at<=now()
      and (s.expires_at is null or s.expires_at>now()) and (s.current_period_end is null or s.current_period_end>now())
      and coalesce((pf.entitlement_value #>> '{}')::boolean,true)
  ) or exists(
    select 1 from public.club_entitlements ce where p_owner_type='club' and ce.club_id=p_owner_id and ce.status='active'
      and ce.starts_at<=now() and (ce.ends_at is null or ce.ends_at>now())
      and (ce.features ? p_feature_key or ce.plan_key in('pro','plus','club_pro'))
  );
$$;

revoke all on function app_private.resolve_commercial_entitlement(text,text,text) from public;
grant execute on function app_private.resolve_commercial_entitlement(text,text,text) to anon,authenticated;

create or replace function public.has_commercial_entitlement(p_owner_type text,p_owner_id text,p_feature_key text)
returns boolean language sql stable security invoker set search_path=public,pg_temp as $$
 select app_private.resolve_commercial_entitlement(p_owner_type,p_owner_id,p_feature_key);
$$;

create or replace function app_private.is_platform_commercial_admin()
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from public.app_users u where u.id=(select auth.uid())::text and u.role in('super_admin','admin'));
$$;
revoke all on function app_private.is_platform_commercial_admin() from public,anon;
grant execute on function app_private.is_platform_commercial_admin() to authenticated;

create policy athlete_representative_parties_read on public.athlete_representatives for select to authenticated
using (sport_person_id=public.current_sport_person_id() or representative_user_id=(select auth.uid()) or app_private.is_platform_commercial_admin());
create policy recruitment_opportunity_verified_scout_insert on public.recruitment_opportunities for insert to authenticated
with check (exists(select 1 from public.scout_profiles_v2 s where s.id=created_by_scout_id and s.user_id=(select auth.uid()) and s.organization_id=organization_id and s.verification_status='verified' and s.status='active'));
create policy recruitment_opportunity_owner_update on public.recruitment_opportunities for update to authenticated
using (exists(select 1 from public.scout_profiles_v2 s where s.id=created_by_scout_id and s.user_id=(select auth.uid()) and s.verification_status='verified'))
with check (exists(select 1 from public.scout_profiles_v2 s where s.id=created_by_scout_id and s.user_id=(select auth.uid()) and s.organization_id=organization_id and s.verification_status='verified'));
create policy commercial_ad_events_admin_read on public.commercial_ad_events for select to authenticated using (app_private.is_platform_commercial_admin());
create policy commercial_revenue_allocations_account_read on public.commercial_revenue_allocations for select to authenticated
using (app_private.current_user_can_manage_billing_account(beneficiary_billing_account_id));

grant select on public.athlete_representatives,public.commercial_ad_events,public.commercial_revenue_allocations to authenticated;
grant insert,update on public.recruitment_opportunities to authenticated;

-- Sports Office pilot belongs to each OOU Office, never its current director.
insert into public.commercial_billing_accounts(owner_type,owner_id,display_name,default_currency,metadata)
select 'sports_office',o.id::text,o.title,'NGN',jsonb_build_object('institution_id',o.institution_id,'pilot','OOU')
from public.institution_offices o join public.institution_profiles ip on ip.id=o.institution_id
where ip.slug in('oou','olabisi-onabanjo-university') and o.status='active'
on conflict(owner_type,owner_id) do update set display_name=excluded.display_name;

insert into public.commercial_subscriptions(billing_account_id,plan_id,access_type,status,starts_at,metadata)
select ba.id,p.id,'partner_pilot','active',now(),jsonb_build_object('reason','OOU Sports Office Production Pilot','expiry','NOT CONFIGURED','cost','NGN 0 during approved pilot')
from public.commercial_billing_accounts ba join public.commercial_plans p on p.plan_key='sports_office.pro'
where ba.owner_type='sports_office' and ba.metadata->>'pilot'='OOU'
and not exists(select 1 from public.commercial_subscriptions s where s.billing_account_id=ba.id and s.plan_id=p.id and s.access_type='partner_pilot' and s.status='active');

