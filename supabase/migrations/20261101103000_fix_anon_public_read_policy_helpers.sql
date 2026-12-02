-- Problem: public-read RLS policies on 15 tables (season_reviews, fan_missions, fan_reward_catalog,
-- fan_commercial_campaigns, rating_configurations, rating_rules, tournament_transfer_settings, ...)
-- call private.current_user_is_admin() / can_manage_* helpers. The anon role had no EXECUTE on them,
-- so every logged-out read of those tables failed with
-- "permission denied for function current_user_is_admin" (~275 errors/day).
--
-- 1) Harden the email comparison: an anonymous caller's email was coalesced to '' and could match a
--    row whose stored email is ''. nullif(...,'') makes a missing email never match. Behaviour for
--    signed-in users with an email is unchanged.
create or replace function private.can_manage_club(target_club_id text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select private.current_user_is_admin() or exists (
    select 1 from public.clubs c where c.id = target_club_id and (
      c.owner_user_id = (select auth.uid())::text
      or lower(c.manager_email) = lower(nullif((select auth.jwt()->>'email'), ''))
    )
  ) or exists (
    select 1 from public.club_roles cr where cr.club_id = target_club_id
      and cr.status = 'active'
      and (cr.user_id = (select auth.uid())::text
        or lower(cr.user_email) = lower(nullif((select auth.jwt()->>'email'), '')))
      and lower(cr.role) in ('owner','manager','admin')
  );
$function$;

create or replace function private.can_manage_competition(target_competition_id text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select private.current_user_is_admin() or exists (
    select 1 from public.competitions c
    where c.id = target_competition_id and c.created_by = auth.uid()
  ) or exists (
    select 1 from public.competition_access ca
    where ca.competition_id = target_competition_id and ca.status = 'active'
      and (ca.user_id = auth.uid()::text or lower(ca.user_email) = lower(nullif(auth.jwt()->>'email', '')))
  );
$function$;

create or replace function private.can_manage_tournament(target_tournament_id text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select private.current_user_is_admin() or exists (
    select 1 from public.tournaments t
    where t.id = target_tournament_id
      and (t.created_by = auth.uid() or private.can_manage_competition(t.competition_id))
  ) or exists (
    select 1 from public.tournament_moderators tm
    where tm.tournament_id = target_tournament_id and tm.status = 'active'
      and (tm.user_id = auth.uid()::text or lower(tm.user_email) = lower(nullif(auth.jwt()->>'email', '')))
  );
$function$;

-- 2) Let RLS policies evaluate these helpers for logged-out visitors. Each returns false when
--    auth.uid() is null, so anon gains no extra access.
grant execute on function private.current_user_is_admin() to anon;
grant execute on function private.can_manage_competition(text) to anon;
grant execute on function private.can_manage_match(text) to anon;
grant execute on function private.can_manage_club(text) to anon;
