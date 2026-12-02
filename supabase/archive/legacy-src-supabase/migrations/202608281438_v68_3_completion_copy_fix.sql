-- V68.3 completion checklist copy correction only.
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
  champion_name text; runner_name text; ready boolean:=false;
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
