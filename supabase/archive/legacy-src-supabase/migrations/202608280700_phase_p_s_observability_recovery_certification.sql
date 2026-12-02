-- SKOR Africa V67.3 — Phases P-S: observability, recovery and certification foundation.
-- Extends existing canonical health/audit systems; does not create alternate match data paths.

begin;

create table if not exists public.platform_error_events (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  source text not null default 'frontend',
  severity text not null default 'error',
  code text,
  message text not null,
  route text,
  function_name text,
  status_code integer,
  stack text,
  context jsonb not null default '{}'::jsonb,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  occurrence_count integer not null default 1,
  status text not null default 'OPEN',
  resolved_at timestamptz,
  resolved_by uuid,
  resolution_note text
);

create index if not exists idx_platform_error_events_open_last_seen
  on public.platform_error_events(status, last_seen_at desc);
create index if not exists idx_platform_error_events_source_last_seen
  on public.platform_error_events(source, last_seen_at desc);

alter table public.platform_error_events enable row level security;
drop policy if exists platform_error_events_admin_read on public.platform_error_events;
create policy platform_error_events_admin_read on public.platform_error_events
  for select to authenticated using ((select private.current_user_is_admin()));
drop policy if exists platform_error_events_admin_update on public.platform_error_events;
create policy platform_error_events_admin_update on public.platform_error_events
  for update to authenticated using ((select private.current_user_is_admin()))
  with check ((select private.current_user_is_admin()));
revoke insert, delete on public.platform_error_events from anon, authenticated;
grant select, update on public.platform_error_events to authenticated;

create table if not exists public.official_record_recovery_snapshots (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete restrict,
  tournament_id text,
  competition_id text,
  reason text not null,
  snapshot jsonb not null,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_recovery_snapshot_match_created
  on public.official_record_recovery_snapshots(match_id, created_at desc);
alter table public.official_record_recovery_snapshots enable row level security;
drop policy if exists recovery_snapshot_admin_read on public.official_record_recovery_snapshots;
create policy recovery_snapshot_admin_read on public.official_record_recovery_snapshots
  for select to authenticated using ((select private.current_user_is_admin()));
revoke insert, update, delete on public.official_record_recovery_snapshots from anon, authenticated;
grant select on public.official_record_recovery_snapshots to authenticated;

create table if not exists public.production_certification_runs (
  id uuid primary key default gen_random_uuid(),
  release_version text not null,
  status text not null default 'PENDING',
  scope text not null default 'PHASE_S',
  started_by uuid,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  summary jsonb not null default '{}'::jsonb
);
create table if not exists public.production_certification_checks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.production_certification_runs(id) on delete cascade,
  check_key text not null,
  category text not null,
  status text not null default 'PENDING',
  expected jsonb not null default '{}'::jsonb,
  actual jsonb not null default '{}'::jsonb,
  detail text,
  checked_at timestamptz,
  unique(run_id, check_key)
);
create index if not exists idx_certification_checks_run_status
  on public.production_certification_checks(run_id, status);
alter table public.production_certification_runs enable row level security;
alter table public.production_certification_checks enable row level security;
drop policy if exists certification_runs_admin on public.production_certification_runs;
create policy certification_runs_admin on public.production_certification_runs
  for select to authenticated using ((select private.current_user_is_admin()));
drop policy if exists certification_checks_admin on public.production_certification_checks;
create policy certification_checks_admin on public.production_certification_checks
  for select to authenticated using ((select private.current_user_is_admin()));
revoke insert, update, delete on public.production_certification_runs from anon, authenticated;
revoke insert, update, delete on public.production_certification_checks from anon, authenticated;
grant select on public.production_certification_runs, public.production_certification_checks to authenticated;

create or replace function public.create_match_recovery_snapshot(p_match_id text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_id uuid;
  v_snapshot jsonb;
begin
  if auth.uid() is null or not private.current_user_is_admin() then
    raise exception 'ADMIN_REQUIRED';
  end if;
  if nullif(trim(coalesce(p_reason,'')), '') is null then
    raise exception 'RECOVERY_REASON_REQUIRED';
  end if;

  select * into v_match from public.matches where id = p_match_id;
  if not found then raise exception 'MATCH_NOT_FOUND'; end if;

  select jsonb_build_object(
    'captured_at', now(),
    'match', to_jsonb(v_match),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at, e.id) from public.match_events e where e.match_id=p_match_id), '[]'::jsonb),
    'standings', coalesce((select jsonb_agg(to_jsonb(s)) from public.standings s where s.tournament_id=v_match.tournament_id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(to_jsonb(tp)) from public.tournament_players tp where tp.tournament_id=v_match.tournament_id), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(to_jsonb(d)) from public.match_report_documents d where d.match_id=p_match_id), '[]'::jsonb)
  ) into v_snapshot;

  insert into public.official_record_recovery_snapshots(match_id,tournament_id,competition_id,reason,snapshot,created_by)
  values(p_match_id,v_match.tournament_id,v_match.competition_id,left(p_reason,1000),v_snapshot,auth.uid())
  returning id into v_id;

  insert into public.audit_logs(action_type,entity_type,entity_id,tournament_id,competition_id,match_id,performed_by,performed_by_role,new_value,summary)
  values('RECOVERY_SNAPSHOT_CREATED','match',p_match_id,v_match.tournament_id,v_match.competition_id,p_match_id,auth.uid(),'admin',jsonb_build_object('snapshot_id',v_id,'reason',left(p_reason,1000)),'Immutable pre-recovery snapshot captured');

  return v_id;
