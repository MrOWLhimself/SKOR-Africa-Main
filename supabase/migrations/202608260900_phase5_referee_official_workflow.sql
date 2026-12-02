-- SKOR Africa Phase 5: referee, match-official workflow and canonical official match events.
-- Canonical sources retained: matches, match_events, Phase 3 locked lineups, Phase 4 official documents.

alter table public.matches add column if not exists actual_kickoff_at timestamptz;
alter table public.matches add column if not exists actual_full_time_at timestamptz;
alter table public.matches add column if not exists match_clock_second integer not null default 0;
alter table public.matches add column if not exists final_score_confirmed_at timestamptz;
alter table public.matches add column if not exists final_score_confirmed_by uuid;
alter table public.matches add column if not exists final_score_confirmation_status text not null default 'PENDING';
alter table public.matches add column if not exists suspended_at timestamptz;
alter table public.matches add column if not exists suspension_reason text;
alter table public.matches add column if not exists abandoned_at timestamptz;
alter table public.matches add column if not exists abandonment_reason text;
alter table public.matches add column if not exists abandonment_minute integer;
alter table public.matches add column if not exists abandonment_period text;
alter table public.matches add column if not exists score_at_abandonment jsonb;
alter table public.matches add column if not exists official_verified_lock boolean not null default false;

alter table public.match_events add column if not exists mutation_id uuid;
alter table public.match_events add column if not exists updated_by uuid;
alter table public.match_events add column if not exists correction_reason text;
alter table public.match_events add column if not exists official_visibility text not null default 'PUBLIC';
create unique index if not exists uq_match_events_match_mutation on public.match_events(match_id, mutation_id) where mutation_id is not null;
create index if not exists idx_match_events_canonical_timeline on public.match_events(match_id, minute, event_second, created_at);
create index if not exists idx_match_events_source_event on public.match_events(source_event_id) where source_event_id is not null;

alter table public.match_assignments add column if not exists replaced_by_assignment_id text;
alter table public.match_assignments add column if not exists invitation_sent_at timestamptz;
alter table public.match_assignments add column if not exists invitation_resend_count integer not null default 0;
alter table public.match_assignments add column if not exists official_display_name text;

create table if not exists public.match_player_participation (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  lineup_submission_id uuid references public.match_lineup_submissions(id) on delete cascade,
  lineup_player_id text not null references public.match_lineup_players(id) on delete cascade,
  tournament_player_id text,
  player_id text,
  team_id text not null,
  display_name text,
  jersey_number integer,
  is_goalkeeper boolean not null default false,
  is_captain boolean not null default false,
  started boolean not null default false,
  appearance_confirmed boolean not null default false,
  state text not null check (state in ('ACTIVE','AVAILABLE_SUBSTITUTE','SUBSTITUTED_OFF','SENT_OFF','UNAVAILABLE')),
  entered_minute integer,
  entered_second integer,
  exited_minute integer,
  exited_second integer,
  sent_off_minute integer,
  return_count integer not null default 0,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(match_id,lineup_player_id)
);
create index if not exists idx_match_participation_match_team on public.match_player_participation(match_id,team_id,state);
create index if not exists idx_match_participation_player on public.match_player_participation(match_id,tournament_player_id);
alter table public.match_player_participation enable row level security;

