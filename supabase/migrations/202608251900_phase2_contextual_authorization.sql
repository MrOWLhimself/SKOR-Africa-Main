-- SKOR Africa Phase 2: contextual authorization and connected dashboards.
-- Additive, backward-compatible foundation. No match analysis, PDF, ratings or stats changes.

create extension if not exists pgcrypto;

alter table public.competition_access
  add column if not exists assigned_at timestamptz not null default now(),
  add column if not exists revoked_by uuid,
  add column if not exists revoked_at timestamptz,
  add column if not exists invitation_id uuid;

alter table public.club_roles
  add column if not exists assigned_at timestamptz not null default now(),
  add column if not exists revoked_by uuid,
  add column if not exists revoked_at timestamptz,
  add column if not exists invitation_id uuid;

alter table public.match_assignments
  add column if not exists competition_id text,
  add column if not exists assigned_at timestamptz not null default now(),
  add column if not exists declined_at timestamptz,
  add column if not exists revoked_at timestamptz,
  add column if not exists revoked_by uuid,
  add column if not exists replaced_assignment_id text,
  add column if not exists replacement_reason text,
  add column if not exists permissions text[] not null default '{}',
  add column if not exists invitation_id uuid;

update public.match_assignments ma
set competition_id = m.competition_id
from public.matches m
where m.id = ma.match_id
  and ma.competition_id is null;

create table if not exists public.competition_staff_pool (
  id uuid primary key default gen_random_uuid(),
  competition_id text not null,
  user_id text,
  email text,
  full_name text not null,
  role text not null,
  permissions text[] not null default '{}',
  status text not null default 'pending',
  invited_by uuid,
  invited_at timestamptz,
  accepted_at timestamptz,
  revoked_by uuid,
  revoked_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint competition_staff_pool_status_check check (status in ('pending','accepted','active','declined','revoked','completed')),
  constraint competition_staff_pool_identity_check check (user_id is not null or email is not null)
);

create unique index if not exists competition_staff_pool_active_identity_uidx
  on public.competition_staff_pool (competition_id, lower(coalesce(user_id, email)), role)
  where status in ('pending','accepted','active');
create index if not exists competition_staff_pool_competition_idx on public.competition_staff_pool (competition_id, status);
create index if not exists competition_staff_pool_user_idx on public.competition_staff_pool (user_id, status);
create index if not exists competition_staff_pool_email_idx on public.competition_staff_pool (lower(email), status);

create table if not exists public.access_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text,
  scope_type text not null,
  scope_id text not null,
  target_role text not null,
  target_record_type text,
  target_record_id text,
  token_hash text not null,
  status text not null default 'pending',
  invited_by uuid not null default auth.uid(),
  invited_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_by uuid,
  accepted_at timestamptz,
  revoked_by uuid,
  revoked_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  constraint access_invitations_scope_check check (scope_type in ('platform','competition','club','match')),
  constraint access_invitations_status_check check (status in ('pending','accepted','declined','expired','revoked'))
);

create unique index if not exists access_invitations_pending_uidx
  on public.access_invitations (lower(email), scope_type, scope_id, target_role)
  where status = 'pending';
create index if not exists access_invitations_scope_idx on public.access_invitations (scope_type, scope_id, status);
create index if not exists access_invitations_email_idx on public.access_invitations (lower(email), status);

create index if not exists competition_access_context_idx on public.competition_access (competition_id, status, role);
create index if not exists competition_access_user_context_idx on public.competition_access (user_id, status);
create index if not exists competition_access_email_context_idx on public.competition_access (lower(user_email), status);
create index if not exists club_roles_context_idx on public.club_roles (club_id, status, role);
create index if not exists club_roles_user_context_idx on public.club_roles (user_id, status);
create index if not exists club_roles_email_context_idx on public.club_roles (lower(user_email), status);
create index if not exists match_assignments_context_idx on public.match_assignments (match_id, status, role);
create index if not exists match_assignments_competition_idx on public.match_assignments (competition_id, status);
create index if not exists match_assignments_user_context_idx on public.match_assignments (user_id, status);
create index if not exists match_assignments_email_context_idx on public.match_assignments (lower(user_email), status);

