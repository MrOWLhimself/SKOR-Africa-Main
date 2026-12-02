-- SKOR Africa V68.2 Phase 4
-- Close Match & Publish Result + post-publication result query workflow.

create table if not exists public.match_result_queries (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  query_type text not null check (query_type in (
    'INCORRECT_SCORE','WRONG_GOALSCORER','MISSING_GOAL','WRONG_CARD',
    'WRONG_SUBSTITUTION','PLAYER_ELIGIBILITY','STATISTICS_INCORRECT','OTHER'
  )),
  description text not null,
  evidence_paths jsonb not null default '[]'::jsonb,
  status text not null default 'OPEN' check (status in ('OPEN','UNDER_REVIEW','CORRECTION_APPROVED','REJECTED','RESOLVED')),
  raised_by uuid not null default auth.uid(),
  raised_by_role text,
  raised_by_team_id text,
  organizer_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.match_result_queries enable row level security;
create index if not exists match_result_queries_match_idx on public.match_result_queries(match_id, created_at desc);
create index if not exists match_result_queries_status_idx on public.match_result_queries(status, updated_at desc);

grant select, insert, update on public.match_result_queries to authenticated;
revoke all on public.match_result_queries from anon;

create or replace function private.can_query_match_result(p_match_id text)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select auth.uid() is not null and (
    private.current_user_is_admin()
    or private.can_manage_match(p_match_id)
    or exists (
      select 1
      from public.matches m
      join public.teams t on t.id in (m.home_team_id,m.away_team_id)
      where m.id=p_match_id
        and (
          t.manager_user_id=auth.uid()::text
          or lower(coalesce(t.manager_email,''))=lower(coalesce(auth.jwt()->>'email',''))
          or t.created_by=auth.uid()
        )
    )
    or exists (
      select 1 from public.match_assignments ma
      where ma.match_id=p_match_id
        and lower(coalesce(ma.status,'active')) in ('accepted','active','completed')
        and (ma.user_id=auth.uid()::text or lower(coalesce(ma.user_email,''))=lower(coalesce(auth.jwt()->>'email','')))
    )
  );
$$;

create policy match_result_queries_select on public.match_result_queries
for select to authenticated
using (private.can_query_match_result(match_id) or private.can_manage_match(match_id));

create policy match_result_queries_insert on public.match_result_queries
for insert to authenticated
with check (raised_by=auth.uid() and private.can_query_match_result(match_id));

create policy match_result_queries_update_organizer on public.match_result_queries
for update to authenticated
using (private.can_manage_match(match_id) or private.current_user_is_admin())
with check (private.can_manage_match(match_id) or private.current_user_is_admin());

create or replace function public.get_match_close_integrity(p_match_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  m public.matches%rowtype;
  home_goals int:=0; away_goals int:=0;
  cards int:=0; subs int:=0;
  score_ok boolean;
  warnings jsonb:='[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;

  select
    count(*) filter(where lower(coalesce(me.event_type,''))='goal' and me.team_id=m.home_team_id and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,''))='goal' and me.team_id=m.away_team_id and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,'')) in ('yellow_card','red_card','card') and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,'')) in ('substitution','sub') and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected'))
  into home_goals,away_goals,cards,subs
  from public.match_events me where me.match_id=p_match_id;

  score_ok := coalesce(m.home_score,0)=coalesce(home_goals,0) and coalesce(m.away_score,0)=coalesce(away_goals,0);
  if not score_ok then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','SCORE_EVENT_MISMATCH','message',format('Score is %s-%s but accepted goal ledger is %s-%s',coalesce(m.home_score,0),coalesce(m.away_score,0),home_goals,away_goals),'blocking',true)); end if;
  if upper(coalesce(m.match_period,''))<>'FULL_TIME' and lower(coalesce(m.status,'')) not in ('completed','finished','full time','full-time','ft','ended','closed') then
    warnings:=warnings||jsonb_build_array(jsonb_build_object('code','NOT_FULL_TIME','message','Match has not been marked Full Time.','blocking',true));
  end if;

  return jsonb_build_object(
    'match_id',m.id,
    'home_team',m.home_team_name,'away_team',m.away_team_name,
    'home_score',coalesce(m.home_score,0),'away_score',coalesce(m.away_score,0),
    'ledger_home_goals',home_goals,'ledger_away_goals',away_goals,
    'cards',cards,'substitutions',subs,
    'score_events_equal',score_ok,
    'warnings',warnings,
    'can_close',not exists(select 1 from jsonb_array_elements(warnings) w where coalesce((w->>'blocking')::boolean,false))
  );
end;
$$;

revoke all on function public.get_match_close_integrity(text) from public,anon;
grant execute on function public.get_match_close_integrity(text) to authenticated;