create table if not exists public.match_official_incidents (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  competition_id text,
  incident_type text not null,
  minute integer,
  period text,
  team_id text,
  player_id text,
  description text not null,
  severity text not null default 'NORMAL' check (severity in ('LOW','NORMAL','HIGH','CRITICAL')),
  visibility text not null default 'PRIVATE' check (visibility in ('PRIVATE','OFFICIALS','PUBLIC')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_match_official_incidents_match on public.match_official_incidents(match_id,created_at);
alter table public.match_official_incidents enable row level security;

create table if not exists public.match_penalty_shootout_attempts (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  team_id text not null,
  player_id text,
  sequence integer not null,
  outcome text not null check (outcome in ('SCORED','MISSED','SAVED')),
  goalkeeper_player_id text,
  mutation_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique(match_id,team_id,sequence),
  unique(match_id,mutation_id)
);
alter table public.match_penalty_shootout_attempts enable row level security;

alter table public.referee_match_reports add column if not exists competition_id text;
alter table public.referee_match_reports add column if not exists submitted_by uuid;
alter table public.referee_match_reports add column if not exists returned_by uuid;
alter table public.referee_match_reports add column if not exists return_note text;
alter table public.referee_match_reports add column if not exists accepted_by uuid;
alter table public.referee_match_reports add column if not exists accepted_at timestamptz;
alter table public.referee_match_reports add column if not exists pitch_condition text;
alter table public.referee_match_reports add column if not exists weather text;
alter table public.referee_match_reports add column if not exists attendance integer;
alter table public.referee_match_reports add column if not exists kickoff_delay_minutes integer;
alter table public.referee_match_reports add column if not exists match_interruptions text;
alter table public.referee_match_reports add column if not exists protest_incident_notes text;
alter table public.referee_match_reports add column if not exists referee_comments text;
alter table public.referee_match_reports add column if not exists additional_notes text;
alter table public.referee_match_reports add column if not exists event_summary jsonb not null default '{}'::jsonb;

create or replace function private.phase5_assignment_active(p_status text)
returns boolean language sql immutable set search_path='' as $$
  select upper(coalesce(p_status,'')) in ('PENDING','ACCEPTED','ACTIVE');
$$;

create or replace function private.phase5_role_normalize(p_role text)
returns text language sql immutable set search_path='' as $$
  select case lower(trim(coalesce(p_role,'')))
    when 'centre_referee' then 'REFEREE'
    when 'referee' then 'REFEREE'
    when 'assistant_referee_1' then 'ASSISTANT_REFEREE_1'
    when 'assistant_referee_2' then 'ASSISTANT_REFEREE_2'
    when 'fourth_official' then 'FOURTH_OFFICIAL'
    when 'match_commissioner' then 'MATCH_COMMISSIONER'
    when 'commissioner' then 'MATCH_COMMISSIONER'
    when 'reserve_official' then 'RESERVE_OFFICIAL'
    when 'match_analyst' then 'MATCH_ANALYST'
    when 'analyst' then 'MATCH_ANALYST'
    when 'assistant_analyst' then 'ASSISTANT_ANALYST'
    else upper(trim(coalesce(p_role,''))) end;
$$;

create or replace function private.phase5_user_has_assignment(p_match_id text,p_roles text[] default null,p_write boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.match_assignments a
    where a.match_id=p_match_id
      and private.phase5_assignment_active(a.status)
      and (p_roles is null or private.phase5_role_normalize(a.role)=any(p_roles))
      and (a.user_id=auth.uid()::text or lower(coalesce(a.user_email,''))=lower(coalesce(auth.jwt()->>'email','')))
      and (not p_write or upper(coalesce(a.status,'')) in ('ACCEPTED','ACTIVE'))
  );
$$;

create or replace function private.phase5_can_read_match(p_match_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.can_manage_match(p_match_id)
      or private.phase5_user_has_assignment(p_match_id,null,false);
$$;

create or replace function private.phase5_can_referee_write(p_match_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.current_user_is_admin()
      or private.can_manage_tournament((select tournament_id from public.matches where id=p_match_id))
      or private.phase5_user_has_assignment(p_match_id,array['REFEREE'],true);
$$;

create or replace function private.phase5_can_commissioner_write(p_match_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.current_user_is_admin()
      or private.can_manage_tournament((select tournament_id from public.matches where id=p_match_id))
      or private.phase5_user_has_assignment(p_match_id,array['MATCH_COMMISSIONER'],true);
$$;

create or replace function private.phase5_audit(p_match_id text,p_action text,p_event_id text default null,p_before jsonb default null,p_after jsonb default null,p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  insert into public.match_operator_action_log(match_id,actor_id,action,event_id,before_value,after_value,details)
  values(p_match_id,coalesce(auth.uid(),'00000000-0000-0000-0000-000000000000'::uuid),p_action,p_event_id,p_before,p_after,coalesce(p_details,'{}'::jsonb));
end$$;

create or replace function private.phase5_recalculate_score(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; hs int:=0; ascore int:=0;
begin
  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  select
    count(*) filter(where (event_type in ('goal','penalty_goal') and team_id=m.home_team_id) or (event_type='own_goal' and team_id=m.away_team_id)),
    count(*) filter(where (event_type in ('goal','penalty_goal') and team_id=m.away_team_id) or (event_type='own_goal' and team_id=m.home_team_id))
  into hs,ascore
  from public.match_events
  where match_id=p_match_id and (status is null or lower(status) in ('approved','confirmed','verified','published'));
  update public.matches set home_score=coalesce(hs,0),away_score=coalesce(ascore,0),updated_at=now() where id=p_match_id;
  return jsonb_build_object('home_score',coalesce(hs,0),'away_score',coalesce(ascore,0));
end$$;

create or replace function private.phase5_lineup_player(p_match_id text,p_team_id text,p_player_id text)
returns public.match_lineup_players language sql stable security definer set search_path='' as $$
  select lp from public.match_lineup_players lp
  join public.match_lineup_submissions s on s.id::text=lp.lineup_id
  where s.match_id=p_match_id and upper(s.status) in ('LOCKED','MATCH_STARTED','FINALIZED')
    and lp.team_id=p_team_id
    and (lp.tournament_player_id=p_player_id or lp.player_id=p_player_id or lp.id=p_player_id)
  order by s.current_version desc limit 1;
$$;

create or replace function public.get_match_participation_state(p_match_id text)
returns setof public.match_player_participation language sql stable security definer set search_path='' as $$
  select p.* from public.match_player_participation p
  where p.match_id=p_match_id and private.phase5_can_read_match(p_match_id)
  order by p.team_id,p.jersey_number nulls last,p.display_name;
$$;

create or replace function public.phase5_get_match_official_context(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
select case when not private.phase5_can_read_match(p_match_id) then null else jsonb_build_object(
 'match',(select to_jsonb(m) from public.matches m where m.id=p_match_id),
 'lineup',public.get_official_locked_lineup(p_match_id),
 'participation',(select coalesce(jsonb_agg(to_jsonb(p) order by p.team_id,p.jersey_number),'[]'::jsonb) from public.match_player_participation p where p.match_id=p_match_id),
 'assignments',(select coalesce(jsonb_agg(to_jsonb(a) order by a.assigned_at),'[]'::jsonb) from public.match_assignments a where a.match_id=p_match_id),
 'events',(select coalesce(jsonb_agg(to_jsonb(e) order by e.minute,e.event_second,e.created_at),'[]'::jsonb) from public.match_events e where e.match_id=p_match_id and e.event_type in ('kickoff','goal','penalty_goal','own_goal','assist','yellow_card','second_yellow_red','red_card','substitution','penalty_awarded','penalty_miss','penalty_saved','half_time','second_half_start','extra_time_first_half','extra_time_second_half','suspended','resumed','abandoned','full_time')),
 'report',(select to_jsonb(r) from public.referee_match_reports r where r.match_id=p_match_id order by r.updated_at desc nulls last limit 1)
) end;
$$;

create or replace function public.phase5_assign_official(p_match_id text,p_role text,p_referee_profile_id text default null,p_user_id text default null,p_user_email text default null,p_display_name text default null,p_notes text default null,p_replace_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; olda public.match_assignments%rowtype; a public.match_assignments%rowtype; new_id text:=gen_random_uuid()::text; nr text:=private.phase5_role_normalize(p_role);
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;
  if not (private.current_user_is_admin() or private.can_manage_tournament(m.tournament_id)) then raise exception 'Organizer permission required'; end if;
  if nr not in ('REFEREE','ASSISTANT_REFEREE_1','ASSISTANT_REFEREE_2','FOURTH_OFFICIAL','MATCH_COMMISSIONER','RESERVE_OFFICIAL','MATCH_ANALYST','ASSISTANT_ANALYST') then raise exception 'Unsupported official role'; end if;
  select * into olda from public.match_assignments where match_id=p_match_id and private.phase5_role_normalize(role)=nr and private.phase5_assignment_active(status) order by assigned_at desc limit 1 for update;
  if found then
    update public.match_assignments set status='REPLACED',replaced_by_assignment_id=new_id,replacement_reason=p_replace_reason where id=olda.id;
  end if;
  insert into public.match_assignments(id,match_id,tournament_id,competition_id,referee_profile_id,user_id,user_email,role,status,assigned_by,assigned_at,notes,official_display_name,invitation_sent_at,replaced_assignment_id)
  values(new_id,p_match_id,m.tournament_id,m.competition_id,p_referee_profile_id,p_user_id,p_user_email,lower(nr),'PENDING',auth.uid(),now(),p_notes,p_display_name,case when p_user_id is null then now() else null end,case when found then olda.id else null end)
  returning * into a;
  perform private.phase5_audit(p_match_id,'OFFICIAL_ASSIGNED',null,case when found then to_jsonb(olda) else null end,to_jsonb(a),jsonb_build_object('role',nr));
  return to_jsonb(a);
end$$;

create or replace function public.phase5_respond_assignment(p_assignment_id text,p_response text,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.match_assignments%rowtype; r text:=upper(p_response);
begin
 select * into a from public.match_assignments where id=p_assignment_id for update;
 if not found then raise exception 'Assignment not found'; end if;
 if not (a.user_id=auth.uid()::text or lower(coalesce(a.user_email,''))=lower(coalesce(auth.jwt()->>'email',''))) then raise exception 'This assignment is not yours'; end if;
 if r='ACCEPTED' then update public.match_assignments set status='ACCEPTED',accepted_at=now(),notes=coalesce(p_note,notes) where id=a.id returning * into a;
 elsif r='DECLINED' then update public.match_assignments set status='DECLINED',declined_at=now(),notes=coalesce(p_note,notes) where id=a.id returning * into a;
 else raise exception 'Response must be ACCEPTED or DECLINED'; end if;
 perform private.phase5_audit(a.match_id,'ASSIGNMENT_'||r,null,null,to_jsonb(a),jsonb_build_object('assignment_id',a.id));
 return to_jsonb(a);
end$$;

create or replace function public.phase5_start_match(p_match_id text,p_mutation_id uuid default gen_random_uuid(),p_override_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; lc int; a_count int;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found then raise exception 'Match not found'; end if;
 if upper(coalesce(m.status,'')) in ('POSTPONED','CANCELLED','CANCELED','ABANDONED') then raise exception 'Fixture is not currently playable'; end if;
 if m.actual_kickoff_at is not null then return to_jsonb(m); end if;
 select count(distinct team_id) into lc from public.match_lineup_submissions where match_id=p_match_id and upper(status)='LOCKED';
 if lc<2 and p_override_reason is null then raise exception 'Both required lineups must be locked before kickoff'; end if;
 if lc<2 and not (private.current_user_is_admin() or private.can_manage_tournament(m.tournament_id)) then raise exception 'Only organizer can override missing lineup'; end if;
 insert into public.match_player_participation(match_id,lineup_submission_id,lineup_player_id,tournament_player_id,player_id,team_id,display_name,jersey_number,is_goalkeeper,is_captain,started,appearance_confirmed,state,entered_minute,entered_second,updated_by)
 select p_match_id,s.id,lp.id,lp.tournament_player_id,lp.player_id,lp.team_id,coalesce(lp.display_name,tp.display_name),lp.jersey_number::int,lp.is_goalkeeper,coalesce(lp.is_captain,false),coalesce(lp.is_starting,false),coalesce(lp.is_starting,false),case when lp.is_starting then 'ACTIVE' else 'AVAILABLE_SUBSTITUTE' end,case when lp.is_starting then 0 else null end,case when lp.is_starting then 0 else null end,auth.uid()
 from public.match_lineup_submissions s join public.match_lineup_players lp on lp.lineup_id=s.id::text left join public.tournament_players tp on tp.id=lp.tournament_player_id
 where s.match_id=p_match_id and upper(s.status)='LOCKED'
 on conflict(match_id,lineup_player_id) do update set state=excluded.state,started=excluded.started,appearance_confirmed=excluded.appearance_confirmed,entered_minute=excluded.entered_minute,entered_second=excluded.entered_second,updated_by=auth.uid(),updated_at=now();
 update public.match_lineup_submissions set status='MATCH_STARTED',updated_at=now() where match_id=p_match_id and upper(status)='LOCKED';
 update public.matches set status='Live',match_period='FIRST_HALF',match_minute=0,match_clock_second=0,actual_kickoff_at=now(),final_score_confirmation_status='PENDING',updated_at=now() where id=p_match_id returning * into m;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,status,created_by,source_system,mutation_id,metadata)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,'kickoff',0,0,'FIRST_HALF','approved',auth.uid(),'REFEREE_LIVE',p_mutation_id,jsonb_build_object('override_reason',p_override_reason)) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;
 update public.match_assignments set status='ACTIVE' where match_id=p_match_id and upper(status)='ACCEPTED';
 perform private.phase5_audit(p_match_id,'MATCH_STARTED',null,null,to_jsonb(m),jsonb_build_object('override_reason',p_override_reason));
 return to_jsonb(m);
end$$;


create or replace function public.phase5_mark_full_time(p_match_id text,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
begin raise exception 'phase5_mark_full_time not initialized'; end$$;

create or replace function public.phase5_rebuild_participation(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin return jsonb_build_object('rebuilt',false); end$$;

create or replace function private.phase5_valid_transition(p_from text,p_to text)
returns boolean language sql immutable set search_path='' as $$
 select (upper(coalesce(p_from,'PRE_MATCH')),upper(coalesce(p_to,''))) in (
  ('PRE_MATCH','FIRST_HALF'),('FIRST_HALF','HALF_TIME'),('HALF_TIME','SECOND_HALF'),('SECOND_HALF','FULL_TIME'),
  ('SECOND_HALF','EXTRA_TIME_FIRST_HALF'),('EXTRA_TIME_FIRST_HALF','EXTRA_TIME_BREAK'),('EXTRA_TIME_BREAK','EXTRA_TIME_SECOND_HALF'),('EXTRA_TIME_SECOND_HALF','FULL_TIME'),
  ('EXTRA_TIME_SECOND_HALF','PENALTY_SHOOTOUT'),('SECOND_HALF','PENALTY_SHOOTOUT')
 );
$$;

create or replace function public.phase5_change_match_period(p_match_id text,p_to_period text,p_minute integer default null,p_second integer default 0,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; fromp text; top text:=upper(p_to_period); et text;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 fromp=upper(coalesce(m.match_period,case when m.actual_kickoff_at is null then 'PRE_MATCH' else 'FIRST_HALF' end));
 if not private.phase5_valid_transition(fromp,top) then raise exception 'Invalid match period transition: % -> %',fromp,top; end if;
 if top='FULL_TIME' then return public.phase5_mark_full_time(p_match_id,p_mutation_id); end if;
 et=case top when 'HALF_TIME' then 'half_time' when 'SECOND_HALF' then 'second_half_start' when 'EXTRA_TIME_FIRST_HALF' then 'extra_time_first_half' when 'EXTRA_TIME_SECOND_HALF' then 'extra_time_second_half' else lower(top) end;
 update public.matches set match_period=top,match_minute=coalesce(p_minute,match_minute),match_clock_second=p_second,status=case when top='HALF_TIME' then 'Half Time' else 'Live' end,updated_at=now() where id=p_match_id returning * into m;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,status,created_by,source_system,mutation_id)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,et,coalesce(p_minute,m.match_minute),p_second,top,'approved',auth.uid(),'REFEREE_LIVE',p_mutation_id) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;
 perform private.phase5_audit(p_match_id,'PERIOD_CHANGED',null,jsonb_build_object('period',fromp),jsonb_build_object('period',top),jsonb_build_object('minute',coalesce(p_minute,m.match_minute),'second',p_second));
 return to_jsonb(m);
end$$;

create or replace function private.phase5_assert_live_event(p_match_id text,p_team_id text,p_player_id text,p_allow_bench boolean default false)
returns public.match_player_participation language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; p public.match_player_participation%rowtype;
begin
 select * into m from public.matches where id=p_match_id;
 if not found then raise exception 'Match not found'; end if;
 if upper(coalesce(m.status,'')) in ('CANCELLED','CANCELED','POSTPONED','COMPLETED','FINISHED','FULL TIME','ABANDONED') or upper(coalesce(m.match_period,''))='FULL_TIME' then raise exception 'Match state does not allow live event recording'; end if;
 if p_team_id not in (m.home_team_id,m.away_team_id) then raise exception 'Team is not part of this match'; end if;
 if p_player_id is not null then
  select * into p from public.match_player_participation where match_id=p_match_id and team_id=p_team_id and (tournament_player_id=p_player_id or player_id=p_player_id or lineup_player_id=p_player_id) order by updated_at desc limit 1;
  if not found then raise exception 'Player is not in the locked lineup'; end if;
  if not p_allow_bench and p.state<>'ACTIVE' then raise exception 'Player is not currently ACTIVE'; end if;
  if p.state='SENT_OFF' then raise exception 'Player has been sent off'; end if;
 end if;
 return p;
end$$;

create or replace function public.phase5_record_goal(p_match_id text,p_team_id text,p_player_id text,p_assist_player_id text default null,p_goal_type text default 'OPEN_PLAY',p_minute integer default null,p_second integer default null,p_period text default null,p_mutation_id uuid default gen_random_uuid(),p_source text default 'REFEREE_LIVE',p_correction_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; scorer public.match_player_participation%rowtype; assister public.match_player_participation%rowtype; ev public.match_events%rowtype; aid text; gt text:=upper(coalesce(p_goal_type,'OPEN_PLAY')); et text:='goal'; benefit_team text:=p_team_id; event_player_team text:=p_team_id; evmin int; evsec int; evperiod text;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 evmin=coalesce(p_minute,m.match_minute); evsec=coalesce(p_second,m.match_clock_second,0); evperiod=coalesce(p_period,m.match_period);
 if gt='OWN_GOAL' then
   et='own_goal';
   scorer=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_id,false);
   benefit_team=case when p_team_id=m.home_team_id then m.away_team_id else m.home_team_id end;
   if p_assist_player_id is not null then raise exception 'Own goal cannot have a canonical assist'; end if;
 elsif gt='PENALTY' then et='penalty_goal'; scorer=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_id,false);
 else scorer=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_id,false); end if;
 if p_assist_player_id is not null then
   assister=private.phase5_assert_live_event(p_match_id,p_team_id,p_assist_player_id,false);
   if assister.lineup_player_id=scorer.lineup_player_id then raise exception 'Scorer cannot assist own goal'; end if;
 end if;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,event_outcome,metadata,mutation_id,correction_reason)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,event_player_team,coalesce(scorer.tournament_player_id,scorer.player_id,scorer.lineup_player_id),scorer.display_name,et,evmin,evsec,evperiod,'approved',auth.uid(),p_source,gt,jsonb_build_object('benefiting_team_id',benefit_team,'goal_type',gt),p_mutation_id,p_correction_reason)
 on conflict(match_id,mutation_id) where mutation_id is not null do update set updated_at=public.match_events.updated_at returning * into ev;
 if p_assist_player_id is not null and et<>'own_goal' then
   aid=gen_random_uuid()::text;
   insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,source_event_id,metadata)
   values(aid,p_match_id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(assister.tournament_player_id,assister.player_id,assister.lineup_player_id),assister.display_name,'assist',evmin,evsec,evperiod,'approved',auth.uid(),p_source,ev.id,jsonb_build_object('goal_event_id',ev.id));
   update public.match_events set related_player_id=coalesce(assister.tournament_player_id,assister.player_id,assister.lineup_player_id),related_player_name=assister.display_name,updated_by=auth.uid(),updated_at=now() where id=ev.id;
 end if;
 perform private.phase5_recalculate_score(p_match_id);
 perform private.rebuild_player_match_records(p_match_id);
 perform private.phase5_audit(p_match_id,'GOAL_ADDED',ev.id,null,to_jsonb(ev),jsonb_build_object('goal_type',gt,'assist_player_id',p_assist_player_id));
 return jsonb_build_object('event',(select to_jsonb(e) from public.match_events e where e.id=ev.id),'score',private.phase5_recalculate_score(p_match_id));
end$$;

create or replace function public.phase5_update_goal_assist(p_goal_event_id text,p_assist_player_id text default null,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.match_events%rowtype; p public.match_player_participation%rowtype; old jsonb; aid text;
begin
 select * into g from public.match_events where id=p_goal_event_id for update; if not found or g.event_type not in ('goal','penalty_goal') then raise exception 'Canonical goal event not found'; end if;
 if not private.phase5_can_referee_write(g.match_id) then raise exception 'Referee permission required'; end if;
 old=to_jsonb(g);
 delete from public.match_events where match_id=g.match_id and event_type='assist' and source_event_id=g.id;
 if p_assist_player_id is null then update public.match_events set related_player_id=null,related_player_name=null,updated_by=auth.uid(),updated_at=now(),correction_reason=p_reason where id=g.id;
 else
  p=private.phase5_assert_live_event(g.match_id,g.team_id,p_assist_player_id,false);
  aid=gen_random_uuid()::text;
  insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,source_event_id,metadata)
  values(aid,g.match_id,g.tournament_id,g.season_id,g.competition_id,g.team_id,coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id),p.display_name,'assist',g.minute,g.event_second,g.period,'approved',auth.uid(),'ORGANIZER_CORRECTION',g.id,jsonb_build_object('goal_event_id',g.id));
  update public.match_events set related_player_id=coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id),related_player_name=p.display_name,updated_by=auth.uid(),updated_at=now(),correction_reason=p_reason where id=g.id;
 end if;
 perform private.rebuild_player_match_records(g.match_id);
 perform private.phase5_audit(g.match_id,'ASSIST_CHANGED',g.id,old,(select to_jsonb(e) from public.match_events e where e.id=g.id),jsonb_build_object('reason',p_reason));
 return (select to_jsonb(e) from public.match_events e where e.id=g.id);
end$$;

create or replace function public.phase5_record_card(p_match_id text,p_team_id text,p_player_id text,p_card_type text,p_reason text default null,p_minute integer default null,p_second integer default null,p_period text default null,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; p public.match_player_participation%rowtype; ev public.match_events%rowtype; ct text:=upper(p_card_type); et text; yc int;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update; p=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_id,false);
 et=case ct when 'YELLOW' then 'yellow_card' when 'SECOND_YELLOW' then 'second_yellow_red' when 'RED' then 'red_card' else null end;
 if et is null then raise exception 'Unsupported card type'; end if;
 if ct='SECOND_YELLOW' then
  select count(*) into yc from public.match_events where match_id=p_match_id and team_id=p_team_id and player_id in (p.tournament_player_id,p.player_id,p.lineup_player_id) and event_type='yellow_card' and (status is null or lower(status) in ('approved','confirmed','verified','published'));
  if yc<1 then raise exception 'Second yellow requires an existing yellow card'; end if;
 end if;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,event_outcome,metadata,mutation_id)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id),p.display_name,et,coalesce(p_minute,m.match_minute),coalesce(p_second,m.match_clock_second),coalesce(p_period,m.match_period),'approved',auth.uid(),'REFEREE_LIVE',ct,jsonb_build_object('reason',p_reason),p_mutation_id)
 on conflict(match_id,mutation_id) where mutation_id is not null do update set updated_at=public.match_events.updated_at returning * into ev;
 if ct in ('SECOND_YELLOW','RED') then update public.match_player_participation set state='SENT_OFF',sent_off_minute=coalesce(p_minute,m.match_minute),exited_minute=coalesce(p_minute,m.match_minute),exited_second=coalesce(p_second,m.match_clock_second),updated_by=auth.uid(),updated_at=now() where id=p.id; end if;
 perform private.rebuild_player_match_records(p_match_id);
 perform private.phase5_audit(p_match_id,case ct when 'YELLOW' then 'YELLOW_CARD_ADDED' when 'SECOND_YELLOW' then 'SECOND_YELLOW_ADDED' else 'RED_CARD_ADDED' end,ev.id,null,to_jsonb(ev),jsonb_build_object('reason',p_reason));
 return to_jsonb(ev);