create or replace view public.public_referee_assignments
with (security_barrier=true) as
select ma.id, ma.match_id, ma.referee_profile_id, ma.role, ma.status, ma.completed_at,
       m.competition_id, m.tournament_id, m.match_date, m.home_team_name, m.away_team_name
from public.match_assignments ma
join public.matches m on m.id=ma.match_id
where ma.referee_profile_id is not null
  and lower(coalesce(ma.status,'active')) in ('active','completed')
  and ma.role in ('referee','centre_referee','assistant_referee_1','assistant_referee_2','fourth_official');
grant select on public.public_referee_assignments to anon, authenticated;

insert into public.role_definitions (role_key, scope, display_name, permissions, description) values
  ('super_admin','system','SKOR Super Admin','["*"]'::jsonb,'Controlled platform administration'),
  ('support_staff','system','Support Staff','["support.users.read","support.matches.read","support.players.read","support.permissions.read","support.sync.read","support.documents.read"]'::jsonb,'Scoped diagnostics without unrestricted writes'),
  ('competition_owner','competition','Competition Owner','["*"]'::jsonb,'Competition owner'),
  ('competition_admin','competition','Competition Admin','["fixtures.read","fixtures.manage","teams.read","players.read","lineups.review","officials.assign","match.manage","reports.review","documents.read","documents.generate","verification.approve","analytics.read","staff.manage"]'::jsonb,'Competition administrator'),
  ('competition_organizer','competition','Competition Organizer','["fixtures.read","fixtures.manage","teams.read","players.read","lineups.review","officials.assign","match.manage","reports.review","documents.read","documents.generate","verification.approve","analytics.read","staff.manage"]'::jsonb,'Competition organizer'),
  ('competition_staff','competition','Competition Staff','["fixtures.read","teams.read","players.read","documents.read"]'::jsonb,'Capability-limited competition staff'),
  ('competition_analyst','competition','Competition Analyst','["fixtures.read","teams.read","players.read","analytics.read"]'::jsonb,'Competition-level analyst'),
  ('owner','club','Club Owner','["*"]'::jsonb,'Club owner'),
  ('manager','club','Club Manager','["club.read","squad.read","squad.manage","fixtures.read","lineups.prepare","lineups.submit","documents.read","stats.read","staff.manage"]'::jsonb,'Club manager'),
  ('team_manager','club','Team Manager','["club.read","squad.read","squad.manage","fixtures.read","lineups.prepare","lineups.submit","documents.read","stats.read"]'::jsonb,'Team manager'),
  ('coach','club','Coach','["club.read","squad.read","fixtures.read","lineups.prepare","stats.read"]'::jsonb,'Coach with no ownership or finance access'),
  ('assistant_coach','club','Assistant Coach','["club.read","squad.read","fixtures.read","lineups.prepare","stats.read"]'::jsonb,'Assistant coach'),
  ('team_official','club','Team Official','["club.read","squad.read","fixtures.read","documents.read"]'::jsonb,'Team official'),
  ('match_referee','match','Referee','["match.read","lineups.read_approved","official_events.create","official_events.edit_own","result.confirm","documents.read"]'::jsonb,'Assigned centre referee'),
  ('match_assistant_referee_1','match','Assistant Referee 1','["match.read","lineups.read_approved","documents.read"]'::jsonb,'Assigned assistant referee'),
  ('match_assistant_referee_2','match','Assistant Referee 2','["match.read","lineups.read_approved","documents.read"]'::jsonb,'Assigned assistant referee'),
  ('match_fourth_official','match','Fourth Official','["match.read","lineups.read_approved","documents.read"]'::jsonb,'Assigned fourth official'),
  ('match_commissioner','match','Match Commissioner','["match.read","lineups.read_approved","officials.read","verification.read","commissioner_report.create","documents.read"]'::jsonb,'Assigned match commissioner'),
  ('match_analyst','match','Match Analyst','["match.read","lineups.read_locked","analysis.create","analysis.edit_own","analysis.review","sync.read"]'::jsonb,'Assigned match analyst'),
  ('match_assistant_analyst','match','Assistant Analyst','["match.read","lineups.read_locked","analysis.create","analysis.edit_own","sync.read"]'::jsonb,'Assigned assistant analyst'),
  ('match_medical_official','match','Medical Official','["match.read","documents.read"]'::jsonb,'Assigned medical official'),
  ('match_venue_official','match','Venue Official','["match.read","documents.read"]'::jsonb,'Assigned venue official'),
  ('match_media_official','match','Media Official','["match.read","media.manage","documents.read"]'::jsonb,'Assigned media official')
