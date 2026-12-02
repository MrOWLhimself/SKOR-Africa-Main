-- Phase 72: bind FASU operational records to provenance, produce governed exports,
-- and make sponsor banners rights-aware.

create or replace function private.sync_fasu_record_governance()
returns trigger language plpgsql security definer set search_path=public,private as $$
declare
  v_edition uuid:=case when tg_op='DELETE' then old.edition_id else new.edition_id end;
  v_record_id text:=case when tg_op='DELETE' then old.id::text else new.id::text end;
  v_space uuid; v_owner uuid; v_entity text; v_verification text:='provisional';
begin
  select s.id into v_space from public.competition_operation_spaces s where s.source_type='fasu_edition' and s.source_id=v_edition::text;
  select id into v_owner from public.data_rights_owners where owner_code='FASU';
  if v_space is null or v_owner is null then return case when tg_op='DELETE' then old else new end; end if;
  v_entity:=case tg_table_name when 'fasu_athletes' then 'athlete' when 'fasu_institutions' then 'institution' when 'fasu_schedule_items' then 'fixture' when 'fasu_results' then 'result' when 'fasu_medals' then 'medal' else 'record' end;
  if tg_table_name='fasu_results' and tg_op<>'DELETE' then v_verification:=coalesce(new.verification_status,'provisional'); end if;
  if tg_table_name='fasu_medals' then v_verification:='official'; end if;
  if tg_op='DELETE' then
    update public.data_provenance_records set correction_status='under_review',metadata=metadata||jsonb_build_object('source_deleted_at',now()),updated_at=now()
    where operation_space_id=v_space and entity_type=v_entity and entity_id=v_record_id;
  else
    insert into public.data_provenance_records(operation_space_id,rights_owner_id,entity_type,entity_id,source_competition_id,source_record_id,source_type,verification_status,public_archive_allowed,commercial_use_allowed,third_party_licensing_allowed,ai_training_allowed,verified_by,verified_at,metadata)
    values(v_space,v_owner,v_entity,v_record_id,v_edition::text,v_record_id,case when v_verification='official' then 'official' else 'provisional' end,v_verification,true,false,false,false,
      case when tg_table_name='fasu_results' then new.verified_by else null end,
      case when tg_table_name='fasu_results' then new.verified_at else null end,
      jsonb_build_object('source_table',tg_table_name))
    on conflict(operation_space_id,entity_type,entity_id) do update set verification_status=excluded.verification_status,source_type=excluded.source_type,verified_by=excluded.verified_by,verified_at=excluded.verified_at,metadata=data_provenance_records.metadata||excluded.metadata,updated_at=now();
    if tg_table_name='fasu_athletes' then
      insert into public.athlete_account_rights(operation_space_id,fasu_athlete_id,profile_origin,account_status)
      values(v_space,new.id,'federation_import','unclaimed') on conflict(operation_space_id,fasu_athlete_id) where fasu_athlete_id is not null do nothing;
    end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end; $$;

do $$ declare t text; begin
  foreach t in array array['fasu_athletes','fasu_institutions','fasu_schedule_items','fasu_results','fasu_medals'] loop
    execute format('drop trigger if exists phase72_governance_sync on public.%I',t);
    execute format('create trigger phase72_governance_sync after insert or update or delete on public.%I for each row execute function private.sync_fasu_record_governance()',t);
  end loop;
end $$;

insert into public.data_provenance_records(operation_space_id,rights_owner_id,entity_type,entity_id,source_competition_id,source_record_id,source_type,verification_status,public_archive_allowed,commercial_use_allowed,third_party_licensing_allowed,ai_training_allowed,metadata)
select s.id,o.id,x.entity_type,x.entity_id,e.id::text,x.entity_id,x.source_type,x.verification_status,true,false,false,false,jsonb_build_object('source_table',x.source_table,'backfilled',true)
from public.fasu_games_editions e
join public.competition_operation_spaces s on s.source_type='fasu_edition' and s.source_id=e.id::text
join public.data_rights_owners o on o.owner_code='FASU'
cross join lateral(
  select 'athlete'::text,a.id::text,'provisional'::text,'provisional'::text,'fasu_athletes'::text from public.fasu_athletes a where a.edition_id=e.id
  union all select 'institution',i.id::text,'provisional','provisional','fasu_institutions' from public.fasu_institutions i where i.edition_id=e.id
  union all select 'fixture',f.id::text,'provisional','provisional','fasu_schedule_items' from public.fasu_schedule_items f where f.edition_id=e.id
  union all select 'result',r.id::text,case when r.verification_status='official' then 'official' else 'provisional' end,r.verification_status,'fasu_results' from public.fasu_results r where r.edition_id=e.id
  union all select 'medal',m.id::text,'official','official','fasu_medals' from public.fasu_medals m where m.edition_id=e.id
)x(entity_type,entity_id,source_type,verification_status,source_table)
on conflict(operation_space_id,entity_type,entity_id) do nothing;

insert into public.athlete_account_rights(operation_space_id,fasu_athlete_id,profile_origin,account_status)
select s.id,a.id,'federation_import','unclaimed' from public.fasu_athletes a join public.competition_operation_spaces s on s.source_type='fasu_edition' and s.source_id=a.edition_id::text
on conflict(operation_space_id,fasu_athlete_id) where fasu_athlete_id is not null do nothing;