end$$;

create or replace function public.phase5_record_substitution(p_match_id text,p_team_id text,p_player_off_id text,p_player_on_id text,p_minute integer default null,p_second integer default null,p_period text default null,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; offp public.match_player_participation%rowtype; onp public.match_player_participation%rowtype; ev public.match_events%rowtype; allow_return boolean:=false; mn int; sc int;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 offp=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_off_id,false);
 select * into onp from public.match_player_participation where match_id=p_match_id and team_id=p_team_id and (tournament_player_id=p_player_on_id or player_id=p_player_on_id or lineup_player_id=p_player_on_id) limit 1 for update;
 if not found then raise exception 'Player on is not in locked lineup'; end if;
 begin select coalesce((settings->>'allow_return_substitutions')::boolean,false) into allow_return from public.tournaments where id=m.tournament_id; exception when undefined_column then allow_return=false; end;
 if onp.state<>'AVAILABLE_SUBSTITUTE' and not (allow_return and onp.state='SUBSTITUTED_OFF') then raise exception 'Player on is not an available substitute'; end if;
 if onp.state='SENT_OFF' then raise exception 'Sent-off player cannot enter'; end if;
 mn=coalesce(p_minute,m.match_minute); sc=coalesce(p_second,m.match_clock_second);
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,related_player_id,related_player_name,event_type,minute,event_second,period,status,created_by,source_system,metadata,mutation_id)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(offp.tournament_player_id,offp.player_id,offp.lineup_player_id),offp.display_name,coalesce(onp.tournament_player_id,onp.player_id,onp.lineup_player_id),onp.display_name,'substitution',mn,sc,coalesce(p_period,m.match_period),'approved',auth.uid(),'REFEREE_LIVE',jsonb_build_object('player_off_id',coalesce(offp.tournament_player_id,offp.player_id,offp.lineup_player_id),'player_on_id',coalesce(onp.tournament_player_id,onp.player_id,onp.lineup_player_id)),p_mutation_id)
 on conflict(match_id,mutation_id) where mutation_id is not null do update set updated_at=public.match_events.updated_at returning * into ev;
 update public.match_player_participation set state='SUBSTITUTED_OFF',exited_minute=mn,exited_second=sc,updated_by=auth.uid(),updated_at=now() where id=offp.id;
 update public.match_player_participation set state='ACTIVE',appearance_confirmed=true,entered_minute=coalesce(entered_minute,mn),entered_second=coalesce(entered_second,sc),return_count=return_count+case when onp.state='SUBSTITUTED_OFF' then 1 else 0 end,updated_by=auth.uid(),updated_at=now() where id=onp.id;
 update public.match_lineup_players set subbed_out_minute=mn where id=offp.lineup_player_id;
 update public.match_lineup_players set subbed_in_minute=mn where id=onp.lineup_player_id;
 perform private.rebuild_player_match_records(p_match_id);
 perform private.phase5_audit(p_match_id,'SUBSTITUTION_ADDED',ev.id,null,to_jsonb(ev),'{}'::jsonb);
 return to_jsonb(ev);
