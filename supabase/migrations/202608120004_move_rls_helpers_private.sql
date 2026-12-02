-- Keep privileged RLS helpers outside the exposed public API schema.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

alter function public.current_user_is_admin() set schema private;
alter function public.can_manage_competition(text) set schema private;
alter function public.can_manage_tournament(text) set schema private;
alter function public.can_manage_team(text) set schema private;
alter function public.prevent_app_user_privilege_escalation() set schema private;

create or replace function private.can_manage_competition(target_competition_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_is_admin() or exists (
    select 1 from public.competitions c
    where c.id = target_competition_id and c.created_by = auth.uid()
  ) or exists (
    select 1 from public.competition_access ca
    where ca.competition_id = target_competition_id and ca.status = 'active'
      and (ca.user_id = auth.uid()::text or lower(ca.user_email) = lower(coalesce(auth.jwt()->>'email', '')))
  );
$$;

create or replace function private.can_manage_tournament(target_tournament_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_is_admin() or exists (
    select 1 from public.tournaments t
    where t.id = target_tournament_id
      and (t.created_by = auth.uid() or private.can_manage_competition(t.competition_id))
  ) or exists (
    select 1 from public.tournament_moderators tm
    where tm.tournament_id = target_tournament_id and tm.status = 'active'
      and (tm.user_id = auth.uid()::text or lower(tm.user_email) = lower(coalesce(auth.jwt()->>'email', '')))
  );
$$;

create or replace function private.can_manage_team(target_team_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_is_admin() or exists (
    select 1 from public.teams t
    where t.id = target_team_id and (
      t.manager_user_id = auth.uid()::text
      or lower(t.manager_email) = lower(coalesce(auth.jwt()->>'email', ''))
      or t.created_by = auth.uid()
      or private.can_manage_tournament(t.tournament_id)
    )
  );
$$;

create or replace function private.prevent_app_user_privilege_escalation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() <> 'service_role'
     and not private.current_user_is_admin()
     and lower(coalesce(new.role, '')) in ('admin', 'super_admin')
     and lower(coalesce(old.role, '')) not in ('admin', 'super_admin') then
    raise exception 'Only a platform administrator can grant administrator access';
  end if;
  return new;
end;
$$;

revoke all on function private.current_user_is_admin() from public, anon;
revoke all on function private.can_manage_competition(text) from public, anon;
revoke all on function private.can_manage_tournament(text) from public, anon;
revoke all on function private.can_manage_team(text) from public, anon;
revoke all on function private.prevent_app_user_privilege_escalation() from public, anon, authenticated;
grant execute on function private.current_user_is_admin() to authenticated, service_role;
grant execute on function private.can_manage_competition(text) to authenticated, service_role;
grant execute on function private.can_manage_tournament(text) to authenticated, service_role;
grant execute on function private.can_manage_team(text) to authenticated, service_role;
