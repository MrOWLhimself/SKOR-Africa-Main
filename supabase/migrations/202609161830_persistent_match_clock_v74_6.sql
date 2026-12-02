alter table public.matches
  add column if not exists match_clock_anchor_at timestamptz,
  add column if not exists match_clock_running boolean not null default false;

comment on column public.matches.match_clock_anchor_at is
  'Server timestamp from which the current match clock segment is calculated.';
comment on column public.matches.match_clock_running is
  'True while the authoritative match clock is advancing.';

create or replace function private.sync_match_clock_anchor_v1()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  normalized_status text := upper(trim(coalesce(new.status, '')));
  normalized_period text := upper(replace(replace(trim(coalesce(new.match_period, '')), ' ', '_'), '-', '_'));
  is_paused_period boolean;
begin
  is_paused_period := normalized_period in (
    'PRE_MATCH','HALF_TIME','HALFTIME','EXTRA_TIME_BREAK','PENALTY_SHOOTOUT',
    'PENALTIES','FULL_TIME','FULLTIME','ABANDONED','SUSPENDED'
  );

  if normalized_status not in ('LIVE','IN_PROGRESS') or is_paused_period then
    new.match_clock_running := false;
    new.match_clock_anchor_at := null;
    return new;
  end if;

  if tg_op = 'INSERT'
     or old.actual_kickoff_at is distinct from new.actual_kickoff_at
     or old.status is distinct from new.status
     or old.match_period is distinct from new.match_period
     or old.match_minute is distinct from new.match_minute
     or old.match_clock_second is distinct from new.match_clock_second then
    new.match_clock_running := true;
    new.match_clock_anchor_at := clock_timestamp();
  end if;

  return new;
end;
$$;

drop trigger if exists sync_match_clock_anchor_v1 on public.matches;
create trigger sync_match_clock_anchor_v1
before insert or update of status, match_period, match_minute, match_clock_second, actual_kickoff_at
on public.matches
for each row execute function private.sync_match_clock_anchor_v1();

-- Start any match that was already live from its currently stored clock value.
-- This avoids incorrectly replaying all time since its historical kickoff.
update public.matches
set match_clock_running = true,
    match_clock_anchor_at = clock_timestamp()
where upper(trim(coalesce(status, ''))) in ('LIVE','IN PROGRESS','IN_PROGRESS')
  and upper(replace(replace(trim(coalesce(match_period, '')), ' ', '_'), '-', '_')) not in (
    'HALF_TIME','HALFTIME','EXTRA_TIME_BREAK','PENALTY_SHOOTOUT','PENALTIES',
    'FULL_TIME','FULLTIME','ABANDONED','SUSPENDED'
  );

create or replace function public.operator_set_match_clock_v2(
  p_match_id text,
  p_session_id uuid,
  p_status text,
  p_period text,
  p_minute integer,
  p_second integer default 0,
  p_running boolean default true
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  oldm public.matches%rowtype;
  newm public.matches%rowtype;
  st text := upper(coalesce(p_status,''));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase5_can_operate_match(p_match_id) then raise exception 'You cannot operate this match'; end if;
  if not exists (
    select 1 from public.match_operator_sessions
    where id=p_session_id and match_id=p_match_id and operator_user_id=auth.uid() and status='ACTIVE'
  ) then raise exception 'Active operator session required'; end if;
  if p_minute<0 or p_minute>180 or p_second<0 or p_second>59 then raise exception 'Invalid match clock'; end if;
  if st not in ('SCHEDULED','PENDING','LIVE','COMPLETED') then raise exception 'Unsupported match status'; end if;

  select * into oldm from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;

  update public.matches set
    status=case st when 'SCHEDULED' then 'Scheduled' when 'PENDING' then 'Pending' when 'LIVE' then 'Live' else 'Completed' end,
    match_period=p_period,
    match_minute=p_minute,
    match_clock_second=p_second,
    actual_kickoff_at=case when st='LIVE' then coalesce(actual_kickoff_at,clock_timestamp()) else actual_kickoff_at end,
    match_clock_running=case when st='LIVE' then coalesce(p_running,true) else false end,
    match_clock_anchor_at=case when st='LIVE' and coalesce(p_running,true) then clock_timestamp() else null end,
    locked=case when st in ('LIVE','COMPLETED') then false else locked end,
    updated_at=now()
  where id=p_match_id returning * into newm;

  -- The generic trigger starts live clocks after a clock edit. Restore an explicit pause.
  if st='LIVE' and not coalesce(p_running,true) then
    update public.matches
    set match_clock_running=false, match_clock_anchor_at=null
    where id=p_match_id returning * into newm;
  end if;

  if st='LIVE' then
    update public.match_lineup_submissions set status='MATCH_STARTED',updated_at=now()
    where match_id=p_match_id and status='LOCKED';
  elsif st='COMPLETED' then
    update public.match_lineup_submissions set status='FINALIZED',updated_at=now()
    where match_id=p_match_id and status='MATCH_STARTED';
  end if;

  update public.match_operator_sessions set last_seen_at=now() where id=p_session_id and match_id=p_match_id;
  insert into public.match_operator_action_log(match_id,session_id,actor_id,action,before_value,after_value,details)
  values(p_match_id,p_session_id,auth.uid(),'CLOCK_UPDATED',to_jsonb(oldm),to_jsonb(newm),
    jsonb_build_object('second',p_second,'running',coalesce(p_running,true)));
  return to_jsonb(newm);
end
$$;

revoke all on function public.operator_set_match_clock_v2(text,uuid,text,text,integer,integer,boolean) from public,anon;
grant execute on function public.operator_set_match_clock_v2(text,uuid,text,text,integer,integer,boolean) to authenticated;

