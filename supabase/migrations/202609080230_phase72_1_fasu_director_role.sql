-- Phase 72.1: FASU Director oversight role and governance authorization.

alter table public.fasu_operator_roles drop constraint if exists fasu_operator_roles_role_key_check;
alter table public.fasu_operator_roles add constraint fasu_operator_roles_role_key_check
check (role_key in ('fasu_director','fasu_super_admin','games_admin','sport_admin','result_operator','media_operator','skor_technical_admin'));

create or replace function private.fasu_can_manage_roles(p_edition_id uuid)
returns boolean language sql stable security definer set search_path=public,private,pg_temp as $$
  select auth.uid() is not null and (
    private.fasu_is_platform_admin()
    or exists(select 1 from public.fasu_operator_roles r where r.edition_id=p_edition_id and r.user_id=auth.uid() and r.active=true and r.role_key='fasu_super_admin')
  );
$$;
revoke all on function private.fasu_can_manage_roles(uuid) from public,anon;
grant execute on function private.fasu_can_manage_roles(uuid) to authenticated;

create or replace function private.fasu_has_operation_space_role(p_space_id uuid,p_roles text[])
returns boolean language plpgsql stable security definer set search_path=public,private,pg_temp as $$
declare s public.competition_operation_spaces;
begin
  if auth.uid() is null then return false; end if;
  if private.fasu_is_platform_admin() then return true; end if;
  select * into s from public.competition_operation_spaces where id=p_space_id;
  if s.id is null then return false; end if;
  if s.source_type='fasu_edition' then return private.fasu_has_edition_role(s.source_id::uuid,p_roles); end if;
  return private.can_manage_operation_space(p_space_id);
end;
$$;
revoke all on function private.fasu_has_operation_space_role(uuid,text[]) from public,anon;
grant execute on function private.fasu_has_operation_space_role(uuid,text[]) to authenticated;

drop policy if exists fasu_roles_self_select on public.fasu_operator_roles;
create policy fasu_roles_self_select on public.fasu_operator_roles for select to authenticated
using (user_id=(select auth.uid()) or private.fasu_can_manage_roles(edition_id));
drop policy if exists fasu_roles_admin_insert on public.fasu_operator_roles;
create policy fasu_roles_admin_insert on public.fasu_operator_roles for insert to authenticated
with check (private.fasu_can_manage_roles(edition_id));
drop policy if exists fasu_roles_admin_update on public.fasu_operator_roles;
create policy fasu_roles_admin_update on public.fasu_operator_roles for update to authenticated
using (private.fasu_can_manage_roles(edition_id)) with check (private.fasu_can_manage_roles(edition_id));

create or replace function private.enforce_fasu_sponsor_approval()
returns trigger language plpgsql security definer set search_path=public,private as $$
declare v_source_type text; v_source_id text;
begin
  if new.operation_space_id is null then return new; end if;
  select source_type,source_id into v_source_type,v_source_id from public.competition_operation_spaces where id=new.operation_space_id;
  if v_source_type='fasu_edition' and new.approval_status='approved' and coalesce(old.approval_status,'') is distinct from 'approved' then
    if not private.fasu_has_edition_role(v_source_id::uuid,array['fasu_director','fasu_super_admin','games_admin']::text[]) then
      raise exception 'FASU Director or rights-owner administrator approval is required';
    end if;
    new.approved_by_owner:=auth.uid(); new.approved_at:=now();
  elsif new.approval_status<>'approved' then new.approved_by_owner:=null; new.approved_at:=null;
  end if;
  return new;
end;
$$;

drop policy if exists sponsor_inventory_authenticated_read on public.sponsor_inventory_items;
create policy sponsor_inventory_authenticated_read on public.sponsor_inventory_items for select to authenticated using (
  (status='active' and approval_status='approved' and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>=now()))
  or private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','media_operator','skor_technical_admin'])
);
drop policy if exists sponsor_inventory_manager_insert on public.sponsor_inventory_items;
create policy sponsor_inventory_manager_insert on public.sponsor_inventory_items for insert to authenticated
with check (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','media_operator','skor_technical_admin']));
drop policy if exists sponsor_inventory_manager_update on public.sponsor_inventory_items;
create policy sponsor_inventory_manager_update on public.sponsor_inventory_items for update to authenticated
using (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','media_operator','skor_technical_admin']))
with check (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','media_operator','skor_technical_admin']));
drop policy if exists sponsor_inventory_manager_delete on public.sponsor_inventory_items;
create policy sponsor_inventory_manager_delete on public.sponsor_inventory_items for delete to authenticated
using (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']));

drop policy if exists competition_data_policies_manage on public.competition_data_policies;
create policy competition_data_policies_manage on public.competition_data_policies for all to authenticated
using (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']));
drop policy if exists data_provenance_manage on public.data_provenance_records;
create policy data_provenance_manage on public.data_provenance_records for all to authenticated
using (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']));
drop policy if exists correction_manager_read on public.data_correction_requests;
create policy correction_manager_read on public.data_correction_requests for select to authenticated
using (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']) or requested_by=(select auth.uid()));
drop policy if exists correction_manager_update on public.data_correction_requests;
create policy correction_manager_update on public.data_correction_requests for update to authenticated
using (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']));
drop policy if exists export_jobs_manager on public.data_export_jobs;
create policy export_jobs_manager on public.data_export_jobs for all to authenticated
using (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']));
drop policy if exists governance_audit_manager_read on public.data_governance_audit_log;
create policy governance_audit_manager_read on public.data_governance_audit_log for select to authenticated
using (private.fasu_has_operation_space_role(operation_space_id,array['fasu_director','fasu_super_admin','games_admin','skor_technical_admin']));

comment on function private.fasu_can_manage_roles(uuid) is 'Allows platform administrators or the edition FASU Super Admin to assign Director and operator roles.';
comment on function private.fasu_has_operation_space_role(uuid,text[]) is 'Applies high-trust FASU roles to shared governance and commercial tables while preserving other competition managers.';