end$$;

create or replace function public.phase5_record_penalty(p_match_id text,p_team_id text,p_player_id text,p_result text default 'AWARDED',p_goalkeeper_player_id text default null,p_minute integer default null,p_second integer default null,p_period text default null,p_mutation_id uuid default gen_random_uuid(),p_parent_event_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; p public.match_player_participation%rowtype; ev public.match_events%rowtype; rs text:=upper(p_result); et text;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 if rs='SCORED' then return public.phase5_record_goal(p_match_id,p_team_id,p_player_id,null,'PENALTY',coalesce(p_minute,m.match_minute),coalesce(p_second,m.match_clock_second),coalesce(p_period,m.match_period),p_mutation_id,'REFEREE_LIVE',null); end if;
 p=private.phase5_assert_live_event(p_match_id,p_team_id,p_player_id,rs='AWARDED');
 et=case rs when 'AWARDED' then 'penalty_awarded' when 'MISSED' then 'penalty_miss' when 'SAVED' then 'penalty_saved' else null end;
 if et is null then raise exception 'Unsupported penalty result'; end if;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,event_second,period,status,created_by,source_system,event_outcome,source_event_id,metadata,mutation_id)
 values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,p_team_id,coalesce(p.tournament_player_id,p.player_id,p.lineup_player_id),p.display_name,et,coalesce(p_minute,m.match_minute),coalesce(p_second,m.match_clock_second),coalesce(p_period,m.match_period),'approved',auth.uid(),'REFEREE_LIVE',rs,p_parent_event_id,jsonb_build_object('goalkeeper_player_id',p_goalkeeper_player_id),p_mutation_id)
 on conflict(match_id,mutation_id) where mutation_id is not null do update set updated_at=public.match_events.updated_at returning * into ev;
 perform private.phase5_audit(p_match_id,'PENALTY_EVENT',ev.id,null,to_jsonb(ev),jsonb_build_object('result',rs));
 return to_jsonb(ev);
