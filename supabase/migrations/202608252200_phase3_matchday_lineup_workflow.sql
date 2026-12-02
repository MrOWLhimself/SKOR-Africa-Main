-- SKOR Africa Phase 3: canonical, versioned matchday squad and lineup workflow.

alter table public.match_lineup_submissions
  add column if not exists competition_id text,
  add column if not exists tournament_id text,
  add column if not exists club_id text,
  add column if not exists current_version integer not null default 0,
  add column if not exists draft_revision integer not null default 0,
  add column if not exists submission_deadline timestamptz,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists locked_by uuid references auth.users(id) on delete set null,
  add column if not exists locked_at timestamptz,
  add column if not exists change_request_notes text,
  add column if not exists rejection_reason text,
  add column if not exists publication_at timestamptz,
  add column if not exists last_saved_by uuid references auth.users(id) on delete set null,
  add column if not exists last_saved_at timestamptz;

alter table public.match_lineup_players
  add column if not exists is_goalkeeper boolean not null default false,
  add column if not exists is_vice_captain boolean not null default false,
  add column if not exists bench_order integer;

alter table public.tournaments add column if not exists matchday_lineup_rules jsonb not null default '{"starting_players_required":11,"minimum_matchday_squad_size":11,"maximum_matchday_squad_size":23,"maximum_substitutes":12,"goalkeeper_required":true,"captain_required":true,"vice_captain_required":false,"duplicate_shirt_numbers_forbidden":true,"organizer_approval_required":true,"public_release_mode":"MATCH_START","warnings_can_be_overridden":false}'::jsonb;