on conflict (role_key) do update set
  display_name=excluded.display_name,
  permissions=excluded.permissions,
  description=excluded.description;

create or replace function private.phase2_current_email()
returns text language sql stable security definer set search_path = '' as $$
  select lower(coalesce(auth.jwt()->>'email',''));
$$;

create or replace function private.phase2_is_support()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_is_admin() or exists (
    select 1 from public.app_users au
    where au.id=auth.uid()::text and lower(coalesce(au.role,''))='support_staff'
  );
$$;

create or replace function private.phase2_role_has_permission(p_scope text, p_role text, p_permission text, p_extra text[] default '{}')
returns boolean language sql stable security definer set search_path = '' as $$
  select p_permission = any(coalesce(p_extra,'{}'::text[]))
    or '*' = any(coalesce(p_extra,'{}'::text[]))
    or exists (
      select 1 from public.role_definitions rd,
      lateral jsonb_array_elements_text(rd.permissions) permission
      where rd.scope=p_scope
        and lower(rd.role_key) in (lower(p_role), lower(p_scope||'_'||p_role))
        and (permission='*' or permission=p_permission)
    );
$$;

create or replace function private.phase2_has_competition_permission(p_competition_id text, p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_is_admin()
    or exists (select 1 from public.competitions c where c.id=p_competition_id and c.created_by=auth.uid())
    or exists (
      select 1 from public.competition_access ca
      where ca.competition_id=p_competition_id
        and lower(coalesce(ca.status,'active'))='active'
        and (ca.user_id=auth.uid()::text or lower(ca.user_email)=private.phase2_current_email())
        and private.phase2_role_has_permission('competition',ca.role,p_permission,
          case when jsonb_typeof(ca.permissions)='array' then array(select jsonb_array_elements_text(ca.permissions)) else '{}'::text[] end)
    );
$$;

create or replace function private.phase2_has_club_permission(p_club_id text, p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_is_admin()
    or exists (select 1 from public.clubs c where c.id=p_club_id and c.owner_user_id=auth.uid()::text)
    or exists (
      select 1 from public.club_roles cr
      where cr.club_id=p_club_id
        and lower(coalesce(cr.status,'active'))='active'
        and (cr.user_id=auth.uid()::text or lower(cr.user_email)=private.phase2_current_email())
        and private.phase2_role_has_permission('club',cr.role,p_permission,cr.permissions)
    );
$$;

create or replace function private.phase2_has_match_permission(p_match_id text, p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_is_admin()
    or exists (
      select 1 from public.matches m
      where m.id=p_match_id
        and m.competition_id is not null
        and p_permission in ('match.read','fixtures.read','fixtures.manage','match.manage','officials.assign','officials.read','lineups.review','reports.review','documents.read','documents.generate','verification.approve')
        and private.phase2_has_competition_permission(m.competition_id,p_permission)
    )
    or exists (
      select 1 from public.match_assignments ma
      where ma.match_id=p_match_id
        and lower(coalesce(ma.status,'active')) in ('accepted','active')
        and (ma.user_id=auth.uid()::text or lower(ma.user_email)=private.phase2_current_email())
        and private.phase2_role_has_permission('match',ma.role,p_permission,ma.permissions)
    );
$$;

create or replace function public.get_my_access_contexts()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'global_role', coalesce((select au.role from public.app_users au where au.id=auth.uid()::text limit 1),'fan'),
    'competitions', coalesce((select jsonb_agg(jsonb_build_object('id',ca.id,'competition_id',ca.competition_id,'role',ca.role,'permissions',ca.permissions,'status',ca.status)) from public.competition_access ca where lower(coalesce(ca.status,'active'))='active' and (ca.user_id=auth.uid()::text or lower(ca.user_email)=private.phase2_current_email())),'[]'::jsonb),
    'clubs', coalesce((select jsonb_agg(jsonb_build_object('id',cr.id,'club_id',cr.club_id,'role',cr.role,'permissions',cr.permissions,'squad_ids',cr.squad_ids,'status',cr.status)) from public.club_roles cr where lower(coalesce(cr.status,'active'))='active' and (cr.user_id=auth.uid()::text or lower(cr.user_email)=private.phase2_current_email())),'[]'::jsonb),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('id',ma.id,'match_id',ma.match_id,'competition_id',ma.competition_id,'role',ma.role,'permissions',ma.permissions,'status',ma.status)) from public.match_assignments ma where lower(coalesce(ma.status,'active')) in ('pending','accepted','active') and (ma.user_id=auth.uid()::text or lower(ma.user_email)=private.phase2_current_email())),'[]'::jsonb),
    'player', (select jsonb_build_object('person_id',sp.id,'skor_id',sp.skor_id) from public.sport_people sp where sp.user_id=auth.uid()::text and sp.status='active' limit 1)
  );
