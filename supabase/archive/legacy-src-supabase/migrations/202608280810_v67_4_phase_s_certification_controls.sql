-- SKOR Africa V67.4 — Phase S evidence controls and canonical score/event reconciliation.
begin;

create or replace function public.get_phase_s_score_event_reconciliation_v67(p_tournament_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  with reconciled as (
    select m.id as match_id,m.home_team_name,m.away_team_name,m.home_score,m.away_score,
      count(e.id) filter(where lower(coalesce(e.status,'approved')) in ('approved','confirmed','verified','published') and lower(e.event_type) in ('goal','penalty_goal') and e.team_id=m.home_team_id)
      + count(e.id) filter(where lower(coalesce(e.status,'approved')) in ('approved','confirmed','verified','published') and lower(e.event_type)='own_goal' and e.team_id=m.away_team_id) as event_home_score,
      count(e.id) filter(where lower(coalesce(e.status,'approved')) in ('approved','confirmed','verified','published') and lower(e.event_type) in ('goal','penalty_goal') and e.team_id=m.away_team_id)
      + count(e.id) filter(where lower(coalesce(e.status,'approved')) in ('approved','confirmed','verified','published') and lower(e.event_type)='own_goal' and e.team_id=m.home_team_id) as event_away_score,
      count(e.id) filter(where lower(coalesce(e.status,'approved')) in ('approved','confirmed','verified','published')) as accepted_event_count
    from public.matches m left join public.match_events e on e.match_id=m.id
    where m.tournament_id=p_tournament_id
    group by m.id,m.home_team_name,m.away_team_name,m.home_score,m.away_score
  )
  select jsonb_build_object(
    'tournament_id',p_tournament_id,
    'matches',count(*),
    'matches_with_events',count(*) filter(where accepted_event_count>0),
    'reconciled',count(*) filter(where accepted_event_count>0 and home_score=event_home_score and away_score=event_away_score),
    'mismatches',count(*) filter(where accepted_event_count>0 and (home_score<>event_home_score or away_score<>event_away_score)),
    'details',coalesce(jsonb_agg(jsonb_build_object('match_id',match_id,'home_team',home_team_name,'away_team',away_team_name,'match_score',jsonb_build_array(home_score,away_score),'event_score',jsonb_build_array(event_home_score,event_away_score),'accepted_events',accepted_event_count) order by match_id)
      filter(where accepted_event_count>0 and (home_score<>event_home_score or away_score<>event_away_score)),'[]'::jsonb)
  ) into v_result from reconciled;
  return v_result;
end;
$$;
revoke all on function public.get_phase_s_score_event_reconciliation_v67(text) from public, anon;
grant execute on function public.get_phase_s_score_event_reconciliation_v67(text) to authenticated;

create or replace function public.record_phase_s_certification_check_v67(
  p_run_id uuid,p_check_key text,p_status text,p_expected jsonb default '{}'::jsonb,p_actual jsonb default '{}'::jsonb,p_detail text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_row public.production_certification_checks%rowtype; v_status text:=upper(trim(coalesce(p_status,'')));
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  if v_status not in ('PASS','FAIL','PENDING') then raise exception 'INVALID_CERTIFICATION_STATUS'; end if;
  update public.production_certification_checks set status=v_status,expected=coalesce(p_expected,'{}'::jsonb),actual=coalesce(p_actual,'{}'::jsonb),detail=p_detail,checked_at=case when v_status='PENDING' then null else now() end
  where run_id=p_run_id and check_key=p_check_key returning * into v_row;
  if not found then raise exception 'CERTIFICATION_CHECK_NOT_FOUND'; end if;
  return to_jsonb(v_row);
end;
$$;
revoke all on function public.record_phase_s_certification_check_v67(uuid,text,text,jsonb,jsonb,text) from public, anon;
grant execute on function public.record_phase_s_certification_check_v67(uuid,text,text,jsonb,jsonb,text) to authenticated;

create or replace function public.finalize_phase_s_certification_v67(p_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_total int; v_pass int; v_fail int; v_pending int; v_status text;
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select count(*),count(*) filter(where status='PASS'),count(*) filter(where status='FAIL'),count(*) filter(where status='PENDING')
  into v_total,v_pass,v_fail,v_pending from public.production_certification_checks where run_id=p_run_id;
  if v_total=0 then raise exception 'CERTIFICATION_RUN_NOT_FOUND'; end if;
  v_status:=case when v_fail>0 then 'FAILED' when v_pending>0 then 'IN_PROGRESS' when v_pass=v_total then 'PASS' else 'IN_PROGRESS' end;
  update public.production_certification_runs set status=v_status,completed_at=case when v_status in('PASS','FAILED') then now() else null end,
    summary=coalesce(summary,'{}'::jsonb)||jsonb_build_object('total',v_total,'passed',v_pass,'failed',v_fail,'pending',v_pending,'finalized_at',now()) where id=p_run_id;
  return jsonb_build_object('run_id',p_run_id,'status',v_status,'total',v_total,'passed',v_pass,'failed',v_fail,'pending',v_pending);
end;
$$;
revoke all on function public.finalize_phase_s_certification_v67(uuid) from public, anon;
grant execute on function public.finalize_phase_s_certification_v67(uuid) to authenticated;

commit;