end$$;

create or replace function public.phase5_delete_official_event(p_event_id text,p_reason text,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.match_events%rowtype; old jsonb; mid text;
begin
 select * into e from public.match_events where id=p_event_id for update; if not found then raise exception 'Event not found'; end if;
 if not private.phase5_can_referee_write(e.match_id) then raise exception 'Referee permission required'; end if;
 if p_reason is null or length(trim(p_reason))<3 then raise exception 'Correction reason is required'; end if;
 if (select official_verified_lock from public.matches where id=e.match_id) then raise exception 'Match is verification locked'; end if;
 old=to_jsonb(e); mid=e.match_id;
 if e.event_type in ('goal','penalty_goal') then delete from public.match_events where source_event_id=e.id and event_type='assist'; end if;
 delete from public.match_events where id=e.id;
 perform private.phase5_recalculate_score(mid);
 -- Participation is rebuilt conservatively by replaying lineup + surviving dismissal/substitution events.
 perform public.phase5_rebuild_participation(mid);
 perform private.rebuild_player_match_records(mid);
 perform private.phase5_audit(mid,'EVENT_DELETED',p_event_id,old,null,jsonb_build_object('reason',p_reason,'mutation_id',p_mutation_id));
 return jsonb_build_object('deleted',true,'event_id',p_event_id,'score',private.phase5_recalculate_score(mid));
end$$;

create or replace function public.phase5_rebuild_participation(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; e record; off_id text; on_id text;
begin
 select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if;
 update public.match_player_participation set state=case when started then 'ACTIVE' else 'AVAILABLE_SUBSTITUTE' end,appearance_confirmed=started,entered_minute=case when started then 0 else null end,entered_second=case when started then 0 else null end,exited_minute=null,exited_second=null,sent_off_minute=null,return_count=0,updated_at=now() where match_id=p_match_id;
 for e in select * from public.match_events where match_id=p_match_id and event_type in ('substitution','red_card','second_yellow_red') and (status is null or lower(status) in ('approved','confirmed','verified','published')) order by minute,event_second,created_at loop
   if e.event_type='substitution' then
    off_id=coalesce(e.metadata->>'player_off_id',e.player_id); on_id=coalesce(e.metadata->>'player_on_id',e.related_player_id);
    update public.match_player_participation set state='SUBSTITUTED_OFF',exited_minute=e.minute,exited_second=e.event_second,updated_at=now() where match_id=p_match_id and (tournament_player_id=off_id or player_id=off_id or lineup_player_id=off_id);
    update public.match_player_participation set state='ACTIVE',appearance_confirmed=true,entered_minute=coalesce(entered_minute,e.minute),entered_second=coalesce(entered_second,e.event_second),updated_at=now() where match_id=p_match_id and (tournament_player_id=on_id or player_id=on_id or lineup_player_id=on_id);
   else
    update public.match_player_participation set state='SENT_OFF',sent_off_minute=e.minute,exited_minute=e.minute,exited_second=e.event_second,updated_at=now() where match_id=p_match_id and (tournament_player_id=e.player_id or player_id=e.player_id or lineup_player_id=e.player_id);
   end if;
 end loop;
 return jsonb_build_object('rebuilt',true,'players',(select count(*) from public.match_player_participation where match_id=p_match_id));
end$$;

create or replace function public.phase5_suspend_match(p_match_id text,p_reason text,p_minute integer default null,p_second integer default null,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 if p_reason is null then raise exception 'Suspension reason required'; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 update public.matches set status='Suspended',suspended_at=now(),suspension_reason=p_reason,match_minute=coalesce(p_minute,match_minute),match_clock_second=coalesce(p_second,match_clock_second),updated_at=now() where id=p_match_id returning * into m;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,status,created_by,source_system,event_outcome,mutation_id) values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,'suspended',m.match_minute,m.match_clock_second,m.match_period,'approved',auth.uid(),'REFEREE_LIVE',p_reason,p_mutation_id) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;
 perform private.phase5_audit(p_match_id,'MATCH_SUSPENDED',null,null,to_jsonb(m),jsonb_build_object('reason',p_reason)); return to_jsonb(m);
end$$;

create or replace function public.phase5_resume_match(p_match_id text,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update; if lower(coalesce(m.status,''))<>'suspended' then raise exception 'Match is not suspended'; end if;
 update public.matches set status='Live',updated_at=now() where id=p_match_id returning * into m;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,status,created_by,source_system,mutation_id) values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,'resumed',m.match_minute,m.match_clock_second,m.match_period,'approved',auth.uid(),'REFEREE_LIVE',p_mutation_id) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;
 perform private.phase5_audit(p_match_id,'MATCH_RESUMED',null,null,to_jsonb(m),'{}'); return to_jsonb(m);
