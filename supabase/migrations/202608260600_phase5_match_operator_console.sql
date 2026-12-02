-- SKOR Africa Phase 5: Match Operator Console
-- Uses Phase 3 locked lineups as the canonical player source and public.match_events as the canonical event store.

create table if not exists public.match_operator_sessions (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  operator_user_id uuid not null,
  mode text not null default 'SIMPLE' check (mode in ('SIMPLE','ADVANCED')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE','ENDED')),
  device_id text,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_match_operator_sessions_match on public.match_operator_sessions(match_id, status, started_at desc);
create index if not exists idx_match_operator_sessions_user on public.match_operator_sessions(operator_user_id, status, started_at desc);

create table if not exists public.match_operator_action_log (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  session_id uuid references public.match_operator_sessions(id) on delete set null,
  actor_id uuid not null,
  action text not null,
  event_id text,
  before_value jsonb,
  after_value jsonb,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_match_operator_action_log_match on public.match_operator_action_log(match_id, created_at desc);

alter table public.match_operator_sessions enable row level security;
alter table public.match_operator_action_log enable row level security;

create or replace function private.phase5_can_operate_match(p_match_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.can_manage_match(p_match_id)
    or exists (
      select 1
      from public.match_assignments a
      where a.match_id = p_match_id
        and lower(coalesce(a.status,'active')) = 'active'
        and lower(coalesce(a.role,'')) in ('referee','centre_referee','match_operator','operator','data_operator','analyst')
        and (
          a.user_id = auth.uid()::text
          or lower(coalesce(a.user_email,'')) = lower(coalesce(auth.jwt()->>'email',''))
        )
    );
$$;

create policy match_operator_sessions_read on public.match_operator_sessions
for select to authenticated using (private.phase5_can_operate_match(match_id));

create policy match_operator_action_log_read on public.match_operator_action_log
for select to authenticated using (private.phase5_can_operate_match(match_id));

create or replace function public.start_match_operator_session(
  p_match_id text,
  p_mode text default 'SIMPLE',
  p_device_id text default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  m public.matches%rowtype;
  s public.match_operator_sessions%rowtype;
  normalized_mode text := upper(coalesce(p_mode,'SIMPLE'));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase5_can_operate_match(p_match_id) then raise exception 'You cannot operate this match'; end if;
  if normalized_mode not in ('SIMPLE','ADVANCED') then raise exception 'Unsupported operator mode'; end if;

  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;

  update public.match_operator_sessions
     set status='ENDED', ended_at=coalesce(ended_at,now()), last_seen_at=now()
   where match_id=p_match_id and operator_user_id=auth.uid() and status='ACTIVE';

  insert into public.match_operator_sessions(match_id,tournament_id,competition_id,operator_user_id,mode,device_id)
  values(m.id,m.tournament_id,m.competition_id,auth.uid(),normalized_mode,p_device_id)
  returning * into s;

  insert into public.match_operator_action_log(match_id,session_id,actor_id,action,after_value)
  values(m.id,s.id,auth.uid(),'SESSION_STARTED',to_jsonb(s));

  return to_jsonb(s);
end$$;

create or replace function public.touch_match_operator_session(p_session_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.match_operator_sessions%rowtype;
begin
  select * into s from public.match_operator_sessions where id=p_session_id;
  if not found then raise exception 'Operator session not found'; end if;
  if s.operator_user_id<>auth.uid() and not private.phase5_can_operate_match(s.match_id) then raise exception 'Forbidden'; end if;
  update public.match_operator_sessions set last_seen_at=now() where id=s.id returning * into s;
  return to_jsonb(s);
end$$;

create or replace function public.end_match_operator_session(p_session_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.match_operator_sessions%rowtype;
begin
  select * into s from public.match_operator_sessions where id=p_session_id for update;
  if not found then raise exception 'Operator session not found'; end if;
  if s.operator_user_id<>auth.uid() and not private.phase5_can_operate_match(s.match_id) then raise exception 'Forbidden'; end if;
  update public.match_operator_sessions set status='ENDED',ended_at=now(),last_seen_at=now() where id=s.id returning * into s;
  insert into public.match_operator_action_log(match_id,session_id,actor_id,action,before_value,after_value)
  values(s.match_id,s.id,auth.uid(),'SESSION_ENDED',to_jsonb(s),to_jsonb(s));
  return to_jsonb(s);
end$$;

create or replace function public.operator_set_match_clock(
  p_match_id text,
  p_session_id uuid,
  p_status text,
  p_period text,
  p_minute integer,
  p_second integer default 0
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare oldm public.matches%rowtype; newm public.matches%rowtype; st text:=upper(coalesce(p_status,''));
begin
  if not private.phase5_can_operate_match(p_match_id) then raise exception 'You cannot operate this match'; end if;
  if p_minute<0 or p_minute>150 or p_second<0 or p_second>59 then raise exception 'Invalid match clock'; end if;
  if st not in ('SCHEDULED','PENDING','LIVE','COMPLETED') then raise exception 'Unsupported match status'; end if;
  select * into oldm from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;

  update public.matches set
    status=case st when 'SCHEDULED' then 'Scheduled' when 'PENDING' then 'Pending' when 'LIVE' then 'Live' else 'Completed' end,
    match_period=p_period,
    match_minute=p_minute,
    locked=case when st='LIVE' then false when st='COMPLETED' then false else locked end,
    updated_at=now()
  where id=p_match_id returning * into newm;

  if st='LIVE' then
    update public.match_lineup_submissions set status='MATCH_STARTED',updated_at=now()
    where match_id=p_match_id and status='LOCKED';
  elsif st='COMPLETED' then
    update public.match_lineup_submissions set status='FINALIZED',updated_at=now()
    where match_id=p_match_id and status='MATCH_STARTED';
  end if;

  update public.match_operator_sessions set last_seen_at=now() where id=p_session_id and match_id=p_match_id;
  insert into public.match_operator_action_log(match_id,session_id,actor_id,action,before_value,after_value,details)
  values(p_match_id,p_session_id,auth.uid(),'CLOCK_UPDATED',to_jsonb(oldm),to_jsonb(newm),jsonb_build_object('second',p_second));
  return to_jsonb(newm);
end$$;

create or replace function public.operator_record_match_event(
  p_match_id text,
  p_session_id uuid,
  p_team_id text,
  p_player_id text,
  p_related_player_id text,
  p_event_type text,
  p_minute integer,
  p_second integer default 0,
  p_period text default null,
  p_outcome text default null,
  p_value numeric default null,
  p_position_x numeric default null,
  p_position_y numeric default null,
  p_metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  m public.matches%rowtype;
  ev public.match_events%rowtype;
  p_name text;
  rp_name text;
  et text:=lower(trim(coalesce(p_event_type,'')));
  player_allowed boolean:=false;
  related_allowed boolean:=false;
  score_home integer;
  score_away integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase5_can_operate_match(p_match_id) then raise exception 'You cannot operate this match'; end if;
  if p_minute<0 or p_minute>150 or p_second<0 or p_second>59 then raise exception 'Invalid event time'; end if;
  if p_position_x is not null and (p_position_x<0 or p_position_x>100) then raise exception 'Invalid pitch X coordinate'; end if;
  if p_position_y is not null and (p_position_y<0 or p_position_y>100) then raise exception 'Invalid pitch Y coordinate'; end if;
  if et not in (
    'goal','penalty_goal','own_goal','penalty_miss','assist','yellow_card','red_card','second_yellow_red',
    'substitution','sub_on','sub_off','foul','foul_won','corner','injury','offside','var_review',
    'goalkeeper_save','penalty_saved','shot','shot_on_target','shot_off_target','shot_blocked','big_chance_created','big_chance_missed',
    'pass_completed','pass_failed','key_pass','progressive_pass','through_ball','long_pass_completed','cross_completed',
    'dribble_completed','dribble_failed','carry','progressive_carry','ball_loss','recovery','tackle_won','tackle_lost',
    'interception','clearance','block','duel_won','duel_lost','aerial_duel_won','aerial_duel_lost','touch_in_box','incident'
  ) then raise exception 'Unsupported event type'; end if;

  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if coalesce(m.locked,false) then raise exception 'Match is locked'; end if;
  if p_team_id is not null and p_team_id not in (m.home_team_id,m.away_team_id) then raise exception 'Team is not part of this match'; end if;

  if p_player_id is not null and length(trim(p_player_id))>0 then
    select exists(
      select 1 from public.match_lineup_submissions s
      join public.match_lineup_players lp on lp.lineup_id=s.id::text
      where s.match_id=p_match_id and s.status in ('LOCKED','MATCH_STARTED','FINALIZED')
        and lp.team_id=p_team_id
        and (lp.tournament_player_id=p_player_id or lp.player_id=p_player_id or lp.id=p_player_id)
    ) into player_allowed;
    if not player_allowed then raise exception 'Player is not in the official locked lineup'; end if;
    select coalesce(lp.display_name,tp.display_name,'Unknown') into p_name
    from public.match_lineup_submissions s
    join public.match_lineup_players lp on lp.lineup_id=s.id::text
    left join public.tournament_players tp on tp.id=lp.tournament_player_id
    where s.match_id=p_match_id and s.status in ('LOCKED','MATCH_STARTED','FINALIZED') and lp.team_id=p_team_id
      and (lp.tournament_player_id=p_player_id or lp.player_id=p_player_id or lp.id=p_player_id)
    limit 1;
  end if;

  if p_related_player_id is not null and length(trim(p_related_player_id))>0 then
    select exists(
      select 1 from public.match_lineup_submissions s
      join public.match_lineup_players lp on lp.lineup_id=s.id::text
      where s.match_id=p_match_id and s.status in ('LOCKED','MATCH_STARTED','FINALIZED')
        and (lp.tournament_player_id=p_related_player_id or lp.player_id=p_related_player_id or lp.id=p_related_player_id)
    ) into related_allowed;
    if not related_allowed then raise exception 'Related player is not in the official locked lineup'; end if;
    select coalesce(lp.display_name,tp.display_name,'Unknown') into rp_name
    from public.match_lineup_submissions s
    join public.match_lineup_players lp on lp.lineup_id=s.id::text
    left join public.tournament_players tp on tp.id=lp.tournament_player_id
    where s.match_id=p_match_id and s.status in ('LOCKED','MATCH_STARTED','FINALIZED')
      and (lp.tournament_player_id=p_related_player_id or lp.player_id=p_related_player_id or lp.id=p_related_player_id)
    limit 1;
  end if;

  insert into public.match_events(
    match_id,tournament_id,season_id,competition_id,team_id,player_id,player_name,event_type,minute,
    related_player_id,related_player_name,status,created_by,event_second,period,source_system,event_outcome,event_value,
    position_x,position_y,metadata
  ) values(
    m.id,m.tournament_id,m.season_id,m.competition_id,p_team_id,p_player_id,p_name,et,p_minute,
    p_related_player_id,rp_name,'approved',auth.uid(),p_second,coalesce(p_period,m.match_period),'SKOR_OPERATOR_V1',p_outcome,p_value,
    p_position_x,p_position_y,coalesce(p_metadata,'{}'::jsonb)||jsonb_build_object('operator_session_id',p_session_id)
  ) returning * into ev;

  score_home:=coalesce(m.home_score,0); score_away:=coalesce(m.away_score,0);
  if et in ('goal','penalty_goal') then
    if p_team_id=m.home_team_id then score_home:=score_home+1; elsif p_team_id=m.away_team_id then score_away:=score_away+1; end if;
  elsif et='own_goal' then
    if p_team_id=m.home_team_id then score_away:=score_away+1; elsif p_team_id=m.away_team_id then score_home:=score_home+1; end if;
  end if;
  if score_home<>coalesce(m.home_score,0) or score_away<>coalesce(m.away_score,0) then
    update public.matches set home_score=score_home,away_score=score_away,updated_at=now() where id=m.id;
  end if;

  update public.match_operator_sessions set last_seen_at=now() where id=p_session_id and match_id=p_match_id;
  insert into public.match_operator_action_log(match_id,session_id,actor_id,action,event_id,after_value)
  values(p_match_id,p_session_id,auth.uid(),'EVENT_RECORDED',ev.id,to_jsonb(ev));
  return to_jsonb(ev);
end$$;

create or replace function public.operator_undo_match_event(p_event_id text,p_session_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ev public.match_events%rowtype; m public.matches%rowtype; hs integer; ascore integer;
begin
  select * into ev from public.match_events where id=p_event_id for update;
  if not found then raise exception 'Match event not found'; end if;
  if not private.phase5_can_operate_match(ev.match_id) then raise exception 'You cannot operate this match'; end if;
  select * into m from public.matches where id=ev.match_id for update;
  if coalesce(m.locked,false) then raise exception 'Match is locked'; end if;
  hs:=coalesce(m.home_score,0); ascore:=coalesce(m.away_score,0);
  if ev.event_type in ('goal','penalty_goal') then
    if ev.team_id=m.home_team_id then hs:=greatest(0,hs-1); elsif ev.team_id=m.away_team_id then ascore:=greatest(0,ascore-1); end if;
  elsif ev.event_type='own_goal' then
    if ev.team_id=m.home_team_id then ascore:=greatest(0,ascore-1); elsif ev.team_id=m.away_team_id then hs:=greatest(0,hs-1); end if;
  end if;
  delete from public.match_events where id=ev.id;
  update public.matches set home_score=hs,away_score=ascore,updated_at=now() where id=m.id;
  insert into public.match_operator_action_log(match_id,session_id,actor_id,action,event_id,before_value)
  values(ev.match_id,p_session_id,auth.uid(),'EVENT_UNDONE',ev.id,to_jsonb(ev));
  return jsonb_build_object('success',true,'event',to_jsonb(ev),'home_score',hs,'away_score',ascore);
end$$;

revoke all on function public.start_match_operator_session(text,text,text), public.touch_match_operator_session(uuid), public.end_match_operator_session(uuid), public.operator_set_match_clock(text,uuid,text,text,integer,integer), public.operator_record_match_event(text,uuid,text,text,text,text,integer,integer,text,text,numeric,numeric,numeric,jsonb), public.operator_undo_match_event(text,uuid) from public,anon;
grant execute on function public.start_match_operator_session(text,text,text), public.touch_match_operator_session(uuid), public.end_match_operator_session(uuid), public.operator_set_match_clock(text,uuid,text,text,integer,integer), public.operator_record_match_event(text,uuid,text,text,text,text,integer,integer,text,text,numeric,numeric,numeric,jsonb), public.operator_undo_match_event(text,uuid) to authenticated;
