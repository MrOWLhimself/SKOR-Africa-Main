-- V74.6.10: simple competition setup -> canonical stage/fixture automation recipe.
-- Keeps organizer UX simple while preserving the existing sports engine and Match Centre.

create or replace function public.v74_6_10_generate_initial_fixtures(p_tournament_id text)
returns jsonb
language plpgsql
security definer
set search_path='public','private'
as $$
declare
  t public.tournaments%rowtype;
  r jsonb;
  fmt text;
  initial_stage text;
  groups_count integer;
  qualify_count integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;
  select * into t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'Tournament not found'; end if;

  r:=coalesce(t.qualification_rules,'{}'::jsonb);
  fmt:=lower(coalesce(r->>'format',t.tournament_type,'league'));
  groups_count:=greatest(2,coalesce(nullif(r->>'group_count','')::integer,2));
  qualify_count:=greatest(1,coalesce(nullif(r->>'qualify_per_group','')::integer,2));
  initial_stage:=case
    when fmt in ('group_knockout','group + knockout','groups + knockout') then 'group'
    when fmt='knockout' then 'knockout'
    else 'league'
  end;

  -- One action for the organizer. Existing v70.5 remains the canonical fixture writer.
  return public.v70_5_generate_fixtures(p_tournament_id,initial_stage,groups_count,qualify_count)
    || jsonb_build_object('format',fmt,'automation_recipe',r,'next_stage',
      case when fmt='group_knockout' then 'knockout'
           when fmt in ('league_knockout','league_playoff') then 'playoff'
           else null end);
end;
$$;
revoke all on function public.v74_6_10_generate_initial_fixtures(text) from public,anon;
grant execute on function public.v74_6_10_generate_initial_fixtures(text) to authenticated;

-- Generate the configured knockout/playoff field after the first stage is complete.
create or replace function public.v74_6_10_generate_next_stage(p_tournament_id text)
returns jsonb
language plpgsql
security definer
set search_path='public','private'
as $$
declare
  t public.tournaments%rowtype;
  r jsonb;
  fmt text;
  qualify_count integer;
  incomplete integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;
  select * into t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'Tournament not found'; end if;
  r:=coalesce(t.qualification_rules,'{}'::jsonb);
  fmt:=lower(coalesce(r->>'format',t.tournament_type,''));
  qualify_count:=greatest(1,coalesce(nullif(r->>'qualify_per_group','')::integer,2));

  select count(*) into incomplete from public.matches
   where tournament_id=p_tournament_id
     and lower(coalesce(stage,'')) not in ('knockout')
     and lower(coalesce(status,'')) not in ('completed','finished','full time','full-time','ft');
  if incomplete>0 then raise exception 'Finish the current stage before generating the next stage'; end if;

  if fmt not in ('group_knockout','league_knockout','league_playoff') then
    raise exception 'This competition format has no configured next stage';
  end if;
  return public.v70_5_generate_fixtures(p_tournament_id,'knockout',1,qualify_count)
    || jsonb_build_object('format',fmt,'transition','knockout','stage_history_preserved',true);
end;
$$;
revoke all on function public.v74_6_10_generate_next_stage(text) from public,anon;
grant execute on function public.v74_6_10_generate_next_stage(text) to authenticated;