end$$;

create or replace function public.phase5_abandon_match(p_match_id text,p_reason text,p_minute integer default null,p_second integer default null,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype;
begin
 if not (private.phase5_can_referee_write(p_match_id) or private.phase5_can_commissioner_write(p_match_id)) then raise exception 'Authorized official permission required'; end if;
 if p_reason is null then raise exception 'Abandonment reason required'; end if;
 select * into m from public.matches where id=p_match_id for update;
 update public.matches set status='Abandoned',match_period='ABANDONED',abandoned_at=now(),abandonment_reason=p_reason,abandonment_minute=coalesce(p_minute,match_minute),abandonment_period=match_period,score_at_abandonment=jsonb_build_object('home',home_score,'away',away_score),updated_at=now() where id=p_match_id returning * into m;
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,status,created_by,source_system,event_outcome,mutation_id) values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,'abandoned',coalesce(p_minute,m.match_minute),coalesce(p_second,m.match_clock_second),'ABANDONED','approved',auth.uid(),'MATCH_OFFICIAL',p_reason,p_mutation_id) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;
 perform private.phase5_audit(p_match_id,'MATCH_ABANDONED',null,null,to_jsonb(m),jsonb_build_object('reason',p_reason)); return to_jsonb(m);
end$$;

create or replace function public.phase5_mark_full_time(p_match_id text,p_mutation_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; sc jsonb;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 if m.actual_kickoff_at is null then raise exception 'Cannot mark Full Time before kickoff'; end if;
 if upper(coalesce(m.match_period,'')) not in ('SECOND_HALF','EXTRA_TIME_SECOND_HALF','PENALTY_SHOOTOUT') then raise exception 'Current period cannot transition to Full Time'; end if;
 sc=private.phase5_recalculate_score(p_match_id);
 update public.matches set status='Completed',match_period='FULL_TIME',actual_full_time_at=now(),final_score_confirmation_status='PENDING',updated_at=now() where id=p_match_id returning * into m;
 update public.match_lineup_submissions set status='FINALIZED',updated_at=now() where match_id=p_match_id and upper(status)='MATCH_STARTED';
 insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,status,created_by,source_system,mutation_id) values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,'full_time',m.match_minute,m.match_clock_second,'FULL_TIME','approved',auth.uid(),'REFEREE_LIVE',p_mutation_id) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;
 perform private.rebuild_player_match_records(p_match_id);
 perform private.phase5_audit(p_match_id,'FULL_TIME_MARKED',null,null,to_jsonb(m),jsonb_build_object('score',sc)); return to_jsonb(m);
