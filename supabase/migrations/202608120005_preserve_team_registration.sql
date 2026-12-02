-- Preserve legitimate club-manager registration after core RLS hardening.
drop policy if exists teams_manager_insert on public.teams;
create policy teams_manager_insert on public.teams for insert to authenticated
with check (
  private.can_manage_tournament(tournament_id)
  or created_by = auth.uid()
  or manager_user_id = auth.uid()::text
  or lower(manager_email) = lower(coalesce(auth.jwt()->>'email', ''))
);

drop policy if exists standings_manager_insert on public.standings;
create policy standings_manager_insert on public.standings for insert to authenticated
with check (
  private.can_manage_tournament(tournament_id)
  or private.can_manage_team(team_id)
);