$$;

create or replace function public.explain_my_permission(
  p_permission text,
  p_competition_id text default null,
  p_club_id text default null,
  p_match_id text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare allowed boolean := false; reason text := 'No active role or assignment grants this permission'; scope_name text := 'platform';
begin
  if auth.uid() is null then return jsonb_build_object('allowed',false,'reason','Authentication required','permission',p_permission); end if;
  if private.current_user_is_admin() then allowed:=true; reason:='Active SKOR Super Admin role';
  elsif p_match_id is not null then scope_name:='match'; allowed:=private.phase2_has_match_permission(p_match_id,p_permission); if allowed then reason:='Active match assignment or competition authority'; end if;
  elsif p_club_id is not null then scope_name:='club'; allowed:=private.phase2_has_club_permission(p_club_id,p_permission); if allowed then reason:='Active club role'; end if;
  elsif p_competition_id is not null then scope_name:='competition'; allowed:=private.phase2_has_competition_permission(p_competition_id,p_permission); if allowed then reason:='Active competition role'; end if;
  end if;
  return jsonb_build_object('allowed',allowed,'reason',reason,'scope',scope_name,'permission',p_permission);
end $$;

create or replace function public.diagnose_user_access(p_user_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare target_email text;
begin
  if not private.phase2_is_support() then raise exception 'Not authorized for support diagnostics'; end if;
  select lower(au.email) into target_email from public.app_users au where au.id=p_user_id limit 1;
  return jsonb_build_object(
    'user', (select jsonb_build_object('id',au.id,'full_name',au.full_name,'email',au.email,'global_role',au.role) from public.app_users au where au.id=p_user_id limit 1),
    'competitions', coalesce((select jsonb_agg(to_jsonb(ca)-'user_email') from public.competition_access ca where ca.user_id=p_user_id or lower(ca.user_email)=target_email),'[]'::jsonb),
    'clubs', coalesce((select jsonb_agg(to_jsonb(cr)-'user_email'-'invited_by_email') from public.club_roles cr where cr.user_id=p_user_id or lower(cr.user_email)=target_email),'[]'::jsonb),
    'matches', coalesce((select jsonb_agg(to_jsonb(ma)-'user_email') from public.match_assignments ma where ma.user_id=p_user_id or lower(ma.user_email)=target_email),'[]'::jsonb),
    'player', (select jsonb_build_object('person_id',sp.id,'skor_id',sp.skor_id,'status',sp.status) from public.sport_people sp where sp.user_id=p_user_id limit 1)
  );
end $$;

create or replace function public.assign_match_official(
  p_match_id text,
  p_role text,
  p_user_id text default null,
  p_email text default null,
  p_full_name text default null,
  p_notes text default null,
  p_replacement_reason text default null
)
returns text language plpgsql security definer set search_path = '' as $$
declare m public.matches%rowtype; old_row public.match_assignments%rowtype; new_id text; normalized_email text:=lower(nullif(trim(p_email),'')); target_uuid uuid;
begin
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;
  if not private.phase2_has_match_permission(p_match_id,'officials.assign') then raise exception 'Not authorized to assign officials'; end if;
  if p_user_id is null and normalized_email is null then raise exception 'Select a SKOR account or provide an invitation email'; end if;

  select * into old_row from public.match_assignments where match_id=p_match_id and role=p_role and lower(coalesce(status,'active')) in ('pending','accepted','active') order by created_at desc limit 1 for update;
  if old_row.id is not null then
    update public.match_assignments set status='revoked',revoked_at=now(),revoked_by=auth.uid(),replacement_reason=coalesce(p_replacement_reason,'Replaced by organizer') where id=old_row.id;
  end if;

  insert into public.match_assignments(match_id,competition_id,tournament_id,user_id,user_email,role,status,assigned_by,assigned_at,notes,replaced_assignment_id,replacement_reason)
  values(p_match_id,m.competition_id,m.tournament_id,p_user_id,normalized_email,p_role,case when p_user_id is null then 'pending' else 'active' end,auth.uid(),now(),p_notes,old_row.id,p_replacement_reason)
  returning id into new_id;

  if p_user_id is null then
    insert into public.access_invitations(email,full_name,scope_type,scope_id,target_role,target_record_type,target_record_id,token_hash,invited_by)
    values(normalized_email,p_full_name,'match',p_match_id,p_role,'match_assignments',new_id,encode(digest(gen_random_uuid()::text||clock_timestamp()::text,'sha256'),'hex'),auth.uid())
    on conflict do nothing;
  else
    begin target_uuid:=p_user_id::uuid; exception when invalid_text_representation then target_uuid:=null; end;
    if target_uuid is not null then
      insert into public.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id,metadata)
      values(target_uuid,'assignment','Match assignment',coalesce(p_full_name,'You')||' have been assigned as '||replace(p_role,'_',' '),'/operations/assignments','match',p_match_id,jsonb_build_object('role',p_role,'competition_id',m.competition_id));
    end if;
  end if;
  return new_id;
end $$;

revoke all on function public.get_my_access_contexts() from public, anon;
grant execute on function public.get_my_access_contexts() to authenticated;
revoke all on function public.explain_my_permission(text,text,text,text) from public, anon;
grant execute on function public.explain_my_permission(text,text,text,text) to authenticated;
revoke all on function public.diagnose_user_access(text) from public, anon;
grant execute on function public.diagnose_user_access(text) to authenticated;
revoke all on function public.assign_match_official(text,text,text,text,text,text,text) from public, anon;
grant execute on function public.assign_match_official(text,text,text,text,text,text,text) to authenticated;

alter table public.competition_staff_pool enable row level security;
alter table public.access_invitations enable row level security;

drop policy if exists competition_access_public_read on public.competition_access;
create policy competition_access_context_read on public.competition_access for select to authenticated
using (
  user_id=auth.uid()::text or lower(user_email)=private.phase2_current_email()
  or private.phase2_has_competition_permission(competition_id,'staff.manage')
);

drop policy if exists club_roles_public_read on public.club_roles;
create policy club_roles_context_read on public.club_roles for select to authenticated
using (
  user_id=auth.uid()::text or lower(user_email)=private.phase2_current_email()
  or private.phase2_has_club_permission(club_id,'staff.manage')
);

drop policy if exists match_assignments_public_read on public.match_assignments;
create policy match_assignments_context_read on public.match_assignments for select to authenticated
using (
  user_id=auth.uid()::text or lower(user_email)=private.phase2_current_email()
  or private.phase2_has_match_permission(match_id,'officials.assign')
  or private.phase2_has_match_permission(match_id,'officials.read')
);

drop policy if exists competition_staff_pool_read on public.competition_staff_pool;
create policy competition_staff_pool_read on public.competition_staff_pool for select to authenticated
using (
  user_id=auth.uid()::text or lower(email)=private.phase2_current_email()
  or private.phase2_has_competition_permission(competition_id,'staff.manage')
  or private.phase2_has_competition_permission(competition_id,'officials.assign')
);
drop policy if exists competition_staff_pool_manage on public.competition_staff_pool;
create policy competition_staff_pool_manage on public.competition_staff_pool for all to authenticated
using (private.phase2_has_competition_permission(competition_id,'staff.manage') or private.phase2_has_competition_permission(competition_id,'officials.assign'))
with check (private.phase2_has_competition_permission(competition_id,'staff.manage') or private.phase2_has_competition_permission(competition_id,'officials.assign'));

drop policy if exists access_invitations_read on public.access_invitations;
create policy access_invitations_read on public.access_invitations for select to authenticated
using (
  invited_by=auth.uid() or accepted_by=auth.uid() or lower(email)=private.phase2_current_email()
  or (scope_type='competition' and private.phase2_has_competition_permission(scope_id,'staff.manage'))
  or (scope_type='club' and private.phase2_has_club_permission(scope_id,'staff.manage'))
  or (scope_type='match' and private.phase2_has_match_permission(scope_id,'officials.assign'))
);

drop policy if exists access_invitations_create on public.access_invitations;
create policy access_invitations_create on public.access_invitations for insert to authenticated
with check (
  invited_by=auth.uid() and (
    (scope_type='competition' and private.phase2_has_competition_permission(scope_id,'staff.manage'))
    or (scope_type='club' and private.phase2_has_club_permission(scope_id,'staff.manage'))
    or (scope_type='match' and private.phase2_has_match_permission(scope_id,'officials.assign'))
    or (scope_type='platform' and private.current_user_is_admin())
  )
);

create or replace function private.phase2_audit_access_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor_role text;
begin
  select au.role into actor_role from public.app_users au where au.id=auth.uid()::text limit 1;
  insert into public.audit_logs(action_type,entity_type,entity_id,competition_id,match_id,performed_by,performed_by_role,old_value,new_value,summary)
  values (
    tg_op,
    tg_table_name,
    coalesce(new.id::text,old.id::text),
    coalesce(to_jsonb(new)->>'competition_id',to_jsonb(old)->>'competition_id'),
    coalesce(to_jsonb(new)->>'match_id',to_jsonb(old)->>'match_id'),
    auth.uid(),actor_role,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
    tg_op||' on '||tg_table_name
  );
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists phase2_competition_access_audit on public.competition_access;
create trigger phase2_competition_access_audit after insert or update or delete on public.competition_access for each row execute function private.phase2_audit_access_changes();
drop trigger if exists phase2_club_roles_audit on public.club_roles;
create trigger phase2_club_roles_audit after insert or update or delete on public.club_roles for each row execute function private.phase2_audit_access_changes();
drop trigger if exists phase2_match_assignments_audit on public.match_assignments;
create trigger phase2_match_assignments_audit after insert or update or delete on public.match_assignments for each row execute function private.phase2_audit_access_changes();
drop trigger if exists phase2_staff_pool_audit on public.competition_staff_pool;
create trigger phase2_staff_pool_audit after insert or update or delete on public.competition_staff_pool for each row execute function private.phase2_audit_access_changes();
drop trigger if exists phase2_invitations_audit on public.access_invitations;
create trigger phase2_invitations_audit after insert or update or delete on public.access_invitations for each row execute function private.phase2_audit_access_changes();

comment on function public.get_my_access_contexts() is 'Phase 2 server authorization context for the signed-in user';
comment on function public.explain_my_permission(text,text,text,text) is 'Explains the signed-in user permission without exposing other users private access data';
