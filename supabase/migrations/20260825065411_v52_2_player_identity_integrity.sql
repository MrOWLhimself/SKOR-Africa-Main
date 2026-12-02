-- SKOR Integrity and Consolidation V52.2
-- Canonical player identity without unsafe name-only merges.

alter table public.tournament_players
  add column if not exists identity_status text not null default 'unresolved',
  add column if not exists identity_confidence numeric,
  add column if not exists identity_resolution_method text,
  add column if not exists identity_resolved_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.tournament_players'::regclass
      and conname = 'tournament_players_identity_status_check'
  ) then
    alter table public.tournament_players
      add constraint tournament_players_identity_status_check
      check (identity_status in ('unresolved','provisional','linked','verified','review_required')) not valid;
  end if;
end $$;

create index if not exists idx_tournament_players_identity_status
  on public.tournament_players(identity_status,tournament_id);

create table if not exists public.player_identity_migration_runs (
  id uuid primary key default gen_random_uuid(),
  tournament_id text,
  requested_batch_size integer not null,
  processed_count integer not null default 0,
  linked_count integer not null default 0,
  provisional_count integer not null default 0,
  review_required_count integer not null default 0,
  status text not null default 'running' check(status in ('running','completed','failed','rolled_back')),
  created_by uuid,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  rolled_back_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.player_identity_migration_runs enable row level security;
drop policy if exists player_identity_migration_runs_admin_read on public.player_identity_migration_runs;
create policy player_identity_migration_runs_admin_read
  on public.player_identity_migration_runs for select to authenticated
  using ((select private.current_user_is_admin()));

create table if not exists public.player_identity_audit_log (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.player_identity_migration_runs(id) on delete set null,
  tournament_player_id text references public.tournament_players(id) on delete set null,
  old_profile_id text,
  new_profile_id text,
  old_person_id uuid references public.sport_people(id) on delete set null,
  new_person_id uuid references public.sport_people(id) on delete set null,
  action text not null check (action in ('linked','provisional_created','review_queued','merged','unlinked','verified')),
  method text not null,
  confidence numeric,
  evidence jsonb not null default '{}'::jsonb,
  performed_by uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_player_identity_audit_player
  on public.player_identity_audit_log(tournament_player_id,created_at desc);
create index if not exists idx_player_identity_audit_person
  on public.player_identity_audit_log(new_person_id,created_at desc);
create index if not exists idx_player_identity_audit_run
  on public.player_identity_audit_log(run_id,created_at);

alter table public.player_identity_audit_log enable row level security;

drop policy if exists player_identity_audit_admin_read on public.player_identity_audit_log;
create policy player_identity_audit_admin_read
  on public.player_identity_audit_log
  for select to authenticated
  using (
    (select private.current_user_is_admin())
    or exists (
      select 1
      from public.tournament_players tp
      where tp.id = tournament_player_id
        and private.can_manage_tournament(tp.tournament_id)
    )
  );

create or replace function private.identity_normalize_name(value text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select nullif(regexp_replace(lower(trim(coalesce(value,''))),'[^a-z0-9]+','','g'),'')
$$;

create or replace function private.identity_normalize_email(value text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case
    when position('@' in lower(trim(coalesce(value,'')))) > 1
      then lower(trim(value))
    else null
  end
$$;

create or replace function private.identity_normalize_phone(value text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case
    when length(regexp_replace(coalesce(value,''),'[^0-9]','','g')) >= 10
      then regexp_replace(coalesce(value,''),'[^0-9]','','g')
    else null
  end
$$;

create or replace function private.player_profile_slug(value text, suffix text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select trim(both '-' from regexp_replace(lower(trim(coalesce(value,'player'))),'[^a-z0-9]+','-','g'))
    || '-' || lower(substr(replace(coalesce(suffix,''),'-',''),1,6))
$$;

create or replace function private.resolve_tournament_player_identity(
  p_tournament_player_id text,
  p_create_profile boolean default true,
  p_performed_by uuid default null,
  p_run_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public,private,pg_catalog
as $$
declare
  tp public.tournament_players%rowtype;
  existing_profile public.player_profiles%rowtype;
  matched_person_id uuid;
  matched_profile_id text;
  new_person_id uuid;
  new_profile_id text;
  normalized_name text;
  normalized_email text;
  normalized_phone text;
  contact_candidate_count integer := 0;
  name_candidate_count integer := 0;
  method text;
  confidence numeric;
  final_status text;
begin
  select * into tp
  from public.tournament_players
  where id = p_tournament_player_id
  for update;

  if not found then raise exception 'Tournament player not found'; end if;

  if tp.sport_person_id is not null then
    update public.tournament_players
      set identity_status = case when profile_id is null then 'linked' else 'verified' end,
          identity_confidence = coalesce(identity_confidence,1),
          identity_resolution_method = coalesce(identity_resolution_method,'existing_person_link'),
          identity_resolved_at = coalesce(identity_resolved_at,now())
    where id = tp.id;
    return jsonb_build_object('success',true,'status','already_linked','person_id',tp.sport_person_id,'profile_id',tp.profile_id);
  end if;

  normalized_name := private.identity_normalize_name(tp.display_name);
  normalized_email := private.identity_normalize_email(tp.player_email);
  normalized_phone := private.identity_normalize_phone(tp.player_phone);

  if nullif(tp.profile_id,'') is not null then
    select * into existing_profile from public.player_profiles where id = tp.profile_id;
    if existing_profile.id is not null and existing_profile.sport_person_id is not null then
      matched_person_id := existing_profile.sport_person_id;
      matched_profile_id := existing_profile.id;
      method := 'existing_profile_link';
      confidence := 1;
    end if;
  end if;

  if matched_person_id is null and normalized_name is not null
     and (normalized_email is not null or normalized_phone is not null) then
    select count(distinct sp.id), min(sp.id), min(pp.id)
      into contact_candidate_count, matched_person_id, matched_profile_id
    from public.sport_people sp
    left join public.player_profiles pp on pp.sport_person_id = sp.id
    where private.identity_normalize_name(sp.full_name) = normalized_name
      and (
        (normalized_email is not null and sp.email_normalized = normalized_email)
        or (normalized_phone is not null and private.identity_normalize_phone(sp.phone_normalized) = normalized_phone)
      )
      and sp.status <> 'merged';

    if contact_candidate_count = 1 then
      method := 'unique_name_contact_match';
      confidence := .95;
    else
      matched_person_id := null;
      matched_profile_id := null;
    end if;
  end if;

  if matched_person_id is null then
    insert into public.sport_people(
      full_name,nationality,photo_url,email_normalized,phone_normalized,status
    ) values (
      tp.display_name,tp.nationality,tp.photo_url,normalized_email,normalized_phone,'provisional'
    ) returning id into new_person_id;

    matched_person_id := new_person_id;
    method := 'new_provisional_identity';
    confidence := .50;
  end if;

  if matched_profile_id is null and p_create_profile then
    insert into public.player_profiles(
      full_name,primary_position,nationality,photo_url,current_team,
      sport_person_id,public_slug,is_public,verification_status,profile_completeness
    )
    select
      tp.display_name,tp.position,tp.nationality,tp.photo_url,t.name,
      matched_person_id,private.player_profile_slug(tp.display_name,matched_person_id::text),
      true,'unverified',10
    from public.tournament_players current_tp
    left join public.teams t on t.id = current_tp.team_id
    where current_tp.id = tp.id
    returning id into new_profile_id;
    matched_profile_id := new_profile_id;
  end if;

  if matched_profile_id is null then
    select id into matched_profile_id
    from public.player_profiles
    where sport_person_id = matched_person_id
    order by created_at nulls last,id
    limit 1;
  end if;

  select count(*) into name_candidate_count
  from public.player_profiles pp
  where pp.id is distinct from matched_profile_id
    and private.identity_normalize_name(pp.full_name) = normalized_name;

  final_status := case
    when method = 'new_provisional_identity' and name_candidate_count > 0 then 'review_required'
    when method = 'new_provisional_identity' then 'provisional'
    else 'linked'
  end;

  update public.tournament_players
    set sport_person_id = matched_person_id,
        profile_id = coalesce(matched_profile_id,profile_id),
        identity_status = final_status,
        identity_confidence = confidence,
        identity_resolution_method = method,
        identity_resolved_at = now()
  where id = tp.id;

  insert into public.sport_identity_links(
    entity_type,person_id,source_table,source_id,confidence,link_status,metadata
  ) values (
    'person',matched_person_id,'tournament_players',tp.id,confidence,
    case when final_status = 'review_required' then 'provisional' else final_status end,
    jsonb_build_object('method',method,'profile_id',matched_profile_id,'tournament_id',tp.tournament_id)
  )
  on conflict(source_table,source_id) do update
    set person_id = excluded.person_id,
        confidence = excluded.confidence,
        link_status = excluded.link_status,
        metadata = excluded.metadata;

  insert into public.player_identity_audit_log(
    run_id,tournament_player_id,old_profile_id,new_profile_id,old_person_id,new_person_id,
    action,method,confidence,evidence,performed_by
  ) values (
    p_run_id,tp.id,tp.profile_id,matched_profile_id,tp.sport_person_id,matched_person_id,
    case when method = 'new_provisional_identity' then 'provisional_created' else 'linked' end,
    method,confidence,
    jsonb_build_object('name_present',normalized_name is not null,'email_present',normalized_email is not null,'phone_present',normalized_phone is not null),
    p_performed_by
  );

  if final_status = 'review_required' then
    insert into public.sport_identity_review_queue(
      source_table,source_id,display_name,tournament_id,candidate_profile_id,candidate_person_id,
      reason,confidence,metadata
    )
    select
      'tournament_players',tp.id,tp.display_name,tp.tournament_id,pp.id,pp.sport_person_id,
      'possible_duplicate_name_review',.35,
      jsonb_build_object('created_person_id',matched_person_id,'team_id',tp.team_id,'policy','No name-only merge')
    from public.player_profiles pp
    where pp.id is distinct from matched_profile_id
      and private.identity_normalize_name(pp.full_name) = normalized_name
    on conflict do nothing;

    insert into public.player_identity_audit_log(
      run_id,tournament_player_id,new_profile_id,new_person_id,action,method,confidence,evidence,performed_by
    ) values (
      p_run_id,tp.id,matched_profile_id,matched_person_id,'review_queued','possible_duplicate_name',.35,
      jsonb_build_object('candidate_count',name_candidate_count),p_performed_by
    );
  end if;

  return jsonb_build_object(
    'success',true,'status',final_status,'method',method,'confidence',confidence,
    'person_id',matched_person_id,'profile_id',matched_profile_id,'review_candidates',name_candidate_count
  );
end $$;

create or replace function public.preview_player_identity_migration(p_tournament_id text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public,private,pg_catalog
as $$
begin
  if p_tournament_id is null then
    if not (select private.current_user_is_admin()) then raise exception 'Platform admin access required'; end if;
  elsif not ((select private.current_user_is_admin()) or private.can_manage_tournament(p_tournament_id)) then
    raise exception 'Tournament management access required';
  end if;

  return (
    select jsonb_build_object(
      'total',count(*),
      'already_linked',count(*) filter (where sport_person_id is not null),
      'unresolved',count(*) filter (where sport_person_id is null),
      'unresolved_with_profile',count(*) filter (where sport_person_id is null and profile_id is not null),
      'unresolved_with_email',count(*) filter (where sport_person_id is null and private.identity_normalize_email(player_email) is not null),
      'unresolved_with_phone',count(*) filter (where sport_person_id is null and private.identity_normalize_phone(player_phone) is not null),
      'unresolved_without_contact',count(*) filter (where sport_person_id is null and private.identity_normalize_email(player_email) is null and private.identity_normalize_phone(player_phone) is null)
    )
    from public.tournament_players
    where p_tournament_id is null or tournament_id = p_tournament_id
  );
end $$;

create or replace function public.run_player_identity_migration(
  p_tournament_id text default null,
  p_batch_size integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path = public,private,pg_catalog
as $$
declare
  row record;
  result jsonb;
  processed integer := 0;
  provisional integer := 0;
  linked integer := 0;
  review_required integer := 0;
  run_id uuid;
begin
  if p_tournament_id is null then
    if not (select private.current_user_is_admin()) then raise exception 'Platform admin access required'; end if;
  elsif not ((select private.current_user_is_admin()) or private.can_manage_tournament(p_tournament_id)) then
    raise exception 'Tournament management access required';
  end if;

  insert into public.player_identity_migration_runs(tournament_id,requested_batch_size,created_by)
  values(p_tournament_id,greatest(1,least(coalesce(p_batch_size,100),500)),auth.uid())
  returning id into run_id;

  for row in
    select id
    from public.tournament_players
    where sport_person_id is null
      and (p_tournament_id is null or tournament_id = p_tournament_id)
    order by created_at nulls last,id
    limit greatest(1,least(coalesce(p_batch_size,100),500))
    for update skip locked
  loop
    result := private.resolve_tournament_player_identity(row.id,true,auth.uid(),run_id);
    processed := processed + 1;
    if result->>'status' = 'provisional' then provisional := provisional + 1; end if;
    if result->>'status' = 'linked' then linked := linked + 1; end if;
    if result->>'status' = 'review_required' then review_required := review_required + 1; end if;
  end loop;

  update public.player_identity_migration_runs
  set processed_count=processed,linked_count=linked,provisional_count=provisional,
      review_required_count=review_required,status='completed',completed_at=now()
  where id=run_id;

  return jsonb_build_object(
    'success',true,'run_id',run_id,'processed',processed,'linked',linked,
    'provisional',provisional,'review_required',review_required,
    'remaining',(select count(*) from public.tournament_players where sport_person_id is null and (p_tournament_id is null or tournament_id = p_tournament_id))
  );
end $$;

create or replace function public.rollback_player_identity_migration(p_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public,private,pg_catalog
as $$
declare
  item record;
  restored integer := 0;
begin
  if not (select private.current_user_is_admin()) then raise exception 'Platform admin access required'; end if;
  if not exists(select 1 from public.player_identity_migration_runs where id=p_run_id and status='completed') then
    raise exception 'Completed migration run not found';
  end if;

  for item in
    select distinct on (a.tournament_player_id)
      a.tournament_player_id,a.old_profile_id,a.old_person_id,a.new_profile_id,a.new_person_id,a.method
    from public.player_identity_audit_log a
    where a.run_id=p_run_id and a.action in ('provisional_created','linked')
    order by a.tournament_player_id,a.created_at
  loop
    update public.tournament_players
    set profile_id=item.old_profile_id,sport_person_id=item.old_person_id,
        identity_status=case when item.old_person_id is null then 'unresolved' else 'linked' end,
        identity_confidence=null,identity_resolution_method='rolled_back',identity_resolved_at=now()
    where id=item.tournament_player_id and sport_person_id=item.new_person_id;

    delete from public.sport_identity_links
    where source_table='tournament_players' and source_id=item.tournament_player_id and person_id=item.new_person_id;

    if item.method='new_provisional_identity' then
      update public.player_profiles
      set is_public=false,verification_status='unverified',updated_at=now()
      where id=item.new_profile_id
        and not exists(select 1 from public.tournament_players tp where tp.profile_id=item.new_profile_id);
      update public.sport_people
      set status='rollback_orphan',updated_at=now()
      where id=item.new_person_id
        and not exists(select 1 from public.tournament_players tp where tp.sport_person_id=item.new_person_id);
    end if;
    restored:=restored+1;
  end loop;

  update public.player_identity_migration_runs
  set status='rolled_back',rolled_back_at=now(),metadata=metadata||jsonb_build_object('restored',restored)
  where id=p_run_id;
  return jsonb_build_object('success',true,'run_id',p_run_id,'restored',restored);
end $$;

update public.tournament_players
set identity_status = case
      when sport_person_id is not null and profile_id is not null then 'verified'
      when sport_person_id is not null then 'linked'
      else identity_status
    end,
    identity_confidence = case when sport_person_id is not null then coalesce(identity_confidence,1) else identity_confidence end,
    identity_resolution_method = case when sport_person_id is not null then coalesce(identity_resolution_method,'pre_v52_link') else identity_resolution_method end,
    identity_resolved_at = case when sport_person_id is not null then coalesce(identity_resolved_at,now()) else identity_resolved_at end;

alter table public.tournament_players validate constraint tournament_players_identity_status_check;

revoke all on public.player_identity_audit_log from anon;
revoke insert,update,delete on public.player_identity_audit_log from authenticated;
revoke all on function private.identity_normalize_name(text) from public,anon,authenticated;
revoke all on function private.identity_normalize_email(text) from public,anon,authenticated;
revoke all on function private.identity_normalize_phone(text) from public,anon,authenticated;
revoke all on function private.player_profile_slug(text,text) from public,anon,authenticated;
revoke all on function private.resolve_tournament_player_identity(text,boolean,uuid,uuid) from public,anon,authenticated;
revoke all on function public.preview_player_identity_migration(text) from public,anon;
revoke all on function public.run_player_identity_migration(text,integer) from public,anon;
revoke all on function public.rollback_player_identity_migration(uuid) from public,anon;
grant execute on function public.preview_player_identity_migration(text) to authenticated;
grant execute on function public.run_player_identity_migration(text,integer) to authenticated;
grant execute on function public.rollback_player_identity_migration(uuid) to authenticated;

comment on function public.run_player_identity_migration(text,integer) is
  'Creates permanent provisional identities in bounded batches. Never merges by name alone.';

