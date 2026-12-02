-- Phase 72: enforce rights-owner approval before a FASU sponsor placement is public.

create or replace function private.enforce_fasu_sponsor_approval()
returns trigger
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_source_type text;
  v_source_id text;
begin
  if new.operation_space_id is null then return new; end if;

  select source_type,source_id into v_source_type,v_source_id
  from public.competition_operation_spaces
  where id=new.operation_space_id;

  if v_source_type='fasu_edition'
     and new.approval_status='approved'
     and coalesce(old.approval_status,'') is distinct from 'approved' then
    if not private.fasu_has_edition_role(
      v_source_id::uuid,
      array['fasu_super_admin','games_admin']::text[]
    ) then
      raise exception 'FASU rights-owner approval is required to publish this placement';
    end if;
    new.approved_by_owner:=auth.uid();
    new.approved_at:=now();
  elsif new.approval_status<>'approved' then
    new.approved_by_owner:=null;
    new.approved_at:=null;
  end if;

  return new;
end;
$$;

drop trigger if exists phase72_fasu_sponsor_approval on public.sponsor_inventory_items;
create trigger phase72_fasu_sponsor_approval
before insert or update of approval_status on public.sponsor_inventory_items
for each row execute function private.enforce_fasu_sponsor_approval();

drop trigger if exists phase72_sponsor_governance_audit on public.sponsor_inventory_items;
create trigger phase72_sponsor_governance_audit
after insert or update or delete on public.sponsor_inventory_items
for each row execute function private.audit_data_governance_change();

comment on function private.enforce_fasu_sponsor_approval() is
'Prevents a FASU sponsor placement from becoming public without FASU super-admin, Games-admin or platform-admin approval.';
