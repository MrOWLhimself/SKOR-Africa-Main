-- SKOR Institution V1, Phase 1 foundation.
-- Additive only. Existing competition, team, athlete and sports-engine tables remain canonical.

create schema if not exists private;

create table public.institution_profiles (
  id uuid primary key default gen_random_uuid(),
  sport_organization_id uuid not null unique references public.sport_organizations(id) on delete restrict,
  institution_type text not null check (institution_type in ('university','polytechnic','college','school','other')),
  slug text not null unique,
  cover_media_asset_id text references public.media_assets(id) on delete set null,
  settings jsonb not null default '{}'::jsonb,
  configuration jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('draft','active','suspended','archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.academic_sessions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  session_code text not null,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'draft' check (status in ('draft','active','closed','archived')),
  is_current boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, session_code),
  check (ends_on >= starts_on)
);
create unique index academic_sessions_one_current_per_institution
  on public.academic_sessions(institution_id) where is_current;

create table public.institution_units (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  parent_unit_id uuid references public.institution_units(id) on delete restrict,
  sport_organization_id uuid not null unique references public.sport_organizations(id) on delete restrict,
  unit_type text not null check (unit_type in ('sug','faculty','department')),
  name text not null,
  short_name text,
  slug text not null,
  logo_media_asset_id text references public.media_assets(id) on delete set null,
  cover_media_asset_id text references public.media_assets(id) on delete set null,
  status text not null default 'active' check (status in ('draft','active','suspended','archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, slug),
  unique (institution_id, unit_type, name)
);

create table public.institution_offices (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  unit_id uuid references public.institution_units(id) on delete cascade,
  office_key text not null,
  title text not null,
  office_type text not null,
  scope_type text not null check (scope_type in ('institution','sug','faculty','department')),
  is_primary_director boolean not null default false,
  default_permissions text[] not null default '{}',
  status text not null default 'active' check (status in ('active','inactive','archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, unit_id, office_key),
  check ((scope_type = 'institution' and unit_id is null) or (scope_type <> 'institution' and unit_id is not null))
);

create table public.institution_office_appointments (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.institution_offices(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  sport_person_id uuid references public.sport_people(id) on delete set null,
  academic_session_id uuid references public.academic_sessions(id) on delete restrict,
  start_at timestamptz not null default now(),
  end_at timestamptz,
  status text not null default 'active' check (status in ('pending','active','ended','revoked','archived')),
  is_primary boolean not null default false,
  permissions text[] not null default '{}',
  appointed_by uuid references auth.users(id) on delete set null,
  ended_by uuid references auth.users(id) on delete set null,
  end_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at is null or end_at >= start_at)
);
create unique index institution_appointment_one_active_primary
  on public.institution_office_appointments(office_id)
  where status = 'active' and is_primary;

create table public.institution_athlete_registrations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete restrict,
  academic_session_id uuid not null references public.academic_sessions(id) on delete restrict,
  faculty_unit_id uuid not null references public.institution_units(id) on delete restrict,
  department_unit_id uuid not null references public.institution_units(id) on delete restrict,
  full_name text not null,
  email text not null,
  phone text not null,
  matric_number text not null,
  gender text,
  academic_level text not null,
  sports jsonb not null default '[]'::jsonb,
  position_or_event text,
  profile_media_asset_id text references public.media_assets(id) on delete set null,
  sport_person_id uuid references public.sport_people(id) on delete set null,
  identity_resolution_status text not null default 'pending' check (identity_resolution_status in ('pending','matched','created','review_required','rejected')),
  identity_confidence numeric(5,4),
  identity_resolution_method text,
  claim_status text not null default 'unclaimed' check (claim_status in ('unclaimed','pending_confirmation','claimed','suspended','archived')),
  status text not null default 'submitted' check (status in ('submitted','processing','accepted','rejected','archived')),
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, academic_session_id, matric_number)
);

create table public.institution_academic_memberships (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete restrict,
  academic_session_id uuid not null references public.academic_sessions(id) on delete restrict,
  sport_person_id uuid not null references public.sport_people(id) on delete restrict,
  faculty_unit_id uuid not null references public.institution_units(id) on delete restrict,
  department_unit_id uuid not null references public.institution_units(id) on delete restrict,
  matric_number text not null,
  academic_level text not null,
  is_primary boolean not null default true,
  status text not null default 'active' check (status in ('pending','active','transferred','graduated','withdrawn','archived')),
  joined_on date not null default current_date,
  transferred_on date,
  graduated_on date,
  source_registration_id uuid references public.institution_athlete_registrations(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, academic_session_id, matric_number)
);
create unique index institution_one_primary_membership_per_session
  on public.institution_academic_memberships(institution_id, academic_session_id, sport_person_id)
  where is_primary and status in ('pending','active');

create table public.institution_athlete_eligibility (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete restrict,
  academic_session_id uuid not null references public.academic_sessions(id) on delete restrict,
  sport_person_id uuid not null references public.sport_people(id) on delete restrict,
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','approved','rejected','ineligible','archived')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  reason text,
  evidence_reference jsonb,
  effective_from date,
  effective_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, academic_session_id, sport_person_id),
  check (effective_until is null or effective_from is null or effective_until >= effective_from)
);

create table public.institution_athlete_claims (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.institution_athlete_registrations(id) on delete cascade,
  sport_person_id uuid not null references public.sport_people(id) on delete restrict,
  intended_email_normalized text not null,
  token_hash text,
  expires_at timestamptz,
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_at timestamptz,
  status text not null default 'pending_confirmation' check (status in ('unclaimed','pending_confirmation','claimed','suspended','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_sport_organization_links (
  id uuid primary key default gen_random_uuid(),
  team_id text not null references public.teams(id) on delete cascade,
  sport_organization_id uuid not null references public.sport_organizations(id) on delete restrict,
  institution_id uuid references public.institution_profiles(id) on delete cascade,
  academic_session_id uuid references public.academic_sessions(id) on delete restrict,
  unit_id uuid references public.institution_units(id) on delete restrict,
  relationship_type text not null default 'represents' check (relationship_type in ('represents','affiliate','historical')),
  valid_from date,
  valid_until date,
  is_primary boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (team_id, sport_organization_id, academic_session_id)
);
create unique index team_one_primary_org_per_session
  on public.team_sport_organization_links(team_id, academic_session_id) where is_primary;

create table public.institution_competition_scopes (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  academic_session_id uuid not null references public.academic_sessions(id) on delete restrict,
  competition_id text not null references public.competitions(id) on delete cascade,
  tournament_id text references public.tournaments(id) on delete cascade,
  owner_unit_id uuid references public.institution_units(id) on delete restrict,
  owner_office_id uuid references public.institution_offices(id) on delete restrict,
  representation_type text not null check (representation_type in ('department','faculty','institution_team','open_team','individual')),
  oversight_context jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, academic_session_id, competition_id, tournament_id)
);

create table public.institution_audit_log (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institution_profiles(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_office_id uuid references public.institution_offices(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  previous_value jsonb,
  new_value jsonb,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index institution_units_parent_idx on public.institution_units(parent_unit_id);
create index institution_appointments_user_idx on public.institution_office_appointments(user_id, status);
create index institution_memberships_person_idx on public.institution_academic_memberships(sport_person_id, academic_session_id);
create index institution_eligibility_person_idx on public.institution_athlete_eligibility(sport_person_id, academic_session_id);
create index institution_registrations_resolution_idx on public.institution_athlete_registrations(identity_resolution_status, status);
create index institution_competition_scope_idx on public.institution_competition_scopes(competition_id, tournament_id);

create or replace function private.validate_institution_unit_parent()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
declare p public.institution_units;
begin
  if new.unit_type = 'sug' and new.parent_unit_id is not null then raise exception 'SUG units cannot have a parent'; end if;
  if new.unit_type = 'faculty' and new.parent_unit_id is not null then raise exception 'Faculty units cannot have a parent'; end if;
  if new.unit_type = 'department' then
    if new.parent_unit_id is null then raise exception 'Department must belong to a Faculty'; end if;
    select * into p from public.institution_units where id = new.parent_unit_id;
    if p.id is null or p.unit_type <> 'faculty' or p.institution_id <> new.institution_id then
      raise exception 'Department parent must be a Faculty in the same Institution';
    end if;
  end if;
  return new;
end $$;
create trigger institution_units_validate_parent before insert or update on public.institution_units
for each row execute function private.validate_institution_unit_parent();

create or replace function private.validate_institution_membership_units()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
declare f public.institution_units; d public.institution_units;
begin
  select * into f from public.institution_units where id=new.faculty_unit_id;
  select * into d from public.institution_units where id=new.department_unit_id;
  if f.unit_type <> 'faculty' or d.unit_type <> 'department' or d.parent_unit_id <> f.id
     or f.institution_id <> new.institution_id or d.institution_id <> new.institution_id then
    raise exception 'Faculty and Department hierarchy is invalid';
  end if;
  return new;
end $$;
create trigger institution_membership_validate_units before insert or update on public.institution_academic_memberships
for each row execute function private.validate_institution_membership_units();
create trigger institution_registration_validate_units before insert or update on public.institution_athlete_registrations
for each row execute function private.validate_institution_membership_units();

create or replace function public.has_institution_permission(p_institution_id uuid, p_permission text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.institution_office_appointments a
    join public.institution_offices o on o.id=a.office_id
    where a.user_id=(select auth.uid()) and a.status='active' and o.status='active'
      and o.institution_id=p_institution_id
      and (p_permission=any(a.permissions) or p_permission=any(o.default_permissions) or '*'=any(a.permissions))
      and (a.end_at is null or a.end_at > now())
  ) or exists (
    select 1 from public.app_users u where u.id=(select auth.uid())::text
      and lower(coalesce(u.role,'')) in ('admin','super_admin','master_admin','platform_admin')
  )
$$;

create or replace function public.has_unit_permission(p_unit_id uuid, p_permission text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.institution_office_appointments a
    join public.institution_offices o on o.id=a.office_id
    where a.user_id=(select auth.uid()) and a.status='active' and o.status='active'
      and o.unit_id=p_unit_id
      and (p_permission=any(a.permissions) or p_permission=any(o.default_permissions) or '*'=any(a.permissions))
      and (a.end_at is null or a.end_at > now())
  )
$$;

create or replace function public.can_view_institution_unit(p_unit_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.institution_units target
    join public.institution_offices o on o.institution_id=target.institution_id
    join public.institution_office_appointments a on a.office_id=o.id
    where target.id=p_unit_id and a.user_id=(select auth.uid()) and a.status='active'
      and (o.unit_id is null or o.unit_id=target.id or (o.scope_type='faculty' and target.parent_unit_id=o.unit_id))
  ) or public.has_unit_permission(p_unit_id,'unit.read')
$$;

create or replace function public.can_manage_institution_competition(p_competition_id text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.institution_competition_scopes s
    join public.institution_offices o on o.id=s.owner_office_id
    join public.institution_office_appointments a on a.office_id=o.id
    where s.competition_id=p_competition_id and a.user_id=(select auth.uid()) and a.status='active'
      and ('competition.manage'=any(a.permissions) or 'competition.manage'=any(o.default_permissions) or '*'=any(a.permissions))
  )
$$;

revoke all on function public.has_institution_permission(uuid,text) from public;
revoke all on function public.has_unit_permission(uuid,text) from public;
revoke all on function public.can_view_institution_unit(uuid) from public;
revoke all on function public.can_manage_institution_competition(text) from public;
grant execute on function public.has_institution_permission(uuid,text), public.has_unit_permission(uuid,text), public.can_view_institution_unit(uuid), public.can_manage_institution_competition(text) to authenticated;

create or replace function private.institution_audit_trigger()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare iid uuid; tid text; act text;
begin
  if tg_table_name='institution_profiles' then
    iid := coalesce((to_jsonb(new)->>'id')::uuid,(to_jsonb(old)->>'id')::uuid);
  else
    iid := coalesce((to_jsonb(new)->>'institution_id')::uuid,(to_jsonb(old)->>'institution_id')::uuid);
  end if;
  if iid is null and tg_table_name='institution_athlete_claims' then
    select r.institution_id into iid from public.institution_athlete_registrations r
      where r.id=coalesce((to_jsonb(new)->>'registration_id')::uuid,(to_jsonb(old)->>'registration_id')::uuid);
  end if;
  tid := coalesce((to_jsonb(new)->>'id'),(to_jsonb(old)->>'id'));
  act := lower(tg_op)||'_'||tg_table_name;
  insert into public.institution_audit_log(institution_id,actor_user_id,action,target_type,target_id,previous_value,new_value)
  values(iid,(select auth.uid()),act,tg_table_name,tid,case when tg_op='INSERT' then null else to_jsonb(old) end,case when tg_op='DELETE' then null else to_jsonb(new) end);
  return coalesce(new,old);
end $$;

do $$ declare t text; begin
  foreach t in array array['institution_profiles','academic_sessions','institution_units','institution_offices','institution_office_appointments','institution_athlete_registrations','institution_academic_memberships','institution_athlete_eligibility','institution_athlete_claims','team_sport_organization_links','institution_competition_scopes'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function private.institution_audit_trigger()',t,t);
  end loop;
end $$;

create or replace function public.institution_roster_eligibility_check(
  p_team_id text, p_sport_person_id uuid, p_academic_session_id uuid
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare l public.team_sport_organization_links; m public.institution_academic_memberships; e public.institution_athlete_eligibility; u public.institution_units;
begin
  select * into l from public.team_sport_organization_links where team_id=p_team_id and academic_session_id=p_academic_session_id and is_primary limit 1;
  if l.id is null then return jsonb_build_object('eligible',true,'reason','non_institution_team'); end if;
  select * into m from public.institution_academic_memberships where institution_id=l.institution_id and academic_session_id=p_academic_session_id and sport_person_id=p_sport_person_id and is_primary and status='active' limit 1;
  if m.id is null then return jsonb_build_object('eligible',false,'reason','no_active_academic_membership'); end if;
  select * into e from public.institution_athlete_eligibility where institution_id=l.institution_id and academic_session_id=p_academic_session_id and sport_person_id=p_sport_person_id limit 1;
  if e.verification_status not in ('verified','approved') then return jsonb_build_object('eligible',false,'reason','institution_eligibility_not_approved'); end if;
  if l.unit_id is not null then
    select * into u from public.institution_units where id=l.unit_id;
    if u.unit_type='department' and m.department_unit_id<>u.id then return jsonb_build_object('eligible',false,'reason','wrong_department'); end if;
    if u.unit_type='faculty' and m.faculty_unit_id<>u.id then return jsonb_build_object('eligible',false,'reason','wrong_faculty'); end if;
  end if;
  return jsonb_build_object('eligible',true,'reason','eligible');
end $$;
revoke all on function public.institution_roster_eligibility_check(text,uuid,uuid) from public;
grant execute on function public.institution_roster_eligibility_check(text,uuid,uuid) to authenticated;

create or replace function public.claim_my_institution_athlete_profile()
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare uid uuid := (select auth.uid()); mail text; c public.institution_athlete_claims; existing text;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  select lower(email) into mail from auth.users where id=uid;
  select * into c from public.institution_athlete_claims
   where intended_email_normalized=mail and status in ('unclaimed','pending_confirmation')
   order by created_at desc limit 1 for update;
  if c.id is null then return jsonb_build_object('success',false,'code','NO_PENDING_CLAIM'); end if;
  select user_id into existing from public.sport_people where id=c.sport_person_id for update;
  if existing is not null and existing<>uid::text then return jsonb_build_object('success',false,'code','IDENTITY_ALREADY_CLAIMED'); end if;
  update public.sport_people set user_id=uid::text,updated_at=now() where id=c.sport_person_id;
  update public.player_profiles set user_id=uid::text,updated_at=now() where sport_person_id=c.sport_person_id and (user_id is null or user_id=uid::text);
  update public.institution_athlete_claims set claimed_by=uid,claimed_at=now(),status='claimed',updated_at=now() where id=c.id;
  update public.institution_athlete_registrations set claim_status='claimed',updated_at=now() where id=c.registration_id;
  insert into public.institution_audit_log(institution_id,actor_user_id,action,target_type,target_id,new_value)
    select r.institution_id,uid,'claim_athlete_profile','sport_people',c.sport_person_id::text,jsonb_build_object('claim_id',c.id)
    from public.institution_athlete_registrations r where r.id=c.registration_id;
  return jsonb_build_object('success',true,'sport_person_id',c.sport_person_id);
end $$;
revoke all on function public.claim_my_institution_athlete_profile() from public;
grant execute on function public.claim_my_institution_athlete_profile() to authenticated;

alter table public.institution_profiles enable row level security;
alter table public.academic_sessions enable row level security;
alter table public.institution_units enable row level security;
alter table public.institution_offices enable row level security;
alter table public.institution_office_appointments enable row level security;
alter table public.institution_athlete_registrations enable row level security;
alter table public.institution_academic_memberships enable row level security;
alter table public.institution_athlete_eligibility enable row level security;
alter table public.institution_athlete_claims enable row level security;
alter table public.team_sport_organization_links enable row level security;
alter table public.institution_competition_scopes enable row level security;
alter table public.institution_audit_log enable row level security;

create policy institution_profiles_public_read on public.institution_profiles for select to anon,authenticated using (status='active');
create policy academic_sessions_public_read on public.academic_sessions for select to anon,authenticated using (status in ('active','closed'));
create policy institution_units_public_read on public.institution_units for select to anon,authenticated using (status='active');
create policy institution_offices_authenticated_read on public.institution_offices for select to authenticated using (public.has_institution_permission(institution_id,'office.read'));
create policy institution_appointments_self_or_manage_read on public.institution_office_appointments for select to authenticated using (user_id=(select auth.uid()) or exists(select 1 from public.institution_offices o where o.id=office_id and public.has_institution_permission(o.institution_id,'appointment.read')));
create policy institution_registrations_manage_read on public.institution_athlete_registrations for select to authenticated using (public.has_institution_permission(institution_id,'athlete.read') or public.has_unit_permission(department_unit_id,'athlete.read'));
create policy institution_memberships_manage_read on public.institution_academic_memberships for select to authenticated using (public.has_institution_permission(institution_id,'athlete.read') or public.has_unit_permission(department_unit_id,'athlete.read') or exists(select 1 from public.sport_people p where p.id=sport_person_id and p.user_id=(select auth.uid())::text));
create policy institution_eligibility_manage_read on public.institution_athlete_eligibility for select to authenticated using (public.has_institution_permission(institution_id,'eligibility.read') or exists(select 1 from public.sport_people p where p.id=sport_person_id and p.user_id=(select auth.uid())::text));
create policy institution_claims_self_read on public.institution_athlete_claims for select to authenticated using (claimed_by=(select auth.uid()) or exists(select 1 from public.sport_people p where p.id=sport_person_id and p.user_id=(select auth.uid())::text));
create policy team_org_links_public_read on public.team_sport_organization_links for select to anon,authenticated using (true);
create policy institution_scopes_public_read on public.institution_competition_scopes for select to anon,authenticated using (true);
create policy institution_audit_manage_read on public.institution_audit_log for select to authenticated using (public.has_institution_permission(institution_id,'audit.read'));

create policy institution_profiles_manage on public.institution_profiles for all to authenticated using (public.has_institution_permission(id,'institution.manage')) with check (public.has_institution_permission(id,'institution.manage'));
create policy academic_sessions_manage on public.academic_sessions for all to authenticated using (public.has_institution_permission(institution_id,'session.manage')) with check (public.has_institution_permission(institution_id,'session.manage'));
create policy institution_units_manage on public.institution_units for all to authenticated using (public.has_institution_permission(institution_id,'unit.manage') or public.has_unit_permission(id,'unit.manage')) with check (public.has_institution_permission(institution_id,'unit.manage') or public.has_unit_permission(id,'unit.manage'));
create policy institution_offices_manage on public.institution_offices for all to authenticated using (public.has_institution_permission(institution_id,'office.manage')) with check (public.has_institution_permission(institution_id,'office.manage'));
create policy institution_appointments_manage on public.institution_office_appointments for all to authenticated using (exists(select 1 from public.institution_offices o where o.id=office_id and public.has_institution_permission(o.institution_id,'appointment.manage'))) with check (exists(select 1 from public.institution_offices o where o.id=office_id and public.has_institution_permission(o.institution_id,'appointment.manage')));
create policy institution_memberships_manage on public.institution_academic_memberships for all to authenticated using (public.has_institution_permission(institution_id,'athlete.manage') or public.has_unit_permission(department_unit_id,'athlete.manage')) with check (public.has_institution_permission(institution_id,'athlete.manage') or public.has_unit_permission(department_unit_id,'athlete.manage'));
create policy institution_eligibility_manage on public.institution_athlete_eligibility for all to authenticated using (public.has_institution_permission(institution_id,'eligibility.manage')) with check (public.has_institution_permission(institution_id,'eligibility.manage'));
create policy team_org_links_manage on public.team_sport_organization_links for all to authenticated using (institution_id is not null and public.has_institution_permission(institution_id,'team.manage')) with check (institution_id is not null and public.has_institution_permission(institution_id,'team.manage'));
create policy institution_scopes_manage on public.institution_competition_scopes for all to authenticated using (public.has_institution_permission(institution_id,'competition.scope.manage')) with check (public.has_institution_permission(institution_id,'competition.scope.manage'));

grant select on public.institution_profiles,public.academic_sessions,public.institution_units,public.team_sport_organization_links,public.institution_competition_scopes to anon,authenticated;
grant select,insert,update,delete on public.institution_profiles,public.academic_sessions,public.institution_units,public.institution_offices,public.institution_office_appointments,public.institution_athlete_registrations,public.institution_academic_memberships,public.institution_athlete_eligibility,public.institution_athlete_claims,public.team_sport_organization_links,public.institution_competition_scopes to authenticated;
grant select on public.institution_audit_log to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('institution-public','institution-public',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

create policy institution_public_assets_read on storage.objects for select to anon,authenticated using (bucket_id='institution-public');
create policy institution_public_assets_insert on storage.objects for insert to authenticated with check (bucket_id='institution-public' and (storage.foldername(name))[1] in ('institutions','units','athletes'));
create policy institution_public_assets_update on storage.objects for update to authenticated using (bucket_id='institution-public' and owner_id=(select auth.uid()::text)) with check (bucket_id='institution-public' and owner_id=(select auth.uid()::text));
create policy institution_public_assets_delete on storage.objects for delete to authenticated using (bucket_id='institution-public' and owner_id=(select auth.uid()::text));

-- Production-safe reusable seed. Names are data, never application branching rules.
with o as (
  insert into public.sport_organizations(name,short_name,organization_type,city,state,country)
  select 'Olabisi Onabanjo University','OOU','institution','Ago-Iwoye','Ogun','Nigeria'
  where not exists(select 1 from public.sport_organizations where lower(name)=lower('Olabisi Onabanjo University') and merged_into_id is null)
  returning id
), oid as (
  select id from o union all select id from public.sport_organizations where lower(name)=lower('Olabisi Onabanjo University') and merged_into_id is null limit 1
), ip as (
  insert into public.institution_profiles(sport_organization_id,institution_type,slug,status)
  select id,'university','olabisi-onabanjo-university','active' from oid
  on conflict(sport_organization_id) do update set updated_at=now() returning id
), iid as (select id from ip union all select id from public.institution_profiles where slug='olabisi-onabanjo-university' limit 1)
insert into public.academic_sessions(institution_id,session_code,name,starts_on,ends_on,status,is_current)
select id,'2026/27','2026/27 Academic Session','2026-09-01','2027-08-31','active',true from iid
on conflict(institution_id,session_code) do update set is_current=true,status='active',updated_at=now();

do $$
declare iid uuid; sug_org uuid; fac_org uuid; dep_org uuid; sug_id uuid; fac_id uuid; dep_id uuid;
begin
 select id into iid from public.institution_profiles where slug='olabisi-onabanjo-university';
 insert into public.sport_organizations(name,short_name,organization_type,city,state,country) values('OOU SUG Sports','OOU SUG','sug','Ago-Iwoye','Ogun','Nigeria') returning id into sug_org;
 insert into public.sport_organizations(name,short_name,organization_type,city,state,country) values('OOU Faculty of Science','Faculty of Science','faculty','Ago-Iwoye','Ogun','Nigeria') returning id into fac_org;
 insert into public.sport_organizations(name,short_name,organization_type,city,state,country) values('OOU Computer Science','Computer Science','department','Ago-Iwoye','Ogun','Nigeria') returning id into dep_org;
 insert into public.institution_units(institution_id,sport_organization_id,unit_type,name,short_name,slug) values(iid,sug_org,'sug','OOU SUG Sports','OOU SUG','sug-sports') returning id into sug_id;
 insert into public.institution_units(institution_id,sport_organization_id,unit_type,name,short_name,slug) values(iid,fac_org,'faculty','Faculty of Science','Science','faculty-of-science') returning id into fac_id;
 insert into public.institution_units(institution_id,parent_unit_id,sport_organization_id,unit_type,name,short_name,slug) values(iid,fac_id,dep_org,'department','Computer Science','Computer Science','computer-science') returning id into dep_id;
 insert into public.institution_offices(institution_id,unit_id,office_key,title,office_type,scope_type,is_primary_director,default_permissions) values
 (iid,null,'institution_admin','Institution Admin Office','administrator','institution',true,array['institution.manage','session.manage','unit.manage','office.manage','appointment.manage','athlete.read','athlete.manage','eligibility.read','eligibility.manage','team.manage','competition.scope.manage','audit.read']),
 (iid,sug_id,'sug_director_sports','SUG Director of Sports','director','sug',true,array['athlete.read','competition.manage','competition.scope.manage','team.manage','audit.read']),
 (iid,fac_id,'faculty_director_sports','Faculty Director of Sports','director','faculty',true,array['athlete.read','athlete.manage','eligibility.read','team.manage','competition.manage']),
 (iid,dep_id,'department_director_sports','Department Director of Sports','director','department',true,array['athlete.read','athlete.manage','team.manage','competition.manage']);
end $$;
