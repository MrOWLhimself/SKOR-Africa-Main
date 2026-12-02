drop policy if exists championship_points_logs_auth_insert on public.championship_points_logs;
drop policy if exists championship_points_logs_auth_update on public.championship_points_logs;
drop policy if exists championship_points_logs_auth_delete on public.championship_points_logs;
create policy championship_points_logs_organizer_insert on public.championship_points_logs for insert to authenticated
with check (exists (select 1 from public.tournaments t where t.id = tournament_id and t.created_by = auth.uid()) or exists (select 1 from public.app_users u where u.id::text = auth.uid()::text and lower(u.role) in ('admin','super_admin')));
create policy championship_points_logs_organizer_update on public.championship_points_logs for update to authenticated
using (exists (select 1 from public.tournaments t where t.id = tournament_id and t.created_by = auth.uid()) or exists (select 1 from public.app_users u where u.id::text = auth.uid()::text and lower(u.role) in ('admin','super_admin')))
with check (exists (select 1 from public.tournaments t where t.id = tournament_id and t.created_by = auth.uid()) or exists (select 1 from public.app_users u where u.id::text = auth.uid()::text and lower(u.role) in ('admin','super_admin')));
create policy championship_points_logs_organizer_delete on public.championship_points_logs for delete to authenticated
using (exists (select 1 from public.tournaments t where t.id = tournament_id and t.created_by = auth.uid()) or exists (select 1 from public.app_users u where u.id::text = auth.uid()::text and lower(u.role) in ('admin','super_admin')));

drop policy if exists athlete_personal_bests_auth_insert on public.athlete_personal_bests;
drop policy if exists athlete_personal_bests_auth_update on public.athlete_personal_bests;
drop policy if exists athlete_personal_bests_auth_delete on public.athlete_personal_bests;
create policy athlete_personal_bests_organizer_insert on public.athlete_personal_bests for insert to authenticated
with check (exists (select 1 from public.tournaments t where t.id = set_at_tournament_id and t.created_by = auth.uid()) or exists (select 1 from public.app_users u where u.id::text = auth.uid()::text and lower(u.role) in ('admin','super_admin')));
create policy athlete_personal_bests_organizer_update on public.athlete_personal_bests for update to authenticated
using (exists (select 1 from public.tournaments t where t.id = set_at_tournament_id and t.created_by = auth.uid()) or exists (select 1 from public.app_users u where u.id::text = auth.uid()::text and lower(u.role) in ('admin','super_admin')))
with check (exists (select 1 from public.tournaments t where t.id = set_at_tournament_id and t.created_by = auth.uid()) or exists (select 1 from public.app_users u where u.id::text = auth.uid()::text and lower(u.role) in ('admin','super_admin')));
create policy athlete_personal_bests_organizer_delete on public.athlete_personal_bests for delete to authenticated
using (exists (select 1 from public.tournaments t where t.id = set_at_tournament_id and t.created_by = auth.uid()) or exists (select 1 from public.app_users u where u.id::text = auth.uid()::text and lower(u.role) in ('admin','super_admin')));
