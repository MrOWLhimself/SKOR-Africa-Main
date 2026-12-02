-- Align Competition Operations access with the platform's canonical admin and competition ownership checks.
create or replace function private.can_manage_operation_space(p_space_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public','private'
as $$
declare
  v_uid uuid := auth.uid();
  v_source_type text;
  v_source_id text;
  v_competition_id text;
begin
  if v_uid is null then return false; end if;
  if private.current_user_is_admin() then return true; end if;
  if exists(select 1 from public.competition_operation_spaces s where s.id=p_space_id and s.created_by=v_uid) then return true; end if;
  if exists(select 1 from public.competition_operation_memberships m where m.operation_space_id=p_space_id and m.user_id=v_uid and m.status='active') then return true; end if;
  select source_type,source_id into v_source_type,v_source_id from public.competition_operation_spaces where id=p_space_id;
  if v_source_type='multi_sport_game' and v_source_id is not null then return private.can_manage_game(v_source_id::uuid); end if;
  if v_source_type='competition' and v_source_id is not null then return private.can_manage_competition(v_source_id); end if;
  if v_source_type='tournament' and v_source_id is not null then
    select competition_id into v_competition_id from public.tournaments where id=v_source_id;
    return exists(select 1 from public.tournaments t where t.id=v_source_id and t.created_by=v_uid)
      or (v_competition_id is not null and private.can_manage_competition(v_competition_id));
  end if;
  return false;
exception when others then return false;
end;
$$;

drop policy if exists competition_operation_spaces_insert on public.competition_operation_spaces;
create policy competition_operation_spaces_insert on public.competition_operation_spaces
for insert to authenticated
with check (
  auth.uid() is not null and created_by=auth.uid() and (
    private.current_user_is_admin()
    or (source_type='competition' and source_id is not null and private.can_manage_competition(source_id))
    or (source_type='multi_sport_game' and source_id is not null and private.can_manage_game(source_id::uuid))
    or (source_type='tournament' and source_id is not null and exists(
      select 1 from public.tournaments t where t.id=source_id and (t.created_by=auth.uid() or private.can_manage_competition(t.competition_id))
    ))
  )
);

insert into public.competition_operation_spaces(source_type,source_id,name,short_name,slug,logo_url,primary_color,start_date,end_date,timezone,status,created_by,settings)
select 'competition',c.id,c.name,c.name,c.slug||'-operations',nullif(c.logo_url,''),coalesce(nullif(c.accent_color,''),'#BFFE00'),t.start_date,t.end_date,coalesce(c.timezone,'Africa/Lagos'),'live',c.created_by,'{"modules":{"media":true,"participants":true,"reports":true}}'::jsonb
from public.competitions c
left join lateral(select start_date,end_date from public.tournaments where competition_id=c.id order by coalesce(end_date,start_date) desc nulls last limit 1)t on true
where c.id='6a1d866f6322c866148d6dfa'
  and not exists(select 1 from public.competition_operation_spaces s where s.source_type='competition' and s.source_id=c.id);