end$$;

create or replace function public.phase5_confirm_final_score(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; sc jsonb;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id for update; if upper(coalesce(m.match_period,''))<>'FULL_TIME' then raise exception 'Match is not at Full Time'; end if;
 sc=private.phase5_recalculate_score(p_match_id);
 update public.matches set final_score_confirmed_at=now(),final_score_confirmed_by=auth.uid(),final_score_confirmation_status='CONFIRMED',updated_at=now() where id=p_match_id returning * into m;
 update public.match_assignments set status='COMPLETED',completed_at=now() where match_id=p_match_id and upper(status)='ACTIVE';
 perform private.phase5_audit(p_match_id,'FINAL_SCORE_CONFIRMED',null,null,to_jsonb(m),jsonb_build_object('score',sc)); return to_jsonb(m);
end$$;

create or replace function public.phase5_upsert_referee_report(p_match_id text,p_payload jsonb,p_submit boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; a public.match_assignments%rowtype; r public.referee_match_reports%rowtype; rid text; summary jsonb; new_status text;
begin
 if not private.phase5_can_referee_write(p_match_id) then raise exception 'Referee permission required'; end if;
 select * into m from public.matches where id=p_match_id;
 select * into a from public.match_assignments where match_id=p_match_id and private.phase5_role_normalize(role)='REFEREE' and (user_id=auth.uid()::text or lower(coalesce(user_email,''))=lower(coalesce(auth.jwt()->>'email',''))) order by assigned_at desc limit 1;
 if not found and not (private.current_user_is_admin() or private.can_manage_tournament(m.tournament_id)) then raise exception 'Referee assignment not found'; end if;
 select * into r from public.referee_match_reports where match_id=p_match_id and (assignment_id=a.id or a.id is null) order by created_at desc limit 1 for update;
 if found and upper(r.status) in ('SUBMITTED','ACCEPTED','LOCKED') and not (upper(r.status)='RETURNED_FOR_CORRECTION') then raise exception 'Report is not editable in current status'; end if;
 select jsonb_build_object(
  'goals',coalesce(jsonb_agg(to_jsonb(e)) filter(where e.event_type in ('goal','penalty_goal','own_goal')),'[]'::jsonb),
  'cards',coalesce(jsonb_agg(to_jsonb(e)) filter(where e.event_type in ('yellow_card','second_yellow_red','red_card')),'[]'::jsonb),
  'substitutions',coalesce(jsonb_agg(to_jsonb(e)) filter(where e.event_type='substitution'),'[]'::jsonb),
  'penalties',coalesce(jsonb_agg(to_jsonb(e)) filter(where e.event_type in ('penalty_awarded','penalty_goal','penalty_miss','penalty_saved')),'[]'::jsonb)
 ) into summary from public.match_events e where e.match_id=p_match_id and (e.status is null or lower(e.status) in ('approved','confirmed','verified','published'));
 new_status=case when p_submit then 'SUBMITTED' else 'DRAFT' end;
 if not found then
  rid=gen_random_uuid()::text;
  insert into public.referee_match_reports(id,match_id,tournament_id,competition_id,referee_profile_id,assignment_id,final_home_score,final_away_score,yellow_cards,red_cards,penalties_awarded,incidents,disciplinary_notes,status,submitted_at,submitted_by,created_by,pitch_condition,weather,attendance,kickoff_delay_minutes,match_interruptions,protest_incident_notes,referee_comments,additional_notes,event_summary,updated_at)
  values(rid,p_match_id,m.tournament_id,m.competition_id,coalesce(a.referee_profile_id,p_payload->>'referee_profile_id',''),a.id,m.home_score,m.away_score,(select count(*) from public.match_events where match_id=p_match_id and event_type='yellow_card'),(select count(*) from public.match_events where match_id=p_match_id and event_type in ('red_card','second_yellow_red')),(select count(*) from public.match_events where match_id=p_match_id and event_type='penalty_awarded'),p_payload->>'incidents',p_payload->>'disciplinary_notes',new_status,case when p_submit then now() else null end,case when p_submit then auth.uid() else null end,auth.uid(),p_payload->>'pitch_condition',p_payload->>'weather',nullif(p_payload->>'attendance','')::int,nullif(p_payload->>'kickoff_delay_minutes','')::int,p_payload->>'match_interruptions',p_payload->>'protest_incident_notes',p_payload->>'referee_comments',p_payload->>'additional_notes',summary,now()) returning * into r;
 else
  update public.referee_match_reports set final_home_score=m.home_score,final_away_score=m.away_score,yellow_cards=(select count(*) from public.match_events where match_id=p_match_id and event_type='yellow_card'),red_cards=(select count(*) from public.match_events where match_id=p_match_id and event_type in ('red_card','second_yellow_red')),penalties_awarded=(select count(*) from public.match_events where match_id=p_match_id and event_type='penalty_awarded'),incidents=coalesce(p_payload->>'incidents',incidents),disciplinary_notes=coalesce(p_payload->>'disciplinary_notes',disciplinary_notes),status=new_status,submitted_at=case when p_submit then now() else submitted_at end,submitted_by=case when p_submit then auth.uid() else submitted_by end,pitch_condition=coalesce(p_payload->>'pitch_condition',pitch_condition),weather=coalesce(p_payload->>'weather',weather),attendance=coalesce(nullif(p_payload->>'attendance','')::int,attendance),kickoff_delay_minutes=coalesce(nullif(p_payload->>'kickoff_delay_minutes','')::int,kickoff_delay_minutes),match_interruptions=coalesce(p_payload->>'match_interruptions',match_interruptions),protest_incident_notes=coalesce(p_payload->>'protest_incident_notes',protest_incident_notes),referee_comments=coalesce(p_payload->>'referee_comments',referee_comments),additional_notes=coalesce(p_payload->>'additional_notes',additional_notes),event_summary=summary,updated_at=now() where id=r.id returning * into r;
 end if;
 perform private.phase5_audit(p_match_id,case when p_submit then 'REFEREE_REPORT_SUBMITTED' else 'REFEREE_REPORT_SAVED' end,null,null,to_jsonb(r),'{}'); return to_jsonb(r);
end$$;

create or replace function public.phase5_add_incident(p_match_id text,p_type text,p_description text,p_severity text default 'NORMAL',p_minute integer default null,p_team_id text default null,p_player_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; i public.match_official_incidents%rowtype;
begin
 if not (private.phase5_can_referee_write(p_match_id) or private.phase5_can_commissioner_write(p_match_id)) then raise exception 'Authorized official permission required'; end if;
 select * into m from public.matches where id=p_match_id;
 insert into public.match_official_incidents(match_id,competition_id,incident_type,minute,period,team_id,player_id,description,severity,created_by)
 values(p_match_id,m.competition_id,p_type,p_minute,m.match_period,p_team_id,p_player_id,p_description,upper(p_severity),auth.uid()) returning * into i;
 perform private.phase5_audit(p_match_id,'INCIDENT_ADDED',null,null,to_jsonb(i),'{}'); return to_jsonb(i);
end$$;

-- Read policies rely on assignment or competition management. Mutation is through SECURITY DEFINER RPCs.
drop policy if exists match_player_participation_read_phase5 on public.match_player_participation;
create policy match_player_participation_read_phase5 on public.match_player_participation for select to authenticated using(private.phase5_can_read_match(match_id));
drop policy if exists match_incidents_read_phase5 on public.match_official_incidents;
create policy match_incidents_read_phase5 on public.match_official_incidents for select to authenticated using(private.phase5_can_read_match(match_id));
drop policy if exists shootout_read_phase5 on public.match_penalty_shootout_attempts;
create policy shootout_read_phase5 on public.match_penalty_shootout_attempts for select to authenticated using(private.phase5_can_read_match(match_id));

-- Locked lineup lookup may be used by any assigned official, but remains the sole player source.
create or replace function public.get_official_locked_lineup(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'match_id',p_match_id,
   'teams',coalesce(jsonb_agg(jsonb_build_object(
     'team_id',s.team_id,'status',s.status,'version',s.current_version,
     'players',(select jsonb_agg(to_jsonb(lp) order by lp.order_index) from public.match_lineup_players lp where lp.lineup_id=s.id::text)
   )),'[]'::jsonb)
 )
 from public.match_lineup_submissions s
 where s.match_id=p_match_id
   and upper(s.status) in('APPROVED','LOCKED','MATCH_STARTED','FINALIZED')
   and (private.phase3_can_review_lineup(p_match_id) or private.phase2_has_match_permission(p_match_id,'lineups.read_approved') or private.phase5_can_read_match(p_match_id));
$$;

-- Existing match operator service is narrowed so analysts cannot mutate canonical official events.
create or replace function private.phase5_can_operate_match(p_match_id text)
returns boolean language sql stable security definer set search_path='' as $$
 select private.phase5_can_referee_write(p_match_id);
$$;

-- Grants: clients call RPCs, table writes remain RLS-protected.
grant execute on function public.get_match_participation_state(text) to authenticated;
grant execute on function public.phase5_get_match_official_context(text) to authenticated;
grant execute on function public.phase5_assign_official(text,text,text,text,text,text,text,text) to authenticated;
grant execute on function public.phase5_respond_assignment(text,text,text) to authenticated;
grant execute on function public.phase5_start_match(text,uuid,text) to authenticated;
grant execute on function public.phase5_change_match_period(text,text,integer,integer,uuid) to authenticated;
grant execute on function public.phase5_record_goal(text,text,text,text,text,integer,integer,text,uuid,text,text) to authenticated;
grant execute on function public.phase5_update_goal_assist(text,text,text) to authenticated;
grant execute on function public.phase5_record_card(text,text,text,text,text,integer,integer,text,uuid) to authenticated;
grant execute on function public.phase5_record_substitution(text,text,text,text,integer,integer,text,uuid) to authenticated;
grant execute on function public.phase5_record_penalty(text,text,text,text,text,integer,integer,text,uuid,text) to authenticated;
grant execute on function public.phase5_delete_official_event(text,text,uuid) to authenticated;
grant execute on function public.phase5_rebuild_participation(text) to authenticated;
grant execute on function public.phase5_suspend_match(text,text,integer,integer,uuid) to authenticated;
grant execute on function public.phase5_resume_match(text,uuid) to authenticated;
grant execute on function public.phase5_abandon_match(text,text,integer,integer,uuid) to authenticated;
grant execute on function public.phase5_mark_full_time(text,uuid) to authenticated;
grant execute on function public.phase5_confirm_final_score(text) to authenticated;
grant execute on function public.phase5_upsert_referee_report(text,jsonb,boolean) to authenticated;
grant execute on function public.phase5_add_incident(text,text,text,text,integer,text,text) to authenticated;

revoke execute on function public.phase5_assign_official(text,text,text,text,text,text,text,text) from anon;
revoke execute on function public.phase5_respond_assignment(text,text,text) from anon;
revoke execute on function public.phase5_start_match(text,uuid,text) from anon;
revoke execute on function public.phase5_change_match_period(text,text,integer,integer,uuid) from anon;
revoke execute on function public.phase5_record_goal(text,text,text,text,text,integer,integer,text,uuid,text,text) from anon;
revoke execute on function public.phase5_record_card(text,text,text,text,text,integer,integer,text,uuid) from anon;
revoke execute on function public.phase5_record_substitution(text,text,text,text,integer,integer,text,uuid) from anon;
revoke execute on function public.phase5_record_penalty(text,text,text,text,text,integer,integer,text,uuid,text) from anon;
revoke execute on function public.phase5_delete_official_event(text,text,uuid) from anon;
revoke execute on function public.phase5_suspend_match(text,text,integer,integer,uuid) from anon;
revoke execute on function public.phase5_resume_match(text,uuid) from anon;
revoke execute on function public.phase5_abandon_match(text,text,integer,integer,uuid) from anon;
revoke execute on function public.phase5_mark_full_time(text,uuid) from anon;
revoke execute on function public.phase5_confirm_final_score(text) from anon;
revoke execute on function public.phase5_upsert_referee_report(text,jsonb,boolean) from anon;
revoke execute on function public.phase5_add_incident(text,text,text,text,integer,text,text) from anon;
