-- SKOR Africa v71.22.0
-- FASU Phase 3: live operations integration, RLS, explicit Data API grants,
-- soft archive, workflow RPCs, automatic audit logging and Cairo 2026 seed shell.
-- REVIEW IN STAGING BEFORE APPLYING TO PRODUCTION.

create schema if not exists private;

-- Authenticated operators need schema USAGE to resolve explicitly granted private helper functions used by RLS.
grant usage on schema private to authenticated;
revoke usage on schema private from anon;

-- Preserve historical identities. FASU operational people/institutions are archived, not hard deleted.
alter table public.fasu_delegations add column if not exists is_active boolean not null default true;
alter table public.fasu_delegations add column if not exists archived_at timestamptz;
alter table public.fasu_institutions add column if not exists is_active boolean not null default true;
alter table public.fasu_institutions add column if not exists archived_at timestamptz;
alter table public.fasu_athletes add column if not exists is_active boolean not null default true;
alter table public.fasu_athletes add column if not exists archived_at timestamptz;

-- Phase 3 operator authorization helpers. app_metadata is server-controlled and may be used
-- for platform-level bootstrap authorization; per-edition access is stored in fasu_operator_roles.
create or replace function private.fasu_is_platform_admin()
returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce((auth.jwt()->'app_metadata'->>'role') in ('super_admin','admin','platform_admin'), false);
$$;

create or replace function private.fasu_has_edition_role(p_edition_id uuid, p_roles text[] default null, p_sport_id uuid default null)
returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    private.fasu_is_platform_admin()
    or exists (
      select 1
      from public.fasu_operator_roles r
      where r.edition_id = p_edition_id
        and r.user_id = auth.uid()
        and r.active = true
        and (p_roles is null or r.role_key = any(p_roles))
        and (p_sport_id is null or r.sport_id is null or r.sport_id = p_sport_id)
    );
$$;

revoke all on function private.fasu_is_platform_admin() from public;
revoke all on function private.fasu_has_edition_role(uuid,text[],uuid) from public;
grant execute on function private.fasu_is_platform_admin() to authenticated;
grant execute on function private.fasu_has_edition_role(uuid,text[],uuid) to authenticated;

-- Explicit grants are required for reliable Data API exposure under Supabase's 2026 defaults.
grant select on public.fasu_games_editions to anon, authenticated;
grant select on public.fasu_sports to anon, authenticated;
grant select on public.fasu_schedule_items to anon, authenticated;
grant select on public.fasu_results to anon, authenticated;
grant select on public.fasu_medals to anon, authenticated;
grant select on public.fasu_medal_table to anon, authenticated;
grant select on public.fasu_institutions to anon, authenticated;

grant select, insert, update on public.fasu_delegations to authenticated;
grant select, insert, update on public.fasu_institutions to authenticated;
grant select, insert, update on public.fasu_athletes to authenticated;
grant select, insert, update on public.fasu_sports to authenticated;
grant select, insert, update on public.fasu_venues to authenticated;
grant select, insert, update on public.fasu_events to authenticated;
grant select, insert, update on public.fasu_event_entries to authenticated;
grant select, insert, update on public.fasu_schedule_items to authenticated;
grant select, insert, update on public.fasu_results to authenticated;
grant select, insert, update, delete on public.fasu_medals to authenticated;
grant select, insert, update on public.fasu_import_batches to authenticated;
grant select, insert, update on public.fasu_operator_roles to authenticated;
grant select on public.fasu_audit_log to authenticated;

-- Public identity policies. Only verified active institutions can appear publicly.
drop policy if exists fasu_public_institutions on public.fasu_institutions;
create policy fasu_public_institutions on public.fasu_institutions
for select to anon, authenticated
using (verification_status='verified' and is_active=true);

-- Operator role table: users can see their own active edition assignments. Platform admins manage roles.
drop policy if exists fasu_roles_self_select on public.fasu_operator_roles;
create policy fasu_roles_self_select on public.fasu_operator_roles
for select to authenticated
using (user_id=(select auth.uid()) or private.fasu_is_platform_admin());

drop policy if exists fasu_roles_admin_insert on public.fasu_operator_roles;
create policy fasu_roles_admin_insert on public.fasu_operator_roles
for insert to authenticated
with check (private.fasu_is_platform_admin());

drop policy if exists fasu_roles_admin_update on public.fasu_operator_roles;
create policy fasu_roles_admin_update on public.fasu_operator_roles
for update to authenticated
using (private.fasu_is_platform_admin())
with check (private.fasu_is_platform_admin());

-- Edition management. Public policy from Phase 2 remains restricted to published editions.
drop policy if exists fasu_operator_editions_select on public.fasu_games_editions;
create policy fasu_operator_editions_select on public.fasu_games_editions
for select to authenticated
using (public_status='published' or private.fasu_has_edition_role(id));