create or replace function public.close_match_and_publish_result(p_match_id text, p_allow_score_mismatch boolean default false, p_mismatch_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  m public.matches%rowtype;
  integrity jsonb;
  submission jsonb;
  validated jsonb;
begin
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if lower(coalesce(m.status,'')) not in ('completed','finished','full time','full-time','ft','ended','closed') then raise exception 'Mark the match Full Time before closing'; end if;

  integrity:=public.get_match_close_integrity(p_match_id);
  if coalesce((integrity->>'score_events_equal')::boolean,false)=false and not p_allow_score_mismatch then
    raise exception 'SCORE_EVENT_MISMATCH';
  end if;
  if p_allow_score_mismatch and coalesce(trim(p_mismatch_reason),'')='' then raise exception 'Mismatch reason required'; end if;

  submission:=public.submit_match_result_for_validation(p_match_id);
  validated:=public.validate_match_result_submission(p_match_id);

  if p_allow_score_mismatch then
    insert into public.audit_logs(id,action_type,entity_type,entity_id,tournament_id,competition_id,match_id,performed_by,performed_by_role,new_value,summary,created_at)
    values(gen_random_uuid()::text,'MATCH_CLOSE_SCORE_OVERRIDE','match',p_match_id,m.tournament_id,m.competition_id,p_match_id,auth.uid(),'ORGANIZER',jsonb_build_object('reason',p_mismatch_reason,'integrity',integrity),'Organizer closed and published despite score/event mismatch',now());
  end if;

  return jsonb_build_object('published',true,'integrity',integrity,'submission',submission,'validation',validated);
end;
$$;

revoke all on function public.close_match_and_publish_result(text,boolean,text) from public,anon;
grant execute on function public.close_match_and_publish_result(text,boolean,text) to authenticated;

create or replace function public.raise_match_result_query(p_match_id text,p_query_type text,p_description text,p_evidence_paths jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare m public.matches%rowtype; q public.match_result_queries%rowtype; team_id text; role_name text:='AUTHORIZED_PARTICIPANT';
begin
  if not private.can_query_match_result(p_match_id) then raise exception 'You are not authorized to query this result'; end if;
  select * into m from public.matches where id=p_match_id;
  if upper(coalesce(m.publication_status,'')) not in ('PUBLISHED','LIVE') then raise exception 'Only published results can be queried'; end if;
  if p_query_type not in ('INCORRECT_SCORE','WRONG_GOALSCORER','MISSING_GOAL','WRONG_CARD','WRONG_SUBSTITUTION','PLAYER_ELIGIBILITY','STATISTICS_INCORRECT','OTHER') then raise exception 'Invalid query type'; end if;
  if length(trim(coalesce(p_description,'')))<5 then raise exception 'Please explain the query'; end if;

  select t.id into team_id from public.teams t where t.id in(m.home_team_id,m.away_team_id) and (t.manager_user_id=auth.uid()::text or lower(coalesce(t.manager_email,''))=lower(coalesce(auth.jwt()->>'email','')) or t.created_by=auth.uid()) limit 1;
  if team_id is not null then role_name:='CLUB_MANAGER';
  elsif exists(select 1 from public.match_assignments ma where ma.match_id=p_match_id and (ma.user_id=auth.uid()::text or lower(coalesce(ma.user_email,''))=lower(coalesce(auth.jwt()->>'email','')))) then role_name:='MATCH_OFFICIAL'; end if;

  insert into public.match_result_queries(match_id,tournament_id,competition_id,query_type,description,evidence_paths,raised_by,raised_by_role,raised_by_team_id)
  values(m.id,m.tournament_id,m.competition_id,p_query_type,trim(p_description),coalesce(p_evidence_paths,'[]'::jsonb),auth.uid(),role_name,team_id)
  returning * into q;
  return to_jsonb(q);
end;
$$;

revoke all on function public.raise_match_result_query(text,text,text,jsonb) from public,anon;
grant execute on function public.raise_match_result_query(text,text,text,jsonb) to authenticated;

create or replace function public.review_match_result_query(p_query_id uuid,p_action text,p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare q public.match_result_queries%rowtype; v public.match_verifications%rowtype;
begin
  select * into q from public.match_result_queries where id=p_query_id for update;
  if not found then raise exception 'Query not found'; end if;
  if not private.can_manage_match(q.match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  if upper(p_action) not in ('UNDER_REVIEW','APPROVE_CORRECTION','REJECT','RESOLVE') then raise exception 'Invalid action'; end if;

  update public.match_result_queries set
    status=case upper(p_action) when 'UNDER_REVIEW' then 'UNDER_REVIEW' when 'APPROVE_CORRECTION' then 'CORRECTION_APPROVED' when 'REJECT' then 'REJECTED' else 'RESOLVED' end,
    organizer_note=coalesce(p_note,organizer_note),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  where id=p_query_id returning * into q;

  if upper(p_action)='UNDER_REVIEW' then
    update public.matches set result_under_review=true,updated_at=now() where id=q.match_id;
  elsif upper(p_action)='APPROVE_CORRECTION' then
    select * into v from public.match_verifications where match_id=q.match_id;
    if found and upper(coalesce(v.verification_status,'')) in ('PUBLISHED','VERIFIED') then
      perform public.open_verified_match_correction(q.match_id,coalesce(p_note,'Result query approved for correction'),v.current_revision);
    end if;
    update public.matches set result_under_review=true,updated_at=now() where id=q.match_id;
  elsif upper(p_action) in ('REJECT','RESOLVE') then
    if not exists(select 1 from public.match_result_queries x where x.match_id=q.match_id and x.id<>q.id and x.status in ('OPEN','UNDER_REVIEW','CORRECTION_APPROVED')) then
      update public.matches set result_under_review=false,updated_at=now() where id=q.match_id;
    end if;
  end if;
  return to_jsonb(q);
end;
$$;

revoke all on function public.review_match_result_query(uuid,text,text) from public,anon;
grant execute on function public.review_match_result_query(uuid,text,text) to authenticated;

alter table public.matches add column if not exists result_under_review boolean not null default false;