end;
$$;
revoke all on function public.create_match_recovery_snapshot(text,text) from public, anon;
grant execute on function public.create_match_recovery_snapshot(text,text) to authenticated;

create or replace function public.get_platform_health_dashboard_v67()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.current_user_is_admin() then
    raise exception 'ADMIN_REQUIRED';
  end if;

  select jsonb_build_object(
    'generated_at', now(),
    'errors_24h', (select count(*) from public.platform_error_events where last_seen_at >= now()-interval '24 hours'),
    'open_errors', (select count(*) from public.platform_error_events where status='OPEN'),
    'repeated_500s_24h', (select count(*) from public.platform_error_events where last_seen_at >= now()-interval '24 hours' and coalesce(status_code,0)>=500 and occurrence_count>=3),
    'failed_syncs_24h', (select count(*) from public.competition_sync_runs where started_at >= now()-interval '24 hours' and upper(coalesce(status,'')) in ('FAILED','ERROR')),
    'open_sync_issues', (select count(*) from public.competition_sync_issues where coalesce(status,'OPEN')='OPEN'),
    'latest_health_checks', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select distinct on (service_key) service_key,status,message,latency_ms,checked_at
      from public.platform_health_checks order by service_key,checked_at desc
    ) x), '[]'::jsonb),
    'recent_errors', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select id,source,severity,code,message,route,function_name,status_code,occurrence_count,last_seen_at,status
      from public.platform_error_events order by last_seen_at desc limit 20
    ) x), '[]'::jsonb),
    'sync_health', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select id,name,slug,status,health_status,last_success_at,last_failure_at,consecutive_failures,last_error
      from public.competition_sync_sources order by coalesce(last_attempt_at,last_sync_at) desc nulls last limit 20
    ) x), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.get_platform_health_dashboard_v67() from public, anon;
grant execute on function public.get_platform_health_dashboard_v67() to authenticated;

create or replace function public.start_phase_s_certification_v67(p_release_version text default '67.3.0')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_run uuid; v_keys text[] := array[
  'eight_teams','twenty_plus_players_each','multiple_officials','multiple_analysts','group_matches','knockout_matches','hundred_plus_events',
  'poor_network','offline_analyst','duplicate_click','wrong_goal','match_correction','postponed_match','suspended_match','unauthorized_user','two_operators_one_match',
  'score_events_equal','standings_equal','player_stats_equal','club_stats_equal','competition_stats_equal','report_equal','pdf_equal','public_page_equal'
]; v_key text;
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  insert into public.production_certification_runs(release_version,status,started_by,summary)
  values(coalesce(nullif(trim(p_release_version),''),'67.3.0'),'IN_PROGRESS',auth.uid(),jsonb_build_object('required_checks',array_length(v_keys,1))) returning id into v_run;
  foreach v_key in array v_keys loop
    insert into public.production_certification_checks(run_id,check_key,category,status)
    values(v_run,v_key,case when v_key in ('score_events_equal','standings_equal','player_stats_equal','club_stats_equal','competition_stats_equal','report_equal','pdf_equal','public_page_equal') then 'FINAL_RECONCILIATION' else 'SIMULATION' end,'PENDING');
  end loop;
  return v_run;
end;
$$;
revoke all on function public.start_phase_s_certification_v67(text) from public, anon;
grant execute on function public.start_phase_s_certification_v67(text) to authenticated;

create or replace function public.get_phase_s_certification_status_v67(p_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'ADMIN_REQUIRED'; end if;
  select jsonb_build_object(
    'run',to_jsonb(r),
    'counts',jsonb_build_object(
      'total',(select count(*) from public.production_certification_checks c where c.run_id=r.id),
      'passed',(select count(*) from public.production_certification_checks c where c.run_id=r.id and c.status='PASS'),
      'failed',(select count(*) from public.production_certification_checks c where c.run_id=r.id and c.status='FAIL'),
      'pending',(select count(*) from public.production_certification_checks c where c.run_id=r.id and c.status='PENDING')
    ),
    'checks',coalesce((select jsonb_agg(to_jsonb(c) order by c.category,c.check_key) from public.production_certification_checks c where c.run_id=r.id),'[]'::jsonb)
  ) into v_result
  from public.production_certification_runs r where r.id=p_run_id;
  if v_result is null then raise exception 'CERTIFICATION_RUN_NOT_FOUND'; end if;
  return v_result;
end;
$$;
revoke all on function public.get_phase_s_certification_status_v67(uuid) from public, anon;
grant execute on function public.get_phase_s_certification_status_v67(uuid) to authenticated;

commit;