alter table public.match_lineup_submissions drop constraint if exists match_lineup_submissions_status_check;
alter table public.match_lineup_submissions add constraint match_lineup_submissions_status_check
  check (upper(status) in ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','CHANGES_REQUESTED','REJECTED','LOCKED','MATCH_STARTED','FINALIZED')) not valid;

update public.match_lineup_submissions set status=upper(case when status='returned' then 'CHANGES_REQUESTED' else status end);
alter table public.match_lineup_submissions validate constraint match_lineup_submissions_status_check;
alter table public.match_lineup_submissions alter column status set default 'DRAFT';
alter table public.match_lineup_submissions alter column submitted_at drop not null;

create table if not exists public.match_lineup_versions (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.match_lineup_submissions(id) on delete cascade,
  version_number integer not null,
  status text not null,
  players jsonb not null default '[]'::jsonb,
  team_officials jsonb not null default '[]'::jsonb,
  validation jsonb not null default '{}'::jsonb,
  change_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(submission_id, version_number)
);

create table if not exists public.match_lineup_audit (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.match_lineup_submissions(id) on delete cascade,
  match_id text not null,
  team_id text not null,
  action text not null,
  actor_id uuid references auth.users(id) on delete set null,
  version_number integer,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.match_lineup_late_changes (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.match_lineup_submissions(id) on delete cascade,
  version_number integer not null,
  player_removed_id text,
  player_added_id text,
  reason text not null,
  requested_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists lineup_submission_competition_status_idx on public.match_lineup_submissions(competition_id,status);
create index if not exists lineup_versions_submission_idx on public.match_lineup_versions(submission_id,version_number desc);
create index if not exists lineup_audit_submission_idx on public.match_lineup_audit(submission_id,created_at desc);
create index if not exists lineup_players_submission_idx on public.match_lineup_players(lineup_id);
create unique index if not exists lineup_players_unique_current_player on public.match_lineup_players(lineup_id,tournament_player_id);

alter table public.match_lineup_versions enable row level security;
alter table public.match_lineup_audit enable row level security;
alter table public.match_lineup_late_changes enable row level security;

revoke all on public.match_lineup_versions, public.match_lineup_audit, public.match_lineup_late_changes from anon;
grant select on public.match_lineup_versions, public.match_lineup_audit, public.match_lineup_late_changes to authenticated;

create or replace function private.phase3_can_prepare_lineup(p_match_id text,p_team_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.phase2_has_club_permission(coalesce(t.club_id,t.id),'lineups.prepare')
      or private.phase2_has_club_permission(t.id,'lineups.prepare')
      or private.can_manage_team(p_team_id)
  from public.matches m join public.teams t on t.id=p_team_id
  where m.id=p_match_id and p_team_id in (m.home_team_id,m.away_team_id)
$$;

create or replace function private.phase3_can_review_lineup(p_match_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.phase2_has_competition_permission(coalesce(m.competition_id,m.tournament_id),'lineups.review')
      or private.can_manage_match(m.id) or private.current_user_is_admin()
  from public.matches m where m.id=p_match_id
$$;

create or replace function private.phase3_validate_players(p_match_id text,p_team_id text,p_players jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_errors jsonb:='[]'::jsonb; v_warnings jsonb:='[]'::jsonb; v_total int; v_starters int; v_captains int; v_goalkeepers int;
begin
  if jsonb_typeof(p_players)<>'array' then return jsonb_build_object('valid',false,'errors',jsonb_build_array('Players must be an array.'),'warnings',v_warnings); end if;
  select count(*),count(*) filter(where coalesce((x->>'is_starting')::boolean,false)),count(*) filter(where coalesce((x->>'is_captain')::boolean,false)),count(*) filter(where coalesce((x->>'is_goalkeeper')::boolean,false))
    into v_total,v_starters,v_captains,v_goalkeepers from jsonb_array_elements(p_players)x;
  if v_total<11 or v_total>23 then v_errors:=v_errors||jsonb_build_array(format('Matchday squad requires between 11 and 23 players. You selected %s.',v_total)); end if;
  if v_starters<>11 then v_errors:=v_errors||jsonb_build_array(format('Starting XI requires 11 players. You currently have %s.',v_starters)); end if;
  if v_captains<>1 then v_errors:=v_errors||jsonb_build_array('Select exactly one captain.'); end if;
  if v_goalkeepers<1 then v_errors:=v_errors||jsonb_build_array('Select at least one goalkeeper in the Starting XI.'); end if;
  if exists(select 1 from jsonb_array_elements(p_players)x group by x->>'tournament_player_id' having count(*)>1) then v_errors:=v_errors||jsonb_build_array('The same player cannot be selected twice.'); end if;
  if exists(select 1 from jsonb_array_elements(p_players)x where nullif(x->>'jersey_number','') is not null group by x->>'jersey_number' having count(*)>1) then v_errors:=v_errors||jsonb_build_array('Duplicate shirt numbers are not allowed.'); end if;
  if exists(select 1 from jsonb_array_elements(p_players)x left join public.tournament_players tp on tp.id=x->>'tournament_player_id' where tp.id is null or tp.team_id<>p_team_id) then v_errors:=v_errors||jsonb_build_array('One or more players are unregistered or belong to another team.'); end if;
  return jsonb_build_object('valid',jsonb_array_length(v_errors)=0,'errors',v_errors,'warnings',v_warnings);
end$$;

create or replace function public.get_matchday_squad(p_match_id text,p_team_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase3_can_prepare_lineup(p_match_id,p_team_id) or private.phase3_can_review_lineup(p_match_id) then
   jsonb_build_object('submission',to_jsonb(s),'players',coalesce((select jsonb_agg(to_jsonb(lp) order by lp.order_index) from public.match_lineup_players lp where lp.lineup_id=s.id::text),'[]'::jsonb),'history',coalesce((select jsonb_agg(to_jsonb(v) order by v.version_number desc) from public.match_lineup_versions v where v.submission_id=s.id),'[]'::jsonb))
 else null end from public.match_lineup_submissions s where s.match_id=p_match_id and s.team_id=p_team_id
$$;

create or replace function public.save_matchday_squad_draft(p_match_id text,p_team_id text,p_players jsonb,p_expected_revision integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.match_lineup_submissions%rowtype; m public.matches%rowtype; v_id text;
begin
 if auth.uid() is null or not private.phase3_can_prepare_lineup(p_match_id,p_team_id) then raise exception 'You do not manage this team'; end if;
 select * into m from public.matches where id=p_match_id for update; if not found or p_team_id not in(m.home_team_id,m.away_team_id) then raise exception 'Team is not playing in this fixture'; end if;
 select * into s from public.match_lineup_submissions where match_id=p_match_id and team_id=p_team_id for update;
 if found and upper(s.status) not in('DRAFT','CHANGES_REQUESTED','REJECTED') then raise exception 'This lineup can no longer be edited'; end if;
 if found and p_expected_revision is not null and s.draft_revision<>p_expected_revision then raise exception 'This lineup was updated from another session. Refresh before saving.'; end if;
 if not found then insert into public.match_lineup_submissions(match_id,team_id,tournament_id,competition_id,submitted_by,status,last_saved_by,last_saved_at) values(p_match_id,p_team_id,m.tournament_id,coalesce(m.competition_id,m.tournament_id),auth.uid(),'DRAFT',auth.uid(),now()) returning * into s;
 else update public.match_lineup_submissions set status='DRAFT',draft_revision=draft_revision+1,last_saved_by=auth.uid(),last_saved_at=now(),updated_at=now() where id=s.id returning * into s; end if;
 delete from public.match_lineup_players where lineup_id=s.id::text;
 insert into public.match_lineup_players(lineup_id,match_id,team_id,player_id,tournament_player_id,display_name,position,jersey_number,is_starting,is_substitute,is_captain,is_vice_captain,is_goalkeeper,bench_order,order_index,created_by)
 select s.id::text,p_match_id,p_team_id,coalesce(x->>'player_id',x->>'tournament_player_id'),x->>'tournament_player_id',x->>'display_name',x->>'position',nullif(x->>'jersey_number','')::numeric,coalesce((x->>'is_starting')::boolean,false),coalesce((x->>'is_substitute')::boolean,false),coalesce((x->>'is_captain')::boolean,false),coalesce((x->>'is_vice_captain')::boolean,false),coalesce((x->>'is_goalkeeper')::boolean,false),nullif(x->>'bench_order','')::integer,ord-1,auth.uid() from jsonb_array_elements(p_players) with ordinality a(x,ord);
 insert into public.match_lineup_audit(submission_id,match_id,team_id,action,actor_id,details) values(s.id,p_match_id,p_team_id,'DRAFT_SAVED',auth.uid(),jsonb_build_object('player_count',jsonb_array_length(p_players)));
 return jsonb_build_object('success',true,'submission_id',s.id,'draft_revision',s.draft_revision,'last_saved_at',s.last_saved_at);
end$$;

create or replace function public.submit_lineup(p_match_id text,p_team_id text,p_players jsonb,p_expected_revision integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.match_lineup_submissions%rowtype; v_validation jsonb; v_version int;
begin
 perform public.save_matchday_squad_draft(p_match_id,p_team_id,p_players,p_expected_revision);
 select * into s from public.match_lineup_submissions where match_id=p_match_id and team_id=p_team_id for update;
 v_validation:=private.phase3_validate_players(p_match_id,p_team_id,p_players); if not (v_validation->>'valid')::boolean then raise exception '%',(v_validation->'errors')::text; end if;
 v_version:=s.current_version+1;
 update public.match_lineup_submissions set status='SUBMITTED',current_version=v_version,submitted_by=auth.uid(),submitted_at=now(),updated_at=now(),change_request_notes=null,rejection_reason=null where id=s.id;
 insert into public.match_lineup_versions(submission_id,version_number,status,players,validation,created_by) values(s.id,v_version,'SUBMITTED',p_players,v_validation,auth.uid());
 insert into public.match_lineup_audit(submission_id,match_id,team_id,action,actor_id,version_number,details) values(s.id,p_match_id,p_team_id,'SUBMITTED',auth.uid(),v_version,v_validation);
 return jsonb_build_object('success',true,'submission_id',s.id,'version',v_version,'validation',v_validation);
end$$;

create or replace function public.review_lineup(p_submission_id uuid,p_action text,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.match_lineup_submissions%rowtype; a text:=upper(p_action);
begin
 select * into s from public.match_lineup_submissions where id=p_submission_id for update; if not found then raise exception 'Lineup not found'; end if;
 if not private.phase3_can_review_lineup(s.match_id) then raise exception 'You cannot review this competition lineup'; end if;
 if a not in('APPROVE','REQUEST_CHANGES','REJECT','LOCK') then raise exception 'Unsupported review action'; end if;
 if a='APPROVE' and upper(s.status) not in('SUBMITTED','UNDER_REVIEW') then raise exception 'Only submitted lineups can be approved'; end if;
 if a in('REQUEST_CHANGES','REJECT') and coalesce(length(trim(p_note)),0)<3 then raise exception 'Enter a reason or change note'; end if;
 if a='LOCK' and upper(s.status)<>'APPROVED' then raise exception 'Only approved lineups can be locked'; end if;
 update public.match_lineup_submissions set status=case a when 'APPROVE' then 'APPROVED' when 'REQUEST_CHANGES' then 'CHANGES_REQUESTED' when 'REJECT' then 'REJECTED' else 'LOCKED' end,reviewed_by=auth.uid(),reviewed_at=now(),approved_by=case when a='APPROVE' then auth.uid() else approved_by end,approved_at=case when a='APPROVE' then now() else approved_at end,locked_by=case when a='LOCK' then auth.uid() else locked_by end,locked_at=case when a='LOCK' then now() else locked_at end,change_request_notes=case when a='REQUEST_CHANGES' then p_note else null end,rejection_reason=case when a='REJECT' then p_note else null end,updated_at=now() where id=s.id;
 insert into public.match_lineup_audit(submission_id,match_id,team_id,action,actor_id,version_number,details) values(s.id,s.match_id,s.team_id,a,auth.uid(),s.current_version,jsonb_build_object('note',p_note));
 return jsonb_build_object('success',true,'status',case a when 'APPROVE' then 'APPROVED' when 'REQUEST_CHANGES' then 'CHANGES_REQUESTED' when 'REJECT' then 'REJECTED' else 'LOCKED' end);
end$$;

create or replace function public.get_official_locked_lineup(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('match_id',p_match_id,'teams',coalesce(jsonb_agg(jsonb_build_object('team_id',s.team_id,'status',s.status,'version',s.current_version,'players',(select jsonb_agg(to_jsonb(lp) order by lp.order_index) from public.match_lineup_players lp where lp.lineup_id=s.id::text))),'[]'::jsonb)) from public.match_lineup_submissions s where s.match_id=p_match_id and upper(s.status) in('APPROVED','LOCKED','MATCH_STARTED','FINALIZED') and (private.phase3_can_review_lineup(p_match_id) or private.phase2_has_match_permission(p_match_id,'lineups.read_approved'));
$$;

revoke all on function public.get_matchday_squad(text,text),public.save_matchday_squad_draft(text,text,jsonb,integer),public.submit_lineup(text,text,jsonb,integer),public.review_lineup(uuid,text,text),public.get_official_locked_lineup(text) from public,anon;
grant execute on function public.get_matchday_squad(text,text),public.save_matchday_squad_draft(text,text,jsonb,integer),public.submit_lineup(text,text,jsonb,integer),public.review_lineup(uuid,text,text),public.get_official_locked_lineup(text) to authenticated;

create policy lineup_versions_context_read on public.match_lineup_versions for select to authenticated using(exists(select 1 from public.match_lineup_submissions s where s.id=submission_id and (private.phase3_can_prepare_lineup(s.match_id,s.team_id) or private.phase3_can_review_lineup(s.match_id))));
create policy lineup_audit_context_read on public.match_lineup_audit for select to authenticated using(private.phase3_can_prepare_lineup(match_id,team_id) or private.phase3_can_review_lineup(match_id));
create policy lineup_late_changes_context_read on public.match_lineup_late_changes for select to authenticated using(exists(select 1 from public.match_lineup_submissions s where s.id=submission_id and (private.phase3_can_prepare_lineup(s.match_id,s.team_id) or private.phase3_can_review_lineup(s.match_id))));
