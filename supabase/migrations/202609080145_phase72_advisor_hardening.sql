-- Phase 72: cover governance foreign keys and remove overlapping permissive policies.

create index if not exists athlete_account_rights_participant_fk_idx on public.athlete_account_rights(participant_id) where participant_id is not null;
create index if not exists athlete_account_rights_fasu_fk_idx on public.athlete_account_rights(fasu_athlete_id) where fasu_athlete_id is not null;
create index if not exists competition_data_policies_owner_fk_idx on public.competition_data_policies(rights_owner_id);
create index if not exists data_correction_requests_provenance_fk_idx on public.data_correction_requests(provenance_id) where provenance_id is not null;
create index if not exists data_provenance_records_owner_fk_idx on public.data_provenance_records(rights_owner_id);

drop policy if exists data_rights_owners_admin_write on public.data_rights_owners;
create policy data_rights_owners_admin_insert on public.data_rights_owners for insert to authenticated with check (private.current_user_is_admin());
create policy data_rights_owners_admin_update on public.data_rights_owners for update to authenticated using (private.current_user_is_admin()) with check (private.current_user_is_admin());
create policy data_rights_owners_admin_delete on public.data_rights_owners for delete to authenticated using (private.current_user_is_admin());

drop policy if exists athlete_rights_manager_read on public.athlete_account_rights;
drop policy if exists athlete_rights_manager_write on public.athlete_account_rights;
drop policy if exists athlete_rights_self_update on public.athlete_account_rights;
create policy athlete_rights_read on public.athlete_account_rights for select to authenticated
using (private.can_manage_operation_space(operation_space_id) or claimed_by_user_id=(select auth.uid()));
create policy athlete_rights_manager_insert on public.athlete_account_rights for insert to authenticated
with check (private.can_manage_operation_space(operation_space_id));
create policy athlete_rights_update on public.athlete_account_rights for update to authenticated
using (private.can_manage_operation_space(operation_space_id) or claimed_by_user_id=(select auth.uid()))
with check (private.can_manage_operation_space(operation_space_id) or claimed_by_user_id=(select auth.uid()));
create policy athlete_rights_manager_delete on public.athlete_account_rights for delete to authenticated
using (private.can_manage_operation_space(operation_space_id));

drop policy if exists sponsor_inventory_public_active on public.sponsor_inventory_items;
drop policy if exists sponsor_inventory_space_manage on public.sponsor_inventory_items;
create policy sponsor_inventory_public_active_anon on public.sponsor_inventory_items for select to anon
using (status='active' and approval_status='approved' and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>=now()));
create policy sponsor_inventory_authenticated_read on public.sponsor_inventory_items for select to authenticated
using (
  (status='active' and approval_status='approved' and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>=now()))
  or (operation_space_id is not null and private.can_manage_operation_space(operation_space_id))
);
create policy sponsor_inventory_manager_insert on public.sponsor_inventory_items for insert to authenticated
with check (operation_space_id is not null and private.can_manage_operation_space(operation_space_id));
create policy sponsor_inventory_manager_update on public.sponsor_inventory_items for update to authenticated
using (operation_space_id is not null and private.can_manage_operation_space(operation_space_id))
with check (operation_space_id is not null and private.can_manage_operation_space(operation_space_id));
create policy sponsor_inventory_manager_delete on public.sponsor_inventory_items for delete to authenticated
using (operation_space_id is not null and private.can_manage_operation_space(operation_space_id));
