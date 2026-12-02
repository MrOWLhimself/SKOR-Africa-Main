-- V74.6.11: one-action competition start.
-- Uses the saved competition recipe, the canonical V70.5 fixture writer, and records
-- group membership so the organizer and public pages can see groups before kickoff.

create or replace function public.v74_6_11_start_competition(p_tournament_id text)
returns jsonb
language plpgsql
security definer
set search_path='public','private'
as $$
declare
  result jsonb;
  stage_kind text;
  stage_id_text text;
  grouped integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  if exists(select 1 from public.matches where tournament_id=p_tournament_id) then
    raise exception 'Competition already has fixtures. Use Fixture tools for additional stages.';
  end if;

  result := public.v74_6_10_generate_initial_fixtures(p_tournament_id);
  stage_kind := lower(coalesce(result->>'stage',''));
  stage_id_text := result->>'stage_id';

  if stage_kind='group' then
    -- V70.5 assigns teams to group_number and creates tournament_groups. Mirror those
    -- assignments into group_teams so group cards/tables are populated immediately.
    delete from public.group_teams where tournament_id=p_tournament_id;
    insert into public.group_teams(group_id,tournament_id,team_id,team_name)
    select g.id,p_tournament_id,t.id,t.name
    from public.teams t
    join public.tournament_groups g
      on g.tournament_id=p_tournament_id
     and g.group_order=t.group_number
    where t.tournament_id=p_tournament_id
      and lower(coalesce(t.registration_status,'')) in ('approved','confirmed')
      and t.group_number is not null;
    get diagnostics grouped = row_count;
  end if;

  return result || jsonb_build_object(
    'started',true,
    'group_assignments',grouped,
    'message',case
      when stage_kind='group' then format('Competition started. %s teams were placed into groups and %s opening fixtures were created.',grouped,coalesce(result->>'fixtures_count','0'))
      when stage_kind='knockout' then format('Competition started. The knockout bracket was created with %s fixtures.',coalesce(result->>'fixtures_count','0'))
      else format('Competition started with %s league fixtures.',coalesce(result->>'fixtures_count','0'))
    end
  );
end;
$$;

revoke all on function public.v74_6_11_start_competition(text) from public,anon;
grant execute on function public.v74_6_11_start_competition(text) to authenticated;
