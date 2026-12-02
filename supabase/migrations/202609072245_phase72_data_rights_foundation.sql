-- Phase 72: reusable competition data rights, consent, corrections, audit and export foundation.
create extension if not exists pgcrypto;

create table if not exists public.data_rights_owners (
  id uuid primary key default gen_random_uuid(),
  owner_code text not null unique,
  organization_name text not null,
  country_code text,
  default_public_archive_allowed boolean not null default true,
  default_commercial_use text not null default 'approval_required' check (default_commercial_use in ('allowed','approval_required','prohibited')),
  default_third_party_licensing text not null default 'approval_required' check (default_third_party_licensing in ('allowed','approval_required','prohibited')),
  default_ai_training text not null default 'prohibited' check (default_ai_training in ('allowed','approval_required','prohibited')),
  status text not null default 'active' check (status in ('active','suspended','terminated')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.competition_data_policies (
  id uuid primary key default gen_random_uuid(),
  operation_space_id uuid not null references public.competition_operation_spaces(id) on delete cascade,
  rights_owner_id uuid not null references public.data_rights_owners(id),
  policy_version text not null default '1.0',
  source_data_owner text not null,
  derived_analytics_owner text not null default 'SKOR Africa',
  public_archive_allowed boolean not null default true,
  commercial_use text not null default 'approval_required' check (commercial_use in ('allowed','approval_required','prohibited')),
  third_party_licensing text not null default 'approval_required' check (third_party_licensing in ('allowed','approval_required','prohibited')),
  ai_training text not null default 'prohibited' check (ai_training in ('allowed','approval_required','prohibited')),
  scouting_use text not null default 'athlete_opt_in' check (scouting_use in ('allowed','athlete_opt_in','approval_required','prohibited')),
  restricted_fields text[] not null default array['email','phone','date_of_birth','identity_document','medical_data'],
  effective_from timestamptz not null default now(),
  effective_until timestamptz,
  approved_by_owner uuid,
  approved_at timestamptz,
  status text not null default 'draft' check (status in ('draft','active','superseded','terminated')),
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(operation_space_id, policy_version)
);

create unique index if not exists competition_data_policies_one_active_idx
on public.competition_data_policies(operation_space_id) where status='active';

create table if not exists public.data_provenance_records (
  id uuid primary key default gen_random_uuid(),
  operation_space_id uuid not null references public.competition_operation_spaces(id) on delete cascade,
  rights_owner_id uuid not null references public.data_rights_owners(id),
  entity_type text not null check (entity_type in ('competition','institution','team','athlete','fixture','result','event','medal','standing','statistic','record','media')),
  entity_id text not null,
  source_competition_id text,
  source_record_id text,
  source_type text not null default 'official' check (source_type in ('official','provisional','skor_derived','external_verified','imported')),
  verification_status text not null default 'provisional' check (verification_status in ('provisional','submitted','verified','official','disputed','corrected')),
  correction_status text not null default 'none' check (correction_status in ('none','requested','under_review','approved','rejected','applied')),
  public_archive_allowed boolean not null default true,
  commercial_use_allowed boolean not null default false,
  third_party_licensing_allowed boolean not null default false,
  ai_training_allowed boolean not null default false,
  verified_by uuid,
  verified_at timestamptz,
  checksum text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(operation_space_id,entity_type,entity_id)
);
create index if not exists data_provenance_space_type_idx on public.data_provenance_records(operation_space_id,entity_type,verification_status);
create index if not exists data_provenance_source_idx on public.data_provenance_records(source_competition_id,source_record_id);

create table if not exists public.athlete_account_rights (
  id uuid primary key default gen_random_uuid(),
  operation_space_id uuid not null references public.competition_operation_spaces(id) on delete cascade,
  participant_id uuid references public.competition_participants(id) on delete cascade,
  fasu_athlete_id uuid references public.fasu_athletes(id) on delete cascade,
  profile_origin text not null default 'competition_record' check (profile_origin in ('competition_record','self_registered','institution_import','federation_import')),
  account_status text not null default 'unclaimed' check (account_status in ('unclaimed','claim_pending','claimed','independent_account','restricted','closed')),
  claimed_by_user_id uuid,
  claimed_at timestamptz,
  terms_version text,
  terms_accepted_at timestamptz,
  privacy_version text,
  privacy_accepted_at timestamptz,
  scouting_opt_in boolean not null default false,
  scouting_opt_in_at timestamptz,
  commercial_profile_opt_in boolean not null default false,
  commercial_profile_opt_in_at timestamptz,
  marketing_opt_in boolean not null default false,
  consent_withdrawn_at timestamptz,
  consent_evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint athlete_account_rights_identity_check check (num_nonnulls(participant_id,fasu_athlete_id)=1)
);
create unique index if not exists athlete_account_rights_participant_uidx on public.athlete_account_rights(operation_space_id,participant_id) where participant_id is not null;
create unique index if not exists athlete_account_rights_fasu_uidx on public.athlete_account_rights(operation_space_id,fasu_athlete_id) where fasu_athlete_id is not null;
create index if not exists athlete_account_rights_user_idx on public.athlete_account_rights(claimed_by_user_id) where claimed_by_user_id is not null;

create table if not exists public.data_correction_requests (
  id uuid primary key default gen_random_uuid(),
  operation_space_id uuid not null references public.competition_operation_spaces(id) on delete cascade,
  provenance_id uuid references public.data_provenance_records(id),
  entity_type text not null,
  entity_id text not null,
  field_name text,
  current_value jsonb,
  requested_value jsonb,
  reason text not null,
  source_document_url text,
  status text not null default 'submitted' check (status in ('draft','submitted','under_review','approved','rejected','applied','withdrawn')),
  requested_by uuid default auth.uid(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  applied_by uuid,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists data_corrections_queue_idx on public.data_correction_requests(operation_space_id,status,created_at desc);

create table if not exists public.data_export_jobs (
  id uuid primary key default gen_random_uuid(),
  operation_space_id uuid not null references public.competition_operation_spaces(id) on delete cascade,
  format text not null check (format in ('csv','json')),
  dataset_scope text[] not null default array['institutions','athletes','fixtures','results','standings','medals','statistics','records'],
  include_private_data boolean not null default false,
  legal_basis text not null default 'rights_owner_export',
  status text not null default 'queued' check (status in ('queued','processing','ready','failed','expired')),
  requested_by uuid not null default auth.uid(),
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz,
  storage_path text,
  row_count bigint not null default 0,
  checksum text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists data_export_jobs_space_idx on public.data_export_jobs(operation_space_id,requested_at desc);

create table if not exists public.data_governance_audit_log (
  id bigint generated always as identity primary key,
  operation_space_id uuid references public.competition_operation_spaces(id) on delete restrict,
  actor_user_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_value jsonb,
  new_value jsonb,
  reason text,
  request_id text,
  occurred_at timestamptz not null default now()
);
create index if not exists governance_audit_space_time_idx on public.data_governance_audit_log(operation_space_id,occurred_at desc);
create index if not exists governance_audit_entity_idx on public.data_governance_audit_log(entity_type,entity_id,occurred_at desc);

insert into public.data_rights_owners(owner_code,organization_name,country_code,default_public_archive_allowed,default_commercial_use,default_third_party_licensing,default_ai_training,metadata)
values('FASU','Federation of Africa University Sports',null,true,'approval_required','approval_required','prohibited','{"platform":"FASU Digital Games Platform","technology_provider":"SKOR Africa"}'::jsonb)
on conflict(owner_code) do update set organization_name=excluded.organization_name,updated_at=now();

alter table public.competition_operation_spaces drop constraint if exists competition_operation_spaces_source_type_check;
alter table public.competition_operation_spaces add constraint competition_operation_spaces_source_type_check
check (source_type in ('competition','multi_sport_game','tournament','standalone','fasu_edition'));

insert into public.competition_operation_spaces(source_type,source_id,name,short_name,slug,logo_url,primary_color,secondary_color,start_date,end_date,timezone,status,created_by,settings)
select 'fasu_edition',e.id::text,e.name,'FASU',e.slug||'-operations',null,'#137A3C','#42E17C',e.starts_on,e.ends_on,'Africa/Cairo','draft',null,
  jsonb_build_object('modules',jsonb_build_object('participants',true,'results',true,'medals',true,'governance',true,'exports',true,'sponsors',true),'fasu_edition_id',e.id)
from public.fasu_games_editions e
where not exists(select 1 from public.competition_operation_spaces s where s.source_type='fasu_edition' and s.source_id=e.id::text);

create or replace function private.can_manage_operation_space(p_space_id uuid)
returns boolean language plpgsql stable security definer set search_path=public,private as $$
declare v_uid uuid:=auth.uid(); v_source_type text; v_source_id text; v_competition_id text;
begin
  if v_uid is null then return false; end if;
  if private.current_user_is_admin() then return true; end if;
  if exists(select 1 from public.competition_operation_spaces s where s.id=p_space_id and s.created_by=v_uid) then return true; end if;
  if exists(select 1 from public.competition_operation_memberships m where m.operation_space_id=p_space_id and m.user_id=v_uid and m.status='active') then return true; end if;
  select source_type,source_id into v_source_type,v_source_id from public.competition_operation_spaces where id=p_space_id;
  if v_source_type='multi_sport_game' and v_source_id is not null then return private.can_manage_game(v_source_id::uuid); end if;
  if v_source_type='competition' and v_source_id is not null then return private.can_manage_competition(v_source_id); end if;
  if v_source_type='fasu_edition' and v_source_id is not null then return private.fasu_has_edition_role(v_source_id::uuid); end if;
  if v_source_type='tournament' and v_source_id is not null then
    select competition_id into v_competition_id from public.tournaments where id=v_source_id;
    return exists(select 1 from public.tournaments t where t.id=v_source_id and t.created_by=v_uid)
      or (v_competition_id is not null and private.can_manage_competition(v_competition_id));
  end if;
  return false;
exception when others then return false;
end; $$;

insert into public.competition_data_policies(operation_space_id,rights_owner_id,policy_version,source_data_owner,derived_analytics_owner,public_archive_allowed,commercial_use,third_party_licensing,ai_training,scouting_use,status,metadata)
select s.id,o.id,'1.0','Federation of Africa University Sports','SKOR Africa',true,'approval_required','approval_required','prohibited','athlete_opt_in','active',
  jsonb_build_object('agreement_stage','pilot','competition','Cairo 2026')
from public.competition_operation_spaces s cross join public.data_rights_owners o
where s.source_type='fasu_edition' and o.owner_code='FASU'
on conflict(operation_space_id,policy_version) do nothing;

create or replace function private.audit_data_governance_change()
returns trigger language plpgsql security definer set search_path=public,private as $$
declare v_space uuid; v_entity text; v_id text;
begin
  v_space:=coalesce(case when tg_op='DELETE' then old.operation_space_id else new.operation_space_id end,null);
  v_entity:=tg_table_name;
  v_id:=case when tg_op='DELETE' then old.id::text else new.id::text end;
  insert into public.data_governance_audit_log(operation_space_id,actor_user_id,actor_role,action,entity_type,entity_id,old_value,new_value)
  values(v_space,auth.uid(),coalesce((auth.jwt()->'app_metadata'->>'role'),'authenticated'),lower(tg_op),v_entity,v_id,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return case when tg_op='DELETE' then old else new end;
end; $$;

do $$ declare t text; begin
  foreach t in array array['competition_data_policies','data_provenance_records','athlete_account_rights','data_correction_requests','data_export_jobs'] loop
    execute format('drop trigger if exists %I_governance_audit on public.%I',t,t);
    execute format('create trigger %I_governance_audit after insert or update or delete on public.%I for each row execute function private.audit_data_governance_change()',t,t);
  end loop;
end $$;

create or replace function public.fasu_data_governance_overview(p_operation_space_id uuid)
returns jsonb language plpgsql stable security invoker set search_path=public,private as $$
declare r jsonb;
begin
  if not private.can_manage_operation_space(p_operation_space_id) then raise exception 'Operation-space management access required'; end if;
  select jsonb_build_object(
    'operation_space_id',p_operation_space_id,
    'participants',(select count(*) from public.competition_participants where operation_space_id=p_operation_space_id),
    'unclaimed_athletes',(select count(*) from public.athlete_account_rights where operation_space_id=p_operation_space_id and account_status='unclaimed'),
    'provenance_records',(select count(*) from public.data_provenance_records where operation_space_id=p_operation_space_id),
    'official_records',(select count(*) from public.data_provenance_records where operation_space_id=p_operation_space_id and verification_status='official'),
    'pending_corrections',(select count(*) from public.data_correction_requests where operation_space_id=p_operation_space_id and status in ('submitted','under_review')),
    'export_jobs',(select count(*) from public.data_export_jobs where operation_space_id=p_operation_space_id),
    'last_verified_at',(select max(verified_at) from public.data_provenance_records where operation_space_id=p_operation_space_id),
    'active_policy',(select to_jsonb(p) from public.competition_data_policies p where p.operation_space_id=p_operation_space_id and p.status='active' limit 1)
  ) into r;
  return r;
end; $$;

create or replace function public.request_competition_data_export(p_operation_space_id uuid,p_format text,p_include_private boolean default false)
returns public.data_export_jobs language plpgsql security invoker set search_path=public,private as $$
declare j public.data_export_jobs;
begin
  if not private.can_manage_operation_space(p_operation_space_id) then raise exception 'Operation-space management access required'; end if;
  if lower(p_format) not in ('csv','json') then raise exception 'Export format must be CSV or JSON'; end if;
  insert into public.data_export_jobs(operation_space_id,format,include_private_data,requested_by)
  values(p_operation_space_id,lower(p_format),coalesce(p_include_private,false),auth.uid()) returning * into j;
  return j;
end; $$;

alter table public.data_rights_owners enable row level security;
alter table public.competition_data_policies enable row level security;
alter table public.data_provenance_records enable row level security;
alter table public.athlete_account_rights enable row level security;
alter table public.data_correction_requests enable row level security;
alter table public.data_export_jobs enable row level security;
alter table public.data_governance_audit_log enable row level security;

create policy data_rights_owners_manager_read on public.data_rights_owners for select to authenticated using (private.current_user_is_admin() or exists(select 1 from public.competition_data_policies p where p.rights_owner_id=data_rights_owners.id and private.can_manage_operation_space(p.operation_space_id)));
create policy data_rights_owners_admin_write on public.data_rights_owners for all to authenticated using (private.current_user_is_admin()) with check (private.current_user_is_admin());

create policy competition_data_policies_manage on public.competition_data_policies for all to authenticated using (private.can_manage_operation_space(operation_space_id)) with check (private.can_manage_operation_space(operation_space_id));
create policy data_provenance_manage on public.data_provenance_records for all to authenticated using (private.can_manage_operation_space(operation_space_id)) with check (private.can_manage_operation_space(operation_space_id));
create policy athlete_rights_manager_read on public.athlete_account_rights for select to authenticated using (private.can_manage_operation_space(operation_space_id) or claimed_by_user_id=(select auth.uid()));
create policy athlete_rights_manager_write on public.athlete_account_rights for all to authenticated using (private.can_manage_operation_space(operation_space_id)) with check (private.can_manage_operation_space(operation_space_id));
create policy athlete_rights_self_update on public.athlete_account_rights for update to authenticated using (claimed_by_user_id=(select auth.uid())) with check (claimed_by_user_id=(select auth.uid()));
create policy correction_manager_read on public.data_correction_requests for select to authenticated using (private.can_manage_operation_space(operation_space_id) or requested_by=(select auth.uid()));
create policy correction_submit on public.data_correction_requests for insert to authenticated with check (requested_by=(select auth.uid()));
create policy correction_manager_update on public.data_correction_requests for update to authenticated using (private.can_manage_operation_space(operation_space_id)) with check (private.can_manage_operation_space(operation_space_id));
create policy export_jobs_manager on public.data_export_jobs for all to authenticated using (private.can_manage_operation_space(operation_space_id)) with check (private.can_manage_operation_space(operation_space_id));
create policy governance_audit_manager_read on public.data_governance_audit_log for select to authenticated using (operation_space_id is not null and private.can_manage_operation_space(operation_space_id));

revoke update,delete on public.data_governance_audit_log from anon,authenticated;
grant select on public.data_rights_owners,public.competition_data_policies,public.data_provenance_records,public.athlete_account_rights,public.data_correction_requests,public.data_export_jobs,public.data_governance_audit_log to authenticated;
grant insert,update,delete on public.competition_data_policies,public.data_provenance_records,public.athlete_account_rights,public.data_correction_requests,public.data_export_jobs to authenticated;
grant usage,select on sequence public.data_governance_audit_log_id_seq to authenticated;
grant execute on function public.fasu_data_governance_overview(uuid) to authenticated;
grant execute on function public.request_competition_data_export(uuid,text,boolean) to authenticated;

comment on table public.data_provenance_records is 'Record-level source ownership and permitted-use controls shared by all SKOR competition partners.';
comment on table public.athlete_account_rights is 'Separates federation-created competition records from independently claimed SKOR user accounts and consent.';
comment on table public.data_governance_audit_log is 'Append-only operator audit trail. Normal authenticated clients cannot update or delete rows.';
