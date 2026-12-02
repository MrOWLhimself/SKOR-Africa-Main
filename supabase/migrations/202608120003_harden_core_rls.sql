-- Core production RLS hardening for SKOR Africa.
-- Service-role operations continue to bypass RLS. Browser writes are restricted
-- to the authenticated owner, an assigned moderator/manager, or a platform admin.

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_users u
    where u.id = auth.uid()::text
      and lower(coalesce(u.role, '')) in ('admin', 'super_admin')
  );
$$;

create or replace function public.can_manage_competition(target_competition_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_user_is_admin() or exists (
    select 1 from public.competitions c
    where c.id = target_competition_id and c.created_by = auth.uid()
  ) or exists (
    select 1 from public.competition_access ca
    where ca.competition_id = target_competition_id
      and ca.status = 'active'
      and (ca.user_id = auth.uid()::text or lower(ca.user_email) = lower(coalesce(auth.jwt()->>'email', '')))
  );
$$;

create or replace function public.can_manage_tournament(target_tournament_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_user_is_admin() or exists (
    select 1 from public.tournaments t
    where t.id = target_tournament_id
      and (t.created_by = auth.uid() or public.can_manage_competition(t.competition_id))
  ) or exists (
    select 1 from public.tournament_moderators tm
    where tm.tournament_id = target_tournament_id
      and tm.status = 'active'
      and (tm.user_id = auth.uid()::text or lower(tm.user_email) = lower(coalesce(auth.jwt()->>'email', '')))
  );
$$;

create or replace function public.can_manage_team(target_team_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_user_is_admin() or exists (
    select 1 from public.teams t
    where t.id = target_team_id
      and (
        t.manager_user_id = auth.uid()::text
        or lower(t.manager_email) = lower(coalesce(auth.jwt()->>'email', ''))
        or t.created_by = auth.uid()
        or public.can_manage_tournament(t.tournament_id)
      )
  );
$$;

revoke all on function public.current_user_is_admin() from public;
revoke all on function public.can_manage_competition(text) from public;
revoke all on function public.can_manage_tournament(text) from public;
revoke all on function public.can_manage_team(text) from public;
grant execute on function public.current_user_is_admin() to authenticated, service_role;
grant execute on function public.can_manage_competition(text) to authenticated, service_role;
grant execute on function public.can_manage_tournament(text) to authenticated, service_role;
grant execute on function public.can_manage_team(text) to authenticated, service_role;

create or replace function public.prevent_app_user_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role'
     and not public.current_user_is_admin()
     and lower(coalesce(new.role, '')) in ('admin', 'super_admin')
     and lower(coalesce(old.role, '')) not in ('admin', 'super_admin') then
    raise exception 'Only a platform administrator can grant administrator access';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_app_user_roles on public.app_users;
create trigger protect_app_user_roles
before update of role on public.app_users
for each row execute function public.prevent_app_user_privilege_escalation();

-- User accounts: no global authenticated writes and no public directory of roles.
drop policy if exists app_users_auth_delete on public.app_users;
drop policy if exists app_users_auth_insert on public.app_users;
drop policy if exists app_users_auth_update on public.app_users;
drop policy if exists app_users_public_read on public.app_users;
create policy app_users_select_own_or_admin on public.app_users for select to authenticated
using (id = auth.uid()::text or public.current_user_is_admin());
create policy app_users_insert_own_or_admin on public.app_users for insert to authenticated
with check ((id = auth.uid()::text and lower(coalesce(role, 'fan')) not in ('admin','super_admin')) or public.current_user_is_admin());
create policy app_users_update_own_or_admin on public.app_users for update to authenticated
using (id = auth.uid()::text or public.current_user_is_admin())
with check (id = auth.uid()::text or public.current_user_is_admin());
create policy app_users_delete_own_or_admin on public.app_users for delete to authenticated
using (id = auth.uid()::text or public.current_user_is_admin());

-- Global content and configuration are admin-managed. Published posts remain public.
drop policy if exists blog_posts_auth_delete on public.blog_posts;
drop policy if exists blog_posts_auth_insert on public.blog_posts;
drop policy if exists blog_posts_auth_update on public.blog_posts;
create policy blog_posts_admin_insert on public.blog_posts for insert to authenticated with check (public.current_user_is_admin());
create policy blog_posts_admin_update on public.blog_posts for update to authenticated using (public.current_user_is_admin()) with check (public.current_user_is_admin());
create policy blog_posts_admin_delete on public.blog_posts for delete to authenticated using (public.current_user_is_admin());

drop policy if exists platform_configs_auth_delete on public.platform_configs;
drop policy if exists platform_configs_auth_insert on public.platform_configs;
drop policy if exists platform_configs_auth_update on public.platform_configs;
create policy platform_configs_admin_insert on public.platform_configs for insert to authenticated with check (public.current_user_is_admin());
create policy platform_configs_admin_update on public.platform_configs for update to authenticated using (public.current_user_is_admin()) with check (public.current_user_is_admin());
create policy platform_configs_admin_delete on public.platform_configs for delete to authenticated using (public.current_user_is_admin());

drop policy if exists site_settings_auth_delete on public.site_settings;
drop policy if exists site_settings_auth_insert on public.site_settings;
drop policy if exists site_settings_auth_update on public.site_settings;
create policy site_settings_admin_insert on public.site_settings for insert to authenticated with check (public.current_user_is_admin());
create policy site_settings_admin_update on public.site_settings for update to authenticated using (public.current_user_is_admin()) with check (public.current_user_is_admin());
create policy site_settings_admin_delete on public.site_settings for delete to authenticated using (public.current_user_is_admin());

-- Competition and season ownership.
drop policy if exists competitions_auth_delete on public.competitions;
drop policy if exists competitions_auth_insert on public.competitions;
drop policy if exists competitions_auth_update on public.competitions;
create policy competitions_owner_insert on public.competitions for insert to authenticated with check (created_by = auth.uid() or public.current_user_is_admin());
create policy competitions_owner_update on public.competitions for update to authenticated using (public.can_manage_competition(id)) with check (public.can_manage_competition(id));
create policy competitions_owner_delete on public.competitions for delete to authenticated using (public.can_manage_competition(id));

drop policy if exists seasons_auth_delete on public.seasons;
drop policy if exists seasons_auth_insert on public.seasons;
drop policy if exists seasons_auth_update on public.seasons;
create policy seasons_manager_insert on public.seasons for insert to authenticated with check (public.can_manage_competition(competition_id));
create policy seasons_manager_update on public.seasons for update to authenticated using (public.can_manage_competition(competition_id)) with check (public.can_manage_competition(competition_id));
create policy seasons_manager_delete on public.seasons for delete to authenticated using (public.can_manage_competition(competition_id));

drop policy if exists historical_seasons_auth_delete on public.historical_seasons;
drop policy if exists historical_seasons_auth_insert on public.historical_seasons;
drop policy if exists historical_seasons_auth_update on public.historical_seasons;
create policy historical_seasons_manager_insert on public.historical_seasons for insert to authenticated with check (public.can_manage_competition(competition_id));
create policy historical_seasons_manager_update on public.historical_seasons for update to authenticated using (public.can_manage_competition(competition_id)) with check (public.can_manage_competition(competition_id));
create policy historical_seasons_manager_delete on public.historical_seasons for delete to authenticated using (public.can_manage_competition(competition_id));

drop policy if exists competition_hall_of_fames_auth_delete on public.competition_hall_of_fames;
drop policy if exists competition_hall_of_fames_auth_insert on public.competition_hall_of_fames;
drop policy if exists competition_hall_of_fames_auth_update on public.competition_hall_of_fames;
create policy hall_of_fame_manager_insert on public.competition_hall_of_fames for insert to authenticated with check (public.can_manage_competition(competition_id));
create policy hall_of_fame_manager_update on public.competition_hall_of_fames for update to authenticated using (public.can_manage_competition(competition_id)) with check (public.can_manage_competition(competition_id));
create policy hall_of_fame_manager_delete on public.competition_hall_of_fames for delete to authenticated using (public.can_manage_competition(competition_id));

-- Tournament data integrity.
drop policy if exists teams_auth_delete on public.teams;
drop policy if exists teams_auth_insert on public.teams;
drop policy if exists teams_auth_update on public.teams;
create policy teams_manager_insert on public.teams for insert to authenticated with check (public.can_manage_tournament(tournament_id));
create policy teams_manager_update on public.teams for update to authenticated using (public.can_manage_team(id)) with check (public.can_manage_team(id));
create policy teams_manager_delete on public.teams for delete to authenticated using (public.can_manage_team(id));

drop policy if exists tournament_players_auth_delete on public.tournament_players;
drop policy if exists tournament_players_auth_insert on public.tournament_players;
drop policy if exists tournament_players_auth_update on public.tournament_players;
create policy tournament_players_manager_insert on public.tournament_players for insert to authenticated with check (public.can_manage_team(team_id));
create policy tournament_players_manager_update on public.tournament_players for update to authenticated using (public.can_manage_team(team_id)) with check (public.can_manage_team(team_id));
create policy tournament_players_manager_delete on public.tournament_players for delete to authenticated using (public.can_manage_team(team_id));

drop policy if exists tournament_groups_auth_delete on public.tournament_groups;
drop policy if exists tournament_groups_auth_insert on public.tournament_groups;
drop policy if exists tournament_groups_auth_update on public.tournament_groups;
create policy tournament_groups_manager_insert on public.tournament_groups for insert to authenticated with check (public.can_manage_tournament(tournament_id));
create policy tournament_groups_manager_update on public.tournament_groups for update to authenticated using (public.can_manage_tournament(tournament_id)) with check (public.can_manage_tournament(tournament_id));
create policy tournament_groups_manager_delete on public.tournament_groups for delete to authenticated using (public.can_manage_tournament(tournament_id));

drop policy if exists tournament_stages_auth_delete on public.tournament_stages;
drop policy if exists tournament_stages_auth_insert on public.tournament_stages;
drop policy if exists tournament_stages_auth_update on public.tournament_stages;
create policy tournament_stages_manager_insert on public.tournament_stages for insert to authenticated with check (public.can_manage_tournament(tournament_id));
create policy tournament_stages_manager_update on public.tournament_stages for update to authenticated using (public.can_manage_tournament(tournament_id)) with check (public.can_manage_tournament(tournament_id));
create policy tournament_stages_manager_delete on public.tournament_stages for delete to authenticated using (public.can_manage_tournament(tournament_id));

drop policy if exists standings_auth_delete on public.standings;
drop policy if exists standings_auth_insert on public.standings;
drop policy if exists standings_auth_update on public.standings;
create policy standings_manager_insert on public.standings for insert to authenticated with check (public.can_manage_tournament(tournament_id));
create policy standings_manager_update on public.standings for update to authenticated using (public.can_manage_tournament(tournament_id)) with check (public.can_manage_tournament(tournament_id));
create policy standings_manager_delete on public.standings for delete to authenticated using (public.can_manage_tournament(tournament_id));

drop policy if exists match_events_auth_delete on public.match_events;
drop policy if exists match_events_auth_insert on public.match_events;
drop policy if exists match_events_auth_update on public.match_events;
create policy match_events_manager_insert on public.match_events for insert to authenticated with check (public.can_manage_tournament(tournament_id));
create policy match_events_manager_update on public.match_events for update to authenticated using (public.can_manage_tournament(tournament_id)) with check (public.can_manage_tournament(tournament_id));
create policy match_events_manager_delete on public.match_events for delete to authenticated using (public.can_manage_tournament(tournament_id));

drop policy if exists match_squads_auth_delete on public.match_squads;
drop policy if exists match_squads_auth_insert on public.match_squads;
drop policy if exists match_squads_auth_update on public.match_squads;
create policy match_squads_manager_insert on public.match_squads for insert to authenticated with check (public.can_manage_team(team_id));
create policy match_squads_manager_update on public.match_squads for update to authenticated using (public.can_manage_team(team_id)) with check (public.can_manage_team(team_id));
create policy match_squads_manager_delete on public.match_squads for delete to authenticated using (public.can_manage_team(team_id));

drop policy if exists match_lineups_auth_delete on public.match_lineups;
drop policy if exists match_lineups_auth_insert on public.match_lineups;
drop policy if exists match_lineups_auth_update on public.match_lineups;
create policy match_lineups_manager_insert on public.match_lineups for insert to authenticated with check (public.can_manage_team(team_id));
create policy match_lineups_manager_update on public.match_lineups for update to authenticated using (public.can_manage_team(team_id)) with check (public.can_manage_team(team_id));
create policy match_lineups_manager_delete on public.match_lineups for delete to authenticated using (public.can_manage_team(team_id));

