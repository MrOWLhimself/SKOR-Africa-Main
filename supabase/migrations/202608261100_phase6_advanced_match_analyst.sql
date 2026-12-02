-- SKOR Africa Phase 6: Advanced Match Analyst Console and raw analytical event capture.
-- Official events remain in public.match_events. Analytical actions live separately.

create table if not exists public.analysis_event_definitions (
  id uuid primary key default gen_random_uuid(),
  sport text not null default 'FOOTBALL',
  category text not null,
  code text not null,
  name text not null,
  description text,
  available_outcomes text[] not null default '{}',
  available_qualifiers text[] not null default '{}',
  requires_player boolean not null default true,
  requires_related_player boolean not null default false,
  supports_pitch_location boolean not null default true,
  supports_official_event_link boolean not null default false,
  quick_action_default boolean not null default false,
  quick_label text,
  default_outcome text,
  active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(sport,code)
);

create table if not exists public.match_analysis_sessions (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  analyst_id uuid not null,
  assignment_id text references public.match_assignments(id) on delete set null,
  status text not null default 'READY' check(status in ('READY','LIVE','PAUSED','FULL_TIME_REVIEW_PENDING','ENDED')),
  input_mode text not null default 'PLAYER_ACTION' check(input_mode in ('PLAYER_ACTION','ACTION_PLAYER')),
  device_id text,
  opened_at timestamptz not null default now(),
  started_at timestamptz,
  last_activity_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists idx_analysis_sessions_match on public.match_analysis_sessions(match_id,status,last_activity_at desc);

create table if not exists public.match_analysis_events (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  competition_id text,
  tournament_id text,
  team_id text not null,
  player_id text not null,
  tournament_player_id text,
  event_definition_id uuid not null references public.analysis_event_definitions(id),
  event_type text not null,
  event_category text not null,
  outcome text,
  qualifiers text[] not null default '{}',
  period text not null,
  minute integer not null,
  second integer not null default 0,
  related_player_id text,
  related_event_id uuid references public.match_analysis_events(id) on delete set null,
  official_match_event_id text references public.match_events(id) on delete set null,
  official_link_status text not null default 'NOT_APPLICABLE' check(official_link_status in ('NOT_APPLICABLE','LINKED','UNLINKED_OFFICIAL_EVENT','AMBIGUOUS')),
  x_coordinate numeric,
  y_coordinate numeric,
  source text not null default 'ANALYST_LIVE' check(source in ('ANALYST_LIVE','ANALYST_MANUAL','IMPORT','ORGANIZER_CORRECTION','SYSTEM_LINKED')),
  analyst_id uuid not null,
  idempotency_key uuid not null,
  duplicate_suspected boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_by uuid not null,
  updated_by uuid,
  deleted_by uuid,
  unique(match_id,idempotency_key)
);
create index if not exists idx_analysis_events_match_created on public.match_analysis_events(match_id,created_at desc) where deleted_at is null;
create index if not exists idx_analysis_events_match_player on public.match_analysis_events(match_id,player_id,created_at desc) where deleted_at is null;
create index if not exists idx_analysis_events_match_team on public.match_analysis_events(match_id,team_id,created_at desc) where deleted_at is null;
create index if not exists idx_analysis_events_match_type on public.match_analysis_events(match_id,event_type,created_at desc) where deleted_at is null;
create index if not exists idx_analysis_events_analyst on public.match_analysis_events(analyst_id,created_at desc);
create index if not exists idx_analysis_events_unlinked_goal on public.match_analysis_events(match_id,minute,second) where deleted_at is null and official_link_status in ('UNLINKED_OFFICIAL_EVENT','AMBIGUOUS');

create table if not exists public.match_analysis_event_audit (
  id bigserial primary key,
  analysis_event_id uuid,
  match_id text not null,
  actor_id uuid not null,
  action text not null check(action in ('CREATED','UPDATED','DELETED','RESTORED','OFFICIAL_LINK_CHANGED')),
  before_value jsonb,
  after_value jsonb,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists idx_analysis_audit_event on public.match_analysis_event_audit(analysis_event_id,created_at desc);
create index if not exists idx_analysis_audit_match on public.match_analysis_event_audit(match_id,created_at desc);

alter table public.analysis_event_definitions enable row level security;
alter table public.match_analysis_sessions enable row level security;
alter table public.match_analysis_events enable row level security;
alter table public.match_analysis_event_audit enable row level security;

insert into public.analysis_event_definitions(category,code,name,available_outcomes,available_qualifiers,supports_official_event_link,quick_action_default,quick_label,default_outcome,sort_order)
values
('PASSING','PASS','Pass',array['COMPLETED','INCOMPLETE','INTERCEPTED','OUT_OF_PLAY'],array['SHORT','LONG','FORWARD','BACKWARD','LATERAL','PROGRESSIVE','KEY_PASS','THROUGH_BALL','FINAL_THIRD','INTO_PENALTY_AREA','CROSS_FIELD','SWITCH_OF_PLAY','ASSIST','PRE_ASSIST'],true,true,'PASS +','COMPLETED',10),
('BALL_PROGRESSION','CARRY','Carry','{}',array['FINAL_THIRD','PENALTY_AREA'],false,false,null,null,20),
('BALL_PROGRESSION','PROGRESSIVE_CARRY','Progressive Carry','{}',array['FINAL_THIRD','PENALTY_AREA'],false,false,null,null,21),
('BALL_PROGRESSION','DRIBBLE','Dribble',array['SUCCESSFUL','UNSUCCESSFUL'],array['PLAYER_BEATEN','FINAL_THIRD','PENALTY_AREA'],false,true,'DRIBBLE +','SUCCESSFUL',22),
('ATTACK','SHOT','Shot',array['GOAL','SAVED','BLOCKED','OFF_TARGET','WOODWORK'],array['LEFT_FOOT','RIGHT_FOOT','HEADER','OTHER','OPEN_PLAY','FREE_KICK','PENALTY','BIG_CHANCE'],true,true,'SHOT',null,30),
('ATTACK','CROSS','Cross',array['COMPLETED','INCOMPLETE','BLOCKED'],array['OPEN_PLAY','CORNER','FREE_KICK'],false,true,'CROSS',null,31),
('ATTACK','CHANCE_CREATED','Chance Created','{}','{}',false,false,null,null,32),
('ATTACK','TOUCH_IN_BOX','Touch In Box','{}','{}',false,false,null,null,33),
('ATTACK','OFFSIDE','Offside','{}','{}',false,false,null,null,34),
('ATTACK','FOUL_WON','Foul Won','{}','{}',false,false,null,null,35),
('ATTACK','PENALTY_WON','Penalty Won','{}','{}',true,false,null,null,36),
('DUELS','GROUND_DUEL','Ground Duel',array['WON','LOST'],'{}',false,true,'GROUND DUEL +','WON',40),
('DUELS','AERIAL_DUEL','Aerial Duel',array['WON','LOST'],'{}',false,true,'AERIAL +','WON',41),
('DUELS','OFFENSIVE_DUEL','Offensive Duel',array['WON','LOST'],'{}',false,false,null,null,42),
('DUELS','DEFENSIVE_DUEL','Defensive Duel',array['WON','LOST'],'{}',false,false,null,null,43),
('DUELS','FIFTY_FIFTY','50/50',array['WON','LOST'],'{}',false,false,null,null,44),
('DEFENCE','TACKLE','Tackle',array['WON','LOST'],'{}',false,true,'TACKLE +','WON',50),
('DEFENCE','INTERCEPTION','Interception','{}','{}',false,true,'INTERCEPTION',null,51),
('DEFENCE','CLEARANCE','Clearance','{}','{}',false,false,null,null,52),
('DEFENCE','BLOCK','Block','{}','{}',false,false,null,null,53),
('DEFENCE','RECOVERY','Recovery','{}','{}',false,true,'RECOVERY',null,54),
('DEFENCE','PRESSURE','Pressure',array['SUCCESSFUL','UNSUCCESSFUL'],'{}',false,true,'PRESSURE',null,55),
('DEFENCE','BALL_WON','Ball Won','{}','{}',false,false,null,null,56),
('DEFENCE','LAST_MAN_ACTION','Last Man Action','{}','{}',false,false,null,null,57),
('DEFENCE','BLOCKED_CROSS','Blocked Cross','{}','{}',false,false,null,null,58),
('DEFENCE','BLOCKED_SHOT','Blocked Shot','{}','{}',false,false,null,null,59),
('ERRORS','ERROR','Error','{}',array['NORMAL','DANGEROUS','LEADING_TO_SHOT','LEADING_TO_GOAL'],false,true,'ERROR',null,60),
('ERRORS','POSSESSION_LOSS','Possession Loss','{}',array['OWN_HALF','FINAL_THIRD','UNDER_PRESSURE','UNFORCED'],false,false,null,null,61),
('GOALKEEPING','SAVE','Save','{}',array['NORMAL','DIVING','REFLEX','ONE_ON_ONE','PENALTY'],false,false,null,null,70),
('GOALKEEPING','CATCH','Catch','{}','{}',false,false,null,null,71),
('GOALKEEPING','PUNCH','Punch','{}','{}',false,false,null,null,72),
('GOALKEEPING','HIGH_CLAIM','High Claim','{}','{}',false,false,null,null,73),
('GOALKEEPING','CROSS_CLAIM','Cross Claim','{}','{}',false,false,null,null,74),
('GOALKEEPING','ONE_ON_ONE','One on One','{}','{}',false,false,null,null,75),
('GOALKEEPING','PENALTY_FACED','Penalty Faced','{}','{}',true,false,null,null,76),
('GOALKEEPING','DISTRIBUTION','Distribution',array['SUCCESSFUL','UNSUCCESSFUL'],array['THROW','SHORT_PASS','LONG_PASS','GOAL_KICK'],false,false,null,null,77),
('GOALKEEPING','SWEEPER_ACTION','Sweeper Action','{}','{}',false,false,null,null,78)
on conflict(sport,code) do update set category=excluded.category,name=excluded.name,available_outcomes=excluded.available_outcomes,available_qualifiers=excluded.available_qualifiers,supports_official_event_link=excluded.supports_official_event_link,quick_action_default=excluded.quick_action_default,quick_label=excluded.quick_label,default_outcome=excluded.default_outcome,sort_order=excluded.sort_order,active=true,updated_at=now();

create or replace function private.phase6_can_analyze_match(p_match_id text,p_write boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select private.current_user_is_admin()
    or private.can_manage_tournament((select tournament_id from public.matches where id=p_match_id))
    or private.phase5_user_has_assignment(p_match_id,array['MATCH_ANALYST','ASSISTANT_ANALYST'],p_write);
$$;

create or replace function private.phase6_match_allows_live_capture(p_match_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select lower(coalesce(status,''))='live'
     and upper(coalesce(match_period,'')) not in ('PRE_MATCH','HALF_TIME','EXTRA_TIME_BREAK','PENALTY_SHOOTOUT','FULL_TIME','SUSPENDED','ABANDONED')
  from public.matches where id=p_match_id;
$$;

create or replace function private.phase6_player_at_time(p_match_id text,p_team_id text,p_player_id text,p_minute integer,p_second integer)
returns public.match_player_participation language plpgsql stable security definer set search_path='' as $$
declare p public.match_player_participation%rowtype; evt int:=coalesce(p_minute,0)*60+coalesce(p_second,0); enter_t int; exit_t int;
begin
 select * into p from public.match_player_participation
 where match_id=p_match_id and team_id=p_team_id and (tournament_player_id=p_player_id or player_id=p_player_id or lineup_player_id=p_player_id)
 limit 1;
 if not found then raise exception 'Player is not in the official locked lineup for this team'; end if;
 enter_t:=coalesce(p.entered_minute,case when p.started then 0 else null end)*60+coalesce(p.entered_second,0);
 if enter_t is null or evt<enter_t then raise exception 'Player was not participating at this match time'; end if;
 if p.exited_minute is not null then exit_t:=p.exited_minute*60+coalesce(p.exited_second,0); if evt>exit_t then raise exception 'Player was no longer participating at this match time'; end if; end if;
 return p;
end$$;

create or replace function public.phase6_start_analysis_session(p_match_id text,p_input_mode text default 'PLAYER_ACTION',p_device_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.match_assignments%rowtype; s public.match_analysis_sessions%rowtype; md text:=upper(coalesce(p_input_mode,'PLAYER_ACTION'));
begin
 if not private.phase6_can_analyze_match(p_match_id,true) then raise exception 'Active Match Analyst assignment required'; end if;
 if md not in ('PLAYER_ACTION','ACTION_PLAYER') then raise exception 'Invalid input mode'; end if;
 select * into a from public.match_assignments where match_id=p_match_id and private.phase5_role_normalize(role) in ('MATCH_ANALYST','ASSISTANT_ANALYST') and upper(status) in ('ACCEPTED','ACTIVE') and (user_id=auth.uid()::text or lower(coalesce(user_email,''))=lower(coalesce(auth.jwt()->>'email',''))) order by assigned_at desc limit 1;
 update public.match_analysis_sessions set status='ENDED',ended_at=now() where match_id=p_match_id and analyst_id=auth.uid() and status in ('READY','LIVE','PAUSED');
 insert into public.match_analysis_sessions(match_id,analyst_id,assignment_id,status,input_mode,device_id,started_at) values(p_match_id,auth.uid(),a.id,case when private.phase6_match_allows_live_capture(p_match_id) then 'LIVE' else 'READY' end,md,p_device_id,case when private.phase6_match_allows_live_capture(p_match_id) then now() else null end) returning * into s;
 return to_jsonb(s);
end$$;

create or replace function public.phase6_get_active_players(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase6_can_analyze_match(p_match_id,false) or private.phase5_can_read_match(p_match_id) then
 jsonb_build_object('match_id',p_match_id,'players',coalesce((select jsonb_agg(to_jsonb(p) order by p.team_id,p.jersey_number) from public.match_player_participation p where p.match_id=p_match_id),'[]'::jsonb)) else null end;
$$;

create or replace function public.phase6_record_analysis_event(
 p_match_id text,p_team_id text,p_player_id text,p_event_code text,p_outcome text default null,p_qualifiers text[] default '{}',
 p_related_player_id text default null,p_minute integer default null,p_second integer default null,p_period text default null,
 p_x numeric default null,p_y numeric default null,p_idempotency_key uuid default gen_random_uuid(),p_metadata jsonb default '{}'::jsonb,p_source text default 'ANALYST_LIVE')
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; d public.analysis_event_definitions%rowtype; p public.match_player_participation%rowtype; ev public.match_analysis_events%rowtype; mn int; sc int; pr text; q text; offid text; offcount int; dup boolean:=false;
begin
 if not private.phase6_can_analyze_match(p_match_id,true) then raise exception 'Active Match Analyst assignment required'; end if;
 select * into ev from public.match_analysis_events where match_id=p_match_id and idempotency_key=p_idempotency_key; if found then return to_jsonb(ev); end if;
 select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if;
 mn:=coalesce(p_minute,m.match_minute); sc:=coalesce(p_second,m.match_clock_second); pr:=upper(coalesce(p_period,m.match_period));
 if upper(coalesce(p_source,'ANALYST_LIVE'))='ANALYST_LIVE' and not private.phase6_match_allows_live_capture(p_match_id) then raise exception 'Live analytical capture is not allowed in the current match state'; end if;
 if mn<0 or sc<0 or sc>59 then raise exception 'Invalid event time'; end if;
 if p_x is not null and (p_x<0 or p_x>100) then raise exception 'Invalid X coordinate'; end if; if p_y is not null and (p_y<0 or p_y>100) then raise exception 'Invalid Y coordinate'; end if;
 select * into d from public.analysis_event_definitions where sport='FOOTBALL' and code=upper(p_event_code) and active=true; if not found then raise exception 'Unknown or inactive analysis event definition'; end if;
 if p_outcome is not null and not (upper(p_outcome)=any(d.available_outcomes)) then raise exception 'Invalid outcome for %',d.code; end if;
 foreach q in array coalesce(p_qualifiers,'{}') loop if not (upper(q)=any(d.available_qualifiers)) then raise exception 'Invalid qualifier % for %',q,d.code; end if; end loop;
 p:=private.phase6_player_at_time(p_match_id,p_team_id,p_player_id,mn,sc);
 if p_related_player_id is not null then perform private.phase6_player_at_time(p_match_id,p_team_id,p_related_player_id,mn,sc); end if;
 if upper(coalesce(p_source,'ANALYST_LIVE'))='ANALYST_LIVE' and p.state<>'ACTIVE' then raise exception 'Player is no longer active'; end if;
 if p_x is null and p_y is not null or p_x is not null and p_y is null then raise exception 'Both pitch coordinates are required together'; end if;
 select exists(select 1 from public.match_analysis_events x where x.match_id=p_match_id and x.player_id=p_player_id and x.event_type=d.code and coalesce(x.outcome,'')=coalesce(upper(p_outcome),'') and x.minute=mn and x.second=sc and x.deleted_at is null and x.created_at>now()-interval '4 seconds') into dup;
 if d.code='SHOT' and upper(coalesce(p_outcome,''))='GOAL' then
   select count(*),min(id) into offcount,offid from public.match_events where match_id=p_match_id and team_id=p_team_id and player_id=p_player_id and event_type in ('goal','penalty_goal') and abs(coalesce(minute,0)-mn)<=1 and status in ('approved','confirmed','verified','published');
 end if;
 insert into public.match_analysis_events(match_id,competition_id,tournament_id,team_id,player_id,tournament_player_id,event_definition_id,event_type,event_category,outcome,qualifiers,period,minute,second,related_player_id,official_match_event_id,official_link_status,x_coordinate,y_coordinate,source,analyst_id,idempotency_key,duplicate_suspected,metadata,created_by)
 values(p_match_id,m.competition_id,m.tournament_id,p_team_id,p_player_id,p.tournament_player_id,d.id,d.code,d.category,upper(p_outcome),array(select upper(x) from unnest(coalesce(p_qualifiers,'{}')) x),pr,mn,sc,p_related_player_id,case when offcount=1 then offid else null end,case when d.supports_official_event_link and d.code='SHOT' and upper(coalesce(p_outcome,''))='GOAL' then case when offcount=1 then 'LINKED' when offcount>1 then 'AMBIGUOUS' else 'UNLINKED_OFFICIAL_EVENT' end else 'NOT_APPLICABLE' end,p_x,p_y,upper(coalesce(p_source,'ANALYST_LIVE')),auth.uid(),p_idempotency_key,dup,coalesce(p_metadata,'{}'::jsonb),auth.uid()) returning * into ev;
 insert into public.match_analysis_event_audit(analysis_event_id,match_id,actor_id,action,after_value) values(ev.id,p_match_id,auth.uid(),'CREATED',to_jsonb(ev));
 update public.match_analysis_sessions set last_activity_at=now(),status=case when private.phase6_match_allows_live_capture(p_match_id) then 'LIVE' when upper(m.match_period)='FULL_TIME' then 'FULL_TIME_REVIEW_PENDING' else 'PAUSED' end where match_id=p_match_id and analyst_id=auth.uid() and status<>'ENDED';
 return to_jsonb(ev);
end$$;

create or replace function public.phase6_update_analysis_event(p_event_id uuid,p_patch jsonb,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ev public.match_analysis_events%rowtype; old jsonb; d public.analysis_event_definitions%rowtype; np public.match_player_participation%rowtype; nplayer text; nteam text; nout text; nmin int; nsec int; nperiod text;
begin
 select * into ev from public.match_analysis_events where id=p_event_id for update; if not found or ev.deleted_at is not null then raise exception 'Analysis event not found'; end if;
 if not (private.current_user_is_admin() or private.can_manage_tournament((select tournament_id from public.matches where id=ev.match_id)) or (private.phase6_can_analyze_match(ev.match_id,true) and ev.analyst_id=auth.uid())) then raise exception 'You cannot edit this analysis event'; end if;
 old:=to_jsonb(ev); nplayer=coalesce(p_patch->>'player_id',ev.player_id); nteam=coalesce(p_patch->>'team_id',ev.team_id); nout=upper(coalesce(p_patch->>'outcome',ev.outcome)); nmin=coalesce((p_patch->>'minute')::int,ev.minute); nsec=coalesce((p_patch->>'second')::int,ev.second); nperiod=upper(coalesce(p_patch->>'period',ev.period));
 select * into d from public.analysis_event_definitions where id=ev.event_definition_id and active=true; if nout is not null and not (nout=any(d.available_outcomes)) then raise exception 'Invalid outcome for %',d.code; end if;
 np:=private.phase6_player_at_time(ev.match_id,nteam,nplayer,nmin,nsec);
 update public.match_analysis_events set team_id=nteam,player_id=nplayer,tournament_player_id=np.tournament_player_id,outcome=nout,minute=nmin,second=nsec,period=nperiod,related_player_id=coalesce(p_patch->>'related_player_id',related_player_id),x_coordinate=coalesce((p_patch->>'x_coordinate')::numeric,x_coordinate),y_coordinate=coalesce((p_patch->>'y_coordinate')::numeric,y_coordinate),metadata=metadata||coalesce(p_patch->'metadata','{}'::jsonb),updated_at=now(),updated_by=auth.uid() where id=p_event_id returning * into ev;
 insert into public.match_analysis_event_audit(analysis_event_id,match_id,actor_id,action,before_value,after_value,reason) values(ev.id,ev.match_id,auth.uid(),'UPDATED',old,to_jsonb(ev),p_reason); return to_jsonb(ev);
end$$;

create or replace function public.phase6_delete_analysis_event(p_event_id uuid,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ev public.match_analysis_events%rowtype; old jsonb;
begin
 select * into ev from public.match_analysis_events where id=p_event_id for update; if not found or ev.deleted_at is not null then raise exception 'Analysis event not found'; end if;
 if not (private.current_user_is_admin() or private.can_manage_tournament((select tournament_id from public.matches where id=ev.match_id)) or (private.phase6_can_analyze_match(ev.match_id,true) and ev.analyst_id=auth.uid())) then raise exception 'You cannot delete this analysis event'; end if;
 old:=to_jsonb(ev); update public.match_analysis_events set deleted_at=now(),deleted_by=auth.uid(),updated_at=now(),updated_by=auth.uid() where id=p_event_id returning * into ev;
 insert into public.match_analysis_event_audit(analysis_event_id,match_id,actor_id,action,before_value,after_value,reason) values(ev.id,ev.match_id,auth.uid(),'DELETED',old,to_jsonb(ev),p_reason); return to_jsonb(ev);
end$$;

create or replace function public.phase6_link_analysis_official_event(p_analysis_event_id uuid,p_official_event_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.match_analysis_events%rowtype; o public.match_events%rowtype; old jsonb;
begin
 select * into a from public.match_analysis_events where id=p_analysis_event_id for update; if not found then raise exception 'Analysis event not found'; end if;
 if not private.phase6_can_analyze_match(a.match_id,true) and not private.current_user_is_admin() then raise exception 'Analyst permission required'; end if;
 select * into o from public.match_events where id=p_official_event_id and match_id=a.match_id; if not found then raise exception 'Official event does not belong to this match'; end if;
 old:=to_jsonb(a); update public.match_analysis_events set official_match_event_id=o.id,official_link_status='LINKED',updated_at=now(),updated_by=auth.uid() where id=a.id returning * into a;
 insert into public.match_analysis_event_audit(analysis_event_id,match_id,actor_id,action,before_value,after_value) values(a.id,a.match_id,auth.uid(),'OFFICIAL_LINK_CHANGED',old,to_jsonb(a)); return to_jsonb(a);
end$$;

create or replace function public.phase6_get_recent_analysis_events(p_match_id text,p_limit integer default 80,p_before timestamptz default null)
returns setof public.match_analysis_events language sql stable security definer set search_path='' as $$
 select e.* from public.match_analysis_events e where e.match_id=p_match_id and e.deleted_at is null and (p_before is null or e.created_at<p_before) and private.phase6_can_analyze_match(p_match_id,false) order by e.created_at desc limit least(greatest(coalesce(p_limit,80),1),200);
$$;

create or replace function public.phase6_analysis_diagnostics(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase6_can_analyze_match(p_match_id,false) or private.can_manage_match(p_match_id) then jsonb_build_object(
 'assigned',private.phase6_can_analyze_match(p_match_id,false),'match',(select jsonb_build_object('status',status,'period',match_period,'minute',match_minute,'second',match_clock_second) from public.matches where id=p_match_id),
 'events',(select count(*) from public.match_analysis_events where match_id=p_match_id and deleted_at is null),
 'deleted',(select count(*) from public.match_analysis_events where match_id=p_match_id and deleted_at is not null),
 'unlinked_goal_shots',(select count(*) from public.match_analysis_events where match_id=p_match_id and deleted_at is null and official_link_status in ('UNLINKED_OFFICIAL_EVENT','AMBIGUOUS')),
 'last_event_at',(select max(created_at) from public.match_analysis_events where match_id=p_match_id and deleted_at is null)) else null end;
$$;

-- RLS: raw analytical data is private to assigned analysts, competition managers and admins.
drop policy if exists analysis_definitions_authenticated_read on public.analysis_event_definitions;
create policy analysis_definitions_authenticated_read on public.analysis_event_definitions for select to authenticated using(active=true);
drop policy if exists analysis_sessions_read on public.match_analysis_sessions;
create policy analysis_sessions_read on public.match_analysis_sessions for select to authenticated using(private.phase6_can_analyze_match(match_id,false) or private.can_manage_match(match_id));
drop policy if exists analysis_events_read on public.match_analysis_events;
create policy analysis_events_read on public.match_analysis_events for select to authenticated using(private.phase6_can_analyze_match(match_id,false) or private.can_manage_match(match_id));
drop policy if exists analysis_audit_read on public.match_analysis_event_audit;
create policy analysis_audit_read on public.match_analysis_event_audit for select to authenticated using(private.phase6_can_analyze_match(match_id,false) or private.can_manage_match(match_id));

revoke insert,update,delete on public.match_analysis_events from anon,authenticated;
revoke insert,update,delete on public.match_analysis_sessions from anon,authenticated;
revoke insert,update,delete on public.match_analysis_event_audit from anon,authenticated;
grant select on public.analysis_event_definitions,public.match_analysis_sessions,public.match_analysis_events,public.match_analysis_event_audit to authenticated;
grant execute on function public.phase6_start_analysis_session(text,text,text) to authenticated;
grant execute on function public.phase6_get_active_players(text) to authenticated;
grant execute on function public.phase6_record_analysis_event(text,text,text,text,text,text[],text,integer,integer,text,numeric,numeric,uuid,jsonb,text) to authenticated;
grant execute on function public.phase6_update_analysis_event(uuid,jsonb,text) to authenticated;
grant execute on function public.phase6_delete_analysis_event(uuid,text) to authenticated;
grant execute on function public.phase6_link_analysis_official_event(uuid,text) to authenticated;
grant execute on function public.phase6_get_recent_analysis_events(text,integer,timestamptz) to authenticated;
grant execute on function public.phase6_analysis_diagnostics(text) to authenticated;
revoke execute on function public.phase6_start_analysis_session(text,text,text) from anon;
revoke execute on function public.phase6_get_active_players(text) from anon;
revoke execute on function public.phase6_record_analysis_event(text,text,text,text,text,text[],text,integer,integer,text,numeric,numeric,uuid,jsonb,text) from anon;
revoke execute on function public.phase6_update_analysis_event(uuid,jsonb,text) from anon;
revoke execute on function public.phase6_delete_analysis_event(uuid,text) from anon;
revoke execute on function public.phase6_link_analysis_official_event(uuid,text) from anon;
revoke execute on function public.phase6_get_recent_analysis_events(text,integer,timestamptz) from anon;
revoke execute on function public.phase6_analysis_diagnostics(text) from anon;

-- Realtime for analyst console. Safe because RLS controls raw event visibility.
do $$ begin
  alter publication supabase_realtime add table public.match_analysis_events;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.match_analysis_sessions;
exception when duplicate_object then null; end $$;