drop policy if exists fasu_operator_editions_update on public.fasu_games_editions;
create policy fasu_operator_editions_update on public.fasu_games_editions
for update to authenticated
using (private.fasu_has_edition_role(id,array['fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(id,array['fasu_super_admin','games_admin','skor_technical_admin']));

-- Common edition-scoped operator policies.
do $$
declare t text;
begin
  foreach t in array array[
    'fasu_delegations','fasu_institutions','fasu_athletes','fasu_sports','fasu_venues',
    'fasu_events','fasu_event_entries','fasu_schedule_items','fasu_results','fasu_medals','fasu_import_batches','fasu_audit_log'
  ] loop
    execute format('drop policy if exists %I on public.%I', 'fasu_operator_'||t||'_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.fasu_has_edition_role(edition_id))',
      'fasu_operator_'||t||'_select', t
    );
  end loop;
end $$;

-- Writes by operational domain.
drop policy if exists fasu_operator_delegations_insert on public.fasu_delegations;
create policy fasu_operator_delegations_insert on public.fasu_delegations for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']));
drop policy if exists fasu_operator_delegations_update on public.fasu_delegations;
create policy fasu_operator_delegations_update on public.fasu_delegations for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_institutions_insert on public.fasu_institutions;
create policy fasu_operator_fasu_institutions_insert on public.fasu_institutions for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_institutions_update on public.fasu_institutions;
create policy fasu_operator_fasu_institutions_update on public.fasu_institutions for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_athletes_insert on public.fasu_athletes;
create policy fasu_operator_fasu_athletes_insert on public.fasu_athletes for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_athletes_update on public.fasu_athletes;
create policy fasu_operator_fasu_athletes_update on public.fasu_athletes for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_sports_insert on public.fasu_sports;
create policy fasu_operator_fasu_sports_insert on public.fasu_sports for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_sports_update on public.fasu_sports;
create policy fasu_operator_fasu_sports_update on public.fasu_sports for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_venues_insert on public.fasu_venues;
create policy fasu_operator_fasu_venues_insert on public.fasu_venues for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_venues_update on public.fasu_venues;
create policy fasu_operator_fasu_venues_update on public.fasu_venues for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_events_insert on public.fasu_events;
create policy fasu_operator_fasu_events_insert on public.fasu_events for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_events_update on public.fasu_events;
create policy fasu_operator_fasu_events_update on public.fasu_events for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_event_entries_insert on public.fasu_event_entries;
create policy fasu_operator_fasu_event_entries_insert on public.fasu_event_entries for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_event_entries_update on public.fasu_event_entries;
create policy fasu_operator_fasu_event_entries_update on public.fasu_event_entries for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_schedule_items_insert on public.fasu_schedule_items;
create policy fasu_operator_fasu_schedule_items_insert on public.fasu_schedule_items for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_schedule_items_update on public.fasu_schedule_items;
create policy fasu_operator_fasu_schedule_items_update on public.fasu_schedule_items for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_results_insert on public.fasu_results;
create policy fasu_operator_fasu_results_insert on public.fasu_results for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_results_update on public.fasu_results;
create policy fasu_operator_fasu_results_update on public.fasu_results for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_medals_insert on public.fasu_medals;
create policy fasu_operator_fasu_medals_insert on public.fasu_medals for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_medals_update on public.fasu_medals;
create policy fasu_operator_fasu_medals_update on public.fasu_medals for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']));

drop policy if exists fasu_operator_fasu_import_batches_insert on public.fasu_import_batches;
create policy fasu_operator_fasu_import_batches_insert on public.fasu_import_batches for insert to authenticated
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']));
drop policy if exists fasu_operator_fasu_import_batches_update on public.fasu_import_batches;
create policy fasu_operator_fasu_import_batches_update on public.fasu_import_batches for update to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']))
with check (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']));

drop policy if exists fasu_operator_medals_delete on public.fasu_medals;
create policy fasu_operator_medals_delete on public.fasu_medals for delete to authenticated
using (private.fasu_has_edition_role(edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']));


-- Result state machine. This RPC uses invoker permissions and therefore remains subject to RLS.
create or replace function public.fasu_transition_result(p_result_id uuid, p_next_status text, p_reason text default null)
returns public.fasu_results
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  r public.fasu_results;
  allowed boolean := false;
begin
  select * into r from public.fasu_results where id=p_result_id for update;
  if r.id is null then raise exception 'Result not found'; end if;
  if not private.fasu_has_edition_role(r.edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']) then
    raise exception 'Not authorized for this FASU Games edition';
  end if;

  allowed := case r.verification_status
    when 'draft' then p_next_status in ('submitted','withdrawn')
    when 'submitted' then p_next_status in ('draft','verified','disputed','withdrawn')
    when 'verified' then p_next_status in ('submitted','official','disputed')
    when 'official' then p_next_status in ('disputed')
    when 'disputed' then p_next_status in ('submitted','verified','withdrawn')
    else false end;
  if not allowed then raise exception 'Invalid result transition: % -> %',r.verification_status,p_next_status; end if;

  -- Publishing requires a higher-trust Games/Sport admin role.
  if p_next_status='official' and not private.fasu_has_edition_role(r.edition_id,array['fasu_super_admin','games_admin','sport_admin','skor_technical_admin']) then
    raise exception 'Official publication requires Games or Sport Administrator authorization';
  end if;

  update public.fasu_results set
    verification_status=p_next_status,
    submitted_by=case when p_next_status='submitted' then auth.uid() else submitted_by end,
    submitted_at=case when p_next_status='submitted' then now() else submitted_at end,
    verified_by=case when p_next_status='verified' then auth.uid() else verified_by end,
    verified_at=case when p_next_status='verified' then now() else verified_at end,
    official_at=case when p_next_status='official' then now() when p_next_status<>'official' and verification_status='official' then null else official_at end,
    correction_reason=coalesce(p_reason,correction_reason),
    updated_at=now()
  where id=p_result_id
  returning * into r;
  return r;
end;
$$;
revoke all on function public.fasu_transition_result(uuid,text,text) from public;
grant execute on function public.fasu_transition_result(uuid,text,text) to authenticated;

-- Replace medals for one result in one transaction. The result must be verified or official.
create or replace function public.fasu_replace_result_medals(p_result_id uuid, p_medals jsonb)
returns setof public.fasu_medals
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  r public.fasu_results;
  item jsonb;
begin
  select * into r from public.fasu_results where id=p_result_id for update;
  if r.id is null then raise exception 'Result not found'; end if;
  if r.verification_status not in ('verified','official') then raise exception 'Medals require a verified or official result'; end if;
  if not private.fasu_has_edition_role(r.edition_id,array['fasu_super_admin','games_admin','sport_admin','result_operator','skor_technical_admin']) then
    raise exception 'Not authorized';
  end if;
  delete from public.fasu_medals where result_id=p_result_id;
  for item in select * from jsonb_array_elements(coalesce(p_medals,'[]'::jsonb)) loop
    insert into public.fasu_medals(edition_id,result_id,event_id,medal,athlete_id,institution_id,delegation_id)
    values(
      r.edition_id,p_result_id,r.event_id,item->>'medal',
      nullif(item->>'athlete_id','')::uuid,nullif(item->>'institution_id','')::uuid,nullif(item->>'delegation_id','')::uuid
    );
  end loop;
  return query select * from public.fasu_medals where result_id=p_result_id order by case medal when 'gold' then 1 when 'silver' then 2 else 3 end;
end;
$$;
revoke all on function public.fasu_replace_result_medals(uuid,jsonb) from public;
grant execute on function public.fasu_replace_result_medals(uuid,jsonb) to authenticated;

-- Automatic audit trigger in a private schema. It cannot be invoked as a public RPC.
create or replace function private.fasu_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  ed uuid;
  entity text;
begin
  ed := coalesce((case when tg_op='DELETE' then old.edition_id else new.edition_id end),null);
  entity := tg_table_name;
  insert into public.fasu_audit_log(edition_id,actor_id,action,entity_type,entity_id,before_data,after_data,reason)
  values(
    ed,auth.uid(),lower(tg_op),entity,
    coalesce((case when tg_op='DELETE' then old.id else new.id end)::text,null),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end,
    case when tg_op='UPDATE' and to_jsonb(new)->>'archived_at' is distinct from to_jsonb(old)->>'archived_at' then 'soft_archive_change' else null end
  );
  return case when tg_op='DELETE' then old else new end;
end;
$$;
revoke all on function private.fasu_audit_trigger() from public, anon, authenticated;

-- Attach audit triggers to mutable operational records.
do $$
declare t text;
begin
  foreach t in array array['fasu_delegations','fasu_institutions','fasu_athletes','fasu_sports','fasu_venues','fasu_events','fasu_event_entries','fasu_schedule_items','fasu_results','fasu_medals','fasu_import_batches','fasu_operator_roles'] loop
    execute format('drop trigger if exists %I on public.%I','trg_audit_'||t,t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.fasu_audit_trigger()','trg_audit_'||t,t);
  end loop;
end $$;

-- Cairo 2026 shell. No unverified dates, delegations, athletes, results or medals are inserted.
insert into public.fasu_games_editions(slug,name,year,host_city,host_country,status,public_status)
values('cairo-2026','FASU Games Cairo 2026',2026,'Cairo','Egypt','planning','draft')
on conflict(slug) do update set name=excluded.name,year=excluded.year,host_city=excluded.host_city,host_country=excluded.host_country,updated_at=now();

insert into public.fasu_sports(edition_id,sport_key,name,active,sort_order)
select e.id,v.sport_key,v.name,false,v.sort_order
from public.fasu_games_editions e
cross join (values
 ('athletics','Athletics',1),('badminton','Badminton',2),('basketball','Basketball',3),('chess','Chess',4),('football','Football',5),
 ('table-tennis','Table Tennis',6),('volleyball','Volleyball',7),('handball','Handball',8),('swimming','Swimming',9),('taekwondo','Taekwondo',10),('karate','Karate',11)
) as v(sport_key,name,sort_order)
where e.slug='cairo-2026'
on conflict(edition_id,sport_key) do nothing;

comment on table public.fasu_games_editions is 'FASU Games editions. Cairo 2026 remains draft until official handover data is approved.';
comment on table public.fasu_athletes is 'FASU athlete registry. Records are soft-archived; permanent deletion is intentionally disabled in the Phase 3 client.';