create or replace function public.generate_fasu_data_export(p_job_id uuid)
returns jsonb language plpgsql security invoker set search_path=public,private as $$
declare j public.data_export_jobs; v_edition uuid; payload jsonb; total_rows bigint;
begin
  select * into j from public.data_export_jobs where id=p_job_id for update;
  if j.id is null then raise exception 'Export job not found'; end if;
  if not private.can_manage_operation_space(j.operation_space_id) then raise exception 'Operation-space management access required'; end if;
  select source_id::uuid into v_edition from public.competition_operation_spaces where id=j.operation_space_id and source_type='fasu_edition';
  if v_edition is null then raise exception 'This exporter currently supports FASU edition workspaces'; end if;
  update public.data_export_jobs set status='processing',started_at=now(),error_message=null where id=j.id;
  select jsonb_build_object(
    'export_version','72.0','generated_at',now(),'edition',(select to_jsonb(e) from public.fasu_games_editions e where e.id=v_edition),
    'institutions',(select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from public.fasu_institutions i where i.edition_id=v_edition),
    'athletes',(select coalesce(jsonb_agg(case when j.include_private_data then to_jsonb(a) else to_jsonb(a)-'date_of_birth' end),'[]'::jsonb) from public.fasu_athletes a where a.edition_id=v_edition),
    'sports',(select coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) from public.fasu_sports s where s.edition_id=v_edition),
    'fixtures',(select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) from public.fasu_schedule_items f where f.edition_id=v_edition),
    'results',(select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) from public.fasu_results r where r.edition_id=v_edition),
    'medals',(select coalesce(jsonb_agg(to_jsonb(m)),'[]'::jsonb) from public.fasu_medals m where m.edition_id=v_edition),
    'provenance',(select coalesce(jsonb_agg(to_jsonb(p)),'[]'::jsonb) from public.data_provenance_records p where p.operation_space_id=j.operation_space_id)
  ) into payload;
  total_rows:=jsonb_array_length(payload->'institutions')+jsonb_array_length(payload->'athletes')+jsonb_array_length(payload->'sports')+jsonb_array_length(payload->'fixtures')+jsonb_array_length(payload->'results')+jsonb_array_length(payload->'medals');
  update public.data_export_jobs set status='ready',completed_at=now(),expires_at=now()+interval '24 hours',row_count=total_rows,checksum=encode(digest(payload::text,'sha256'),'hex') where id=j.id;
  return payload;
exception when others then
  update public.data_export_jobs set status='failed',completed_at=now(),error_message=sqlerrm where id=p_job_id;
  raise;
end; $$;
grant execute on function public.generate_fasu_data_export(uuid) to authenticated;

alter table public.sponsor_inventory_items add column if not exists operation_space_id uuid references public.competition_operation_spaces(id) on delete cascade;
alter table public.sponsor_inventory_items add column if not exists placement_key text;
alter table public.sponsor_inventory_items add column if not exists creative_url text;
alter table public.sponsor_inventory_items add column if not exists destination_url text;
alter table public.sponsor_inventory_items add column if not exists desktop_size text;
alter table public.sponsor_inventory_items add column if not exists mobile_size text;
alter table public.sponsor_inventory_items add column if not exists starts_at timestamptz;
alter table public.sponsor_inventory_items add column if not exists ends_at timestamptz;
alter table public.sponsor_inventory_items add column if not exists approval_status text not null default 'draft' check (approval_status in ('draft','pending_fasu','approved','rejected','paused'));
alter table public.sponsor_inventory_items add column if not exists approved_by_owner uuid;
alter table public.sponsor_inventory_items add column if not exists approved_at timestamptz;
alter table public.sponsor_inventory_items add column if not exists rights_owner text;
alter table public.sponsor_inventory_items add column if not exists fasu_attributable boolean not null default false;
alter table public.sponsor_inventory_items add column if not exists gross_revenue_minor bigint not null default 0;
alter table public.sponsor_inventory_items add column if not exists fasu_share_minor bigint not null default 0;
alter table public.sponsor_inventory_items add column if not exists skor_share_minor bigint not null default 0;
alter table public.sponsor_inventory_items add column if not exists impression_count bigint not null default 0;
alter table public.sponsor_inventory_items add column if not exists click_count bigint not null default 0;
create index if not exists sponsor_inventory_space_placement_idx on public.sponsor_inventory_items(operation_space_id,placement_key,approval_status,starts_at,ends_at);

drop policy if exists sponsor_inventory_public_active on public.sponsor_inventory_items;
create policy sponsor_inventory_public_active on public.sponsor_inventory_items for select to anon,authenticated using (status='active' and approval_status='approved' and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>=now()));
drop policy if exists sponsor_inventory_space_manage on public.sponsor_inventory_items;
create policy sponsor_inventory_space_manage on public.sponsor_inventory_items for all to authenticated using (operation_space_id is not null and private.can_manage_operation_space(operation_space_id)) with check (operation_space_id is not null and private.can_manage_operation_space(operation_space_id));
grant select on public.sponsor_inventory_items to anon,authenticated;
grant insert,update,delete on public.sponsor_inventory_items to authenticated;

comment on function public.generate_fasu_data_export(uuid) is 'Produces an authorized machine-readable FASU export and records row count, expiry and SHA-256 checksum.';
comment on table public.sponsor_inventory_items is 'Competition-scoped sponsor placements with approval, delivery and revenue attribution.';
