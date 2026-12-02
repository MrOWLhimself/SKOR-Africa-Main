-- V72.6.5 Club staff access and invitation workflow.

insert into public.role_definitions (role_key, scope, display_name, permissions, description) values
  ('media_officer','club','Media Officer','["club.read","fixtures.read","media.manage","news.publish","analytics.read"]'::jsonb,'Club media and publishing access'),
  ('medical_officer','club','Medical Officer','["club.read","squad.read","fixtures.read","medical.manage","documents.read"]'::jsonb,'Medical and player availability access'),
  ('scout','club','Scout','["club.read","squad.read","fixtures.read","players.read","scouting.manage","stats.read"]'::jsonb,'Scouting and player observation access'),
  ('read_only','club','Read Only','["club.read","squad.read","fixtures.read","documents.read","stats.read"]'::jsonb,'Read-only club access')
on conflict (role_key) do update set scope=excluded.scope, display_name=excluded.display_name, permissions=excluded.permissions, description=excluded.description;

create or replace function public.invite_club_staff(
  p_club_id text,
  p_email text,
  p_full_name text,
  p_role text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  normalized_email text := lower(nullif(trim(p_email),''));
  normalized_role text := lower(nullif(trim(p_role),''));
  invitation_uuid uuid := gen_random_uuid();
  role_id text := gen_random_uuid()::text;
  allowed_roles constant text[] := array['manager','team_manager','coach','assistant_coach','media_officer','medical_officer','scout','read_only'];
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase2_has_club_permission(p_club_id,'staff.manage')
     and not private.phase2_has_club_permission(p_club_id,'manage_staff') then
    raise exception 'You do not have permission to manage club access';
  end if;
  if normalized_email is null then raise exception 'A valid email address is required'; end if;
  if normalized_role is null or not (normalized_role = any(allowed_roles)) then raise exception 'Unsupported club role'; end if;

  update public.access_invitations
     set status='revoked', revoked_by=auth.uid(), revoked_at=now()
   where lower(email)=normalized_email and scope_type='club' and scope_id=p_club_id and status='pending';
  update public.club_roles
     set status='revoked', revoked_by=auth.uid(), revoked_at=now()
   where club_id=p_club_id and lower(user_email)=normalized_email and lower(coalesce(status,'active')) in ('pending','active');

  insert into public.access_invitations(id,email,full_name,scope_type,scope_id,target_role,target_record_type,target_record_id,token_hash,status,invited_by)
  values(invitation_uuid,normalized_email,nullif(trim(p_full_name),''),'club',p_club_id,normalized_role,'club_roles',role_id,
    md5(gen_random_uuid()::text||clock_timestamp()::text),'pending',auth.uid());

  insert into public.club_roles(id,club_id,user_email,invited_name,role,status,assigned_by,assigned_at,invitation_id)
  values(role_id,p_club_id,normalized_email,nullif(trim(p_full_name),''),normalized_role,'pending',auth.uid(),now(),invitation_uuid);

  return jsonb_build_object('id',role_id,'invitation_id',invitation_uuid,'status','pending');
end $$;

create or replace function public.accept_my_club_invitation(p_invitation_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare invitation public.access_invitations%rowtype; current_email text := private.phase2_current_email();
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into invitation from public.access_invitations where id=p_invitation_id for update;
  if not found or invitation.scope_type<>'club' then raise exception 'Club invitation not found'; end if;
  if invitation.status<>'pending' then raise exception 'This invitation is no longer pending'; end if;
  if invitation.expires_at<=now() then
    update public.access_invitations set status='expired' where id=invitation.id;
    raise exception 'This invitation has expired';
  end if;
  if lower(invitation.email)<>current_email then raise exception 'Sign in with the invited email address'; end if;

  update public.club_roles set user_id=auth.uid()::text,status='active',assigned_at=now(),revoked_by=null,revoked_at=null
   where id=invitation.target_record_id and invitation_id=invitation.id;
  update public.access_invitations set status='accepted',accepted_by=auth.uid(),accepted_at=now() where id=invitation.id;
  return jsonb_build_object('accepted',true,'club_id',invitation.scope_id,'role',invitation.target_role);
end $$;

create or replace function public.revoke_club_staff_access(p_club_id text,p_role_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target public.club_roles%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase2_has_club_permission(p_club_id,'staff.manage')
     and not private.phase2_has_club_permission(p_club_id,'manage_staff') then
    raise exception 'You do not have permission to manage club access';
  end if;
  select * into target from public.club_roles where id=p_role_id and club_id=p_club_id for update;
  if not found then raise exception 'Club role not found'; end if;
  if lower(target.role)='owner' then raise exception 'Club ownership cannot be revoked here'; end if;
  update public.club_roles set status='revoked',revoked_by=auth.uid(),revoked_at=now() where id=target.id;
  update public.access_invitations set status='revoked',revoked_by=auth.uid(),revoked_at=now()
   where id=target.invitation_id and status='pending';
  return true;
end $$;

revoke all on function public.invite_club_staff(text,text,text,text) from public,anon;
grant execute on function public.invite_club_staff(text,text,text,text) to authenticated;
revoke all on function public.accept_my_club_invitation(uuid) from public,anon;
grant execute on function public.accept_my_club_invitation(uuid) to authenticated;
revoke all on function public.revoke_club_staff_access(text,text) from public,anon;
grant execute on function public.revoke_club_staff_access(text,text) to authenticated;
