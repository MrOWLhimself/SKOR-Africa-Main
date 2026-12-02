-- Read-only plugin access. Every result is derived from live role assignments.
-- This function is intentionally separate from write authorization.
create or replace function public.plugin_competition_access(p_competition_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.competitions%rowtype;
  uid uuid := auth.uid();
  verified_email text := '';
  owner_access boolean := false;
  assigned_access boolean := false;
  institution_access boolean := false;
  institution_manage boolean := false;
  club_access boolean := false;
  match_access boolean := false;
  platform_access boolean := false;
  native_manage boolean := false;
  actions text[] := array['competition.read'];
  sources text[] := '{}';
begin
  if uid is null or nullif(trim(p_competition_id),'') is null then return null; end if;
  select lower(u.email) into verified_email from auth.users u
  where u.id=uid and u.email_confirmed_at is not null;
  verified_email := coalesce(verified_email,'');
  select * into c from public.competitions where id = p_competition_id;
  if not found then return null; end if;
  platform_access := private.current_user_is_admin();
  owner_access := coalesce(c.created_by = uid,false);
  assigned_access := exists (
    select 1 from public.competition_access a
    where a.competition_id=c.id and lower(coalesce(a.status,'active'))='active'
      and (a.user_id=uid::text or (verified_email<>'' and lower(a.user_email)=verified_email))
  );
  institution_access := exists (
    select 1 from public.institution_competition_scopes s
    join public.institution_offices o on o.institution_id=s.institution_id and o.status='active'
    join public.institution_office_appointments a on a.office_id=o.id
    where s.competition_id=c.id and a.user_id=uid and a.status='active'
      and (a.end_at is null or a.end_at>now())
      and (o.id=s.owner_office_id or o.unit_id=s.owner_unit_id
        or (o.unit_id is null and o.scope_type='institution'))
  );
  institution_manage := exists (
    select 1 from public.institution_competition_scopes s
    where s.competition_id=c.id
      and (public.has_institution_permission(s.institution_id,'competition.manage')
        or (s.owner_unit_id is not null and public.has_unit_permission(s.owner_unit_id,'competition.manage'))
        or public.can_manage_institution_competition(c.id))
  );
  club_access := exists (
    select 1 from public.club_season_memberships m
    join public.club_roles r on r.club_id=m.club_id
    where m.competition_id=c.id and lower(coalesce(m.status,'')) in ('approved','completed')
      and lower(coalesce(r.status,'active'))='active'
      and (r.user_id=uid::text or (verified_email<>'' and lower(r.user_email)=verified_email))
  );
  match_access := exists (
    select 1 from public.match_assignments a
    where a.competition_id=c.id and lower(coalesce(a.status,'active')) in ('accepted','active')
      and (a.user_id=uid::text or (verified_email<>'' and lower(a.user_email)=verified_email))
  );
  if not (coalesce(platform_access,false) or coalesce(owner_access,false)
    or coalesce(assigned_access,false) or coalesce(institution_access,false)
    or coalesce(institution_manage,false) or coalesce(club_access,false)
    or coalesce(match_access,false)) then return null; end if;

  native_manage := private.phase2_has_competition_permission(c.id,'fixtures.manage');
  if platform_access then sources := array_append(sources,'platform_admin'); end if;
  if owner_access then sources := array_append(sources,'competition_creator'); end if;
  if assigned_access then sources := array_append(sources,'competition_assignment'); end if;
  if institution_access or institution_manage then sources := array_append(sources,'institution_office'); end if;
  if club_access then sources := array_append(sources,'club_role'); end if;
  if match_access then sources := array_append(sources,'match_assignment'); end if;

  if native_manage or institution_manage then
    actions := actions || array['competition.manage','fixture.create','fixture.edit'];
  end if;
  if private.phase2_has_competition_permission(c.id,'match.manage') or institution_manage then
    actions := array_append(actions,'match.manage');
  end if;
  if exists (select 1 from public.institution_competition_scopes s where s.competition_id=c.id
    and public.has_institution_permission(s.institution_id,'institution.manage')) then
    actions := array_append(actions,'institution.manage');
  end if;
  -- No result.submit, result.approve or news.publish capability is advertised yet.
  return jsonb_build_object('id',c.id,'name',c.name,'slug',c.slug,'sport',c.sport,
    'organization_id',c.organization_id,'sources',to_jsonb(sources),
    'allowed_actions',to_jsonb(actions));
end $$;

create or replace function public.plugin_my_competitions(p_limit integer default 30)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.access order by x.name),'[]'::jsonb)
  from (
    select y.name,y.access from (
      select c.name, public.plugin_competition_access(c.id) as access
      from public.competitions c where auth.uid() is not null
    ) y
    where y.access is not null
    order by y.name
    limit greatest(1,least(coalesce(p_limit,30),100))
  ) x
$$;

revoke all on function public.plugin_competition_access(text) from public,anon;
revoke all on function public.plugin_my_competitions(integer) from public,anon;
grant execute on function public.plugin_competition_access(text),public.plugin_my_competitions(integer) to authenticated;
