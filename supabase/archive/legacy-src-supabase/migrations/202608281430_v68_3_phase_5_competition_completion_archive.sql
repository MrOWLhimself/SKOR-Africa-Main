-- SKOR Africa V68.3 Phase 5
-- Secure knockout/completion helpers and expose organizer-authorized competition completion workflow.

create or replace function public.get_competition_completion_checklist_v68_3(p_tournament_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  t public.tournaments%rowtype;
  total_matches int:=0; completed_matches int:=0; unpublished_matches int:=0; open_matches int:=0;
  unresolved_queries int:=0; document_count int:=0; submitted_documents int:=0;
  closure jsonb; champion_name text; runner_name text; ready boolean:=false;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'Tournament not found'; end if;

  select count(*),
         count(*) filter(where lower(coalesce(status,'')) in ('completed','finished','full time','full-time','ended','closed')),
         count(*) filter(where lower(coalesce(status,'')) not in ('completed','finished','full time','full-time','ended','closed','cancelled','canceled','void')),
         count(*) filter(where lower(coalesce(status,'')) in ('completed','finished','full time','full-time','ended','closed') and upper(coalesce(publication_status,'')) <> 'PUBLISHED')
    into total_matches, completed_matches, open_matches, unpublished_matches
  from public.matches where tournament_id=t.id;

  select count(*) into unresolved_queries
  from public.match_result_queries q
  where q.tournament_id=t.id and q.status in ('OPEN','UNDER_REVIEW','CORRECTION_APPROVED');

  select count(*) into document_count
  from public.official_documents d
  where d.tournament_id=t.id and d.status='CURRENT';

  select count(*) into submitted_documents
  from public.match_document_submissions d
  where d.tournament_id=t.id;

  -- Reconciliation is deliberately not invoked here because this is a read-only checklist.
  champion_name:=t.champion_team_name;
  runner_name:=t.runner_up_team_name;
  ready:= total_matches>0 and open_matches=0 and unpublished_matches=0 and unresolved_queries=0;

  return jsonb_build_object(
    'tournament_id',t.id,
    'competition_id',t.competition_id,
    'season_id',t.season_id,
    'status',t.status,
    'format',t.tournament_type,
    'total_matches',total_matches,
    'completed_matches',completed_matches,
    'open_matches',open_matches,
    'unpublished_matches',unpublished_matches,
    'unresolved_result_queries',unresolved_queries,
    'official_documents',document_count,
    'submitted_documents',submitted_documents,
    'champion_team_name',champion_name,
    'runner_up_team_name',runner_name,
    'ready_to_complete',ready,
    'blockers',jsonb_strip_nulls(jsonb_build_object(
      'no_matches',case when total_matches=0 then 'No matches exist for this competition edition.' end,
      'open_matches',case when open_matches>0 then format('%s match(es) are not finished.',open_matches) end,
      'unpublished_matches',case when unpublished_matches>0 then format('%s completed match result(s) are not published.',unpublished_matches) end,
      'result_queries',case when unresolved_queries>0 then format('%s unresolved result query or queries still need organizer resolution.',unresolved_queries) end
    )),
    'warnings',jsonb_strip_nulls(jsonb_build_object(
      'documents',case when document_count=0 and submitted_documents=0 then 'No official or uploaded match documents are currently attached. This does not block completion.' end
    ))
  );
end;
$$;

revoke all on function public.get_competition_completion_checklist_v68_3(text) from public,anon;
grant execute on function public.get_competition_completion_checklist_v68_3(text) to authenticated;

create or replace function public.complete_competition_v68_3(p_tournament_id text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  t public.tournaments%rowtype;
  checklist jsonb;
  closure jsonb;
  h_id text;
  season_year numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into t from public.tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournament not found'; end if;

  checklist:=public.get_competition_completion_checklist_v68_3(p_tournament_id);
  if not coalesce((checklist->>'ready_to_complete')::boolean,false) then
    raise exception 'COMPETITION_NOT_READY: %', checklist->'blockers';
  end if;

  closure:=public.reconcile_tournament_completion(p_tournament_id);
  if not coalesce((closure->>'closed')::boolean,false) then
    raise exception 'COMPETITION_CLOSURE_FAILED: %',coalesce(closure->>'reason','unknown');
  end if;

  select * into t from public.tournaments where id=p_tournament_id;
  season_year:=coalesce(extract(year from t.end_date),extract(year from t.start_date),extract(year from current_date));

  if t.competition_id is not null and t.champion_team_name is not null then
    select id into h_id from public.competition_hall_of_fames
    where competition_id=t.competition_id and tournament_id=t.id and record_type='season_champion'
    limit 1;
    if h_id is null then h_id:=gen_random_uuid()::text; end if;

    insert into public.competition_hall_of_fames(
      id,competition_id,season_id,tournament_id,team_id,club_id,record_type,value,notes,
      season_year,season_name,team_name,club_name,title,competition_name,is_all_time,source,verified,
      season_start_date,season_end_date,created_by,created_at,updated_at
    )
    select h_id,t.competition_id,t.season_id,t.id,t.champion_team_id,tm.club_id,'season_champion',1,
      coalesce(t.name,'Competition')||' champions',season_year,t.name,t.champion_team_name,coalesce(tm.name,t.champion_team_name),
      'Champions',c.name,false,'competition_completion_v68_3',true,t.start_date,t.end_date,auth.uid(),now(),now()
    from public.competitions c
    left join public.teams tm on tm.id=t.champion_team_id
    where c.id=t.competition_id
    on conflict (id) do update set
      team_id=excluded.team_id,club_id=excluded.club_id,team_name=excluded.team_name,club_name=excluded.club_name,
      season_year=excluded.season_year,season_name=excluded.season_name,season_start_date=excluded.season_start_date,
      season_end_date=excluded.season_end_date,verified=true,source='competition_completion_v68_3',updated_at=now();
  end if;

  insert into public.audit_logs(id,action_type,entity_type,entity_id,tournament_id,competition_id,performed_by,performed_by_role,new_value,summary,created_at)
  values(gen_random_uuid()::text,'COMPETITION_COMPLETED','tournament',t.id,t.id,t.competition_id,auth.uid(),'ORGANIZER',
    jsonb_build_object('checklist',checklist,'closure',closure),'Competition edition completed and promoted to permanent history state',now());

  return jsonb_build_object('completed',true,'checklist',checklist,'closure',closure,'tournament_id',t.id,'competition_id',t.competition_id,'season_id',t.season_id);
end;
$$;

revoke all on function public.complete_competition_v68_3(text) from public,anon;
grant execute on function public.complete_competition_v68_3(text) to authenticated;

-- Internal helpers are invoked from organizer-authorized SECURITY DEFINER functions and triggers only.
revoke execute on function public.advance_validated_knockout_result(text) from public,anon,authenticated;
grant execute on function public.advance_validated_knockout_result(text) to service_role;

revoke execute on function public.reconcile_tournament_completion(text) from public,anon,authenticated;
grant execute on function public.reconcile_tournament_completion(text) to service_role;
