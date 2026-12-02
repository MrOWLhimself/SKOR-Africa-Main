alter table public.game_events
  add column if not exists operational_status text not null default 'scheduled',
  add column if not exists operational_note text,
  add column if not exists actual_start_at timestamptz,
  add column if not exists actual_end_at timestamptz,
  add column if not exists delayed_at timestamptz,
  add column if not exists delay_minutes integer not null default 0;

create table if not exists public.game_operational_alerts (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid references public.game_sports(id) on delete set null,
  event_id uuid references public.game_events(id) on delete cascade,
  venue_id uuid references public.game_venues(id) on delete set null,
  severity text not null default 'info',
  alert_type text not null default 'operations',
  title text not null,
  message text,
  status text not null default 'open',
  created_by uuid default auth.uid(),
  acknowledged_by uuid,
  acknowledged_at timestamptz,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_game_operational_alerts_game_status on public.game_operational_alerts(game_id,status,created_at desc);
create index if not exists idx_game_events_operational on public.game_events(game_id,event_date,operational_status,start_time);

alter table public.game_operational_alerts enable row level security;
drop policy if exists game_operational_alerts_manager_read on public.game_operational_alerts;
create policy game_operational_alerts_manager_read on public.game_operational_alerts for select to authenticated using (private.can_manage_game(game_id));
drop policy if exists game_operational_alerts_manager_write on public.game_operational_alerts;
create policy game_operational_alerts_manager_write on public.game_operational_alerts for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

create or replace function public.set_game_event_operational_status(p_event_id uuid,p_status text,p_note text default null,p_delay_minutes integer default null)
returns public.game_events language plpgsql security definer set search_path=public,private as $$
declare v_event public.game_events; v_now timestamptz:=now(); v_status text:=lower(trim(coalesce(p_status,'')));
begin
 select * into v_event from public.game_events where id=p_event_id;
 if v_event.id is null then raise exception 'Event not found'; end if;
 if not private.can_manage_game(v_event.game_id) then raise exception 'Games management access required'; end if;
 if v_status not in ('scheduled','check_in','ready','live','delayed','paused','completed','cancelled') then raise exception 'Unsupported operational status'; end if;
 update public.game_events set operational_status=v_status,operational_note=coalesce(p_note,operational_note),
 delay_minutes=case when v_status='delayed' then greatest(0,coalesce(p_delay_minutes,delay_minutes,0)) when p_delay_minutes is not null then greatest(0,p_delay_minutes) else delay_minutes end,
 delayed_at=case when v_status='delayed' then coalesce(delayed_at,v_now) else delayed_at end,
 actual_start_at=case when v_status='live' then coalesce(actual_start_at,v_now) else actual_start_at end,
 actual_end_at=case when v_status='completed' then coalesce(actual_end_at,v_now) else actual_end_at end,
 status=case when v_status='live' then 'live' when v_status='completed' then 'completed' when v_status='cancelled' then 'cancelled' else status end,
 updated_at=v_now where id=p_event_id returning * into v_event;
 return v_event;
end $$;
grant execute on function public.set_game_event_operational_status(uuid,text,text,integer) to authenticated;

create or replace function public.gatig_event_day_snapshot(p_game_id uuid,p_day date default current_date)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_result jsonb;
begin
 if not private.can_manage_game(p_game_id) then raise exception 'Games management access required'; end if;
 select jsonb_build_object(
 'day',p_day,
 'total_today',count(*) filter(where e.event_date=p_day),
 'live_now',count(*) filter(where e.event_date=p_day and lower(coalesce(e.operational_status,e.status))='live'),
 'delayed',count(*) filter(where e.event_date=p_day and lower(coalesce(e.operational_status,''))='delayed'),
 'ready',count(*) filter(where e.event_date=p_day and lower(coalesce(e.operational_status,'')) in ('check_in','ready')),
 'completed',count(*) filter(where e.event_date=p_day and lower(coalesce(e.operational_status,e.status))='completed'),
 'pending_results',count(*) filter(where e.event_date=p_day and lower(coalesce(e.status,'')) in ('completed','ended') and coalesce(e.verification_status,'pending')<>'verified'),
 'without_venue',count(*) filter(where e.event_date=p_day and e.venue_id is null),
 'open_alerts',(select count(*) from public.game_operational_alerts a where a.game_id=p_game_id and a.status='open'),
 'critical_alerts',(select count(*) from public.game_operational_alerts a where a.game_id=p_game_id and a.status='open' and a.severity='critical'),
 'recent_medals',(select count(*) from public.game_medals m where m.game_id=p_game_id and (m.awarded_at at time zone 'Africa/Lagos')::date=p_day),
 'official_assignments_today',(select count(*) from public.game_event_official_assignments a join public.game_events x on x.id=a.event_id where a.game_id=p_game_id and x.event_date=p_day)
 ) into v_result from public.game_events e where e.game_id=p_game_id;
 return coalesce(v_result,jsonb_build_object('day',p_day,'total_today',0,'live_now',0,'delayed',0,'ready',0,'completed',0,'pending_results',0,'without_venue',0,'open_alerts',0,'critical_alerts',0,'recent_medals',0,'official_assignments_today',0));
end $$;
grant execute on function public.gatig_event_day_snapshot(uuid,date) to authenticated;
