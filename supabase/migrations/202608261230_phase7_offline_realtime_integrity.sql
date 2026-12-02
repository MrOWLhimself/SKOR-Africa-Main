-- SKOR Africa Phase 7: offline-first analyst synchronization and integrity hardening.

alter table public.match_analysis_events
  add column if not exists client_event_id uuid,
  add column if not exists captured_at timestamptz,
  add column if not exists payload_version integer not null default 1,
  add column if not exists revision integer not null default 1;

update public.match_analysis_events set client_event_id=idempotency_key where client_event_id is null;
update public.match_analysis_events set captured_at=created_at where captured_at is null;
alter table public.match_analysis_events alter column client_event_id set not null;
alter table public.match_analysis_events alter column captured_at set not null;
create unique index if not exists uq_match_analysis_client_event on public.match_analysis_events(match_id,client_event_id);
create index if not exists idx_match_analysis_updated on public.match_analysis_events(match_id,updated_at,id);

alter table public.match_analysis_sessions
  add column if not exists last_sync_at timestamptz,
  add column if not exists pending_count integer not null default 0,
  add column if not exists sync_state text not null default 'ONLINE',
  add column if not exists last_server_event_id uuid,
  add column if not exists heartbeat_at timestamptz;

create table if not exists public.match_analysis_sync_log (
  id uuid primary key default gen_random_uuid(),
  match_id text not null,
  analyst_id uuid not null,
  session_id uuid null,
  batch_id uuid not null,
  event_count integer not null default 0,
  success_count integer not null default 0,
  idempotent_count integer not null default 0,
  validation_failure_count integer not null default 0,
  permission_failure_count integer not null default 0,
  conflict_count integer not null default 0,
  duration_ms integer null,
  created_at timestamptz not null default now()
);
create index if not exists idx_analysis_sync_log_match on public.match_analysis_sync_log(match_id,created_at desc);
alter table public.match_analysis_sync_log enable row level security;

drop policy if exists analysis_sync_log_read on public.match_analysis_sync_log;
create policy analysis_sync_log_read on public.match_analysis_sync_log for select to authenticated
using(private.phase6_can_analyze_match(match_id,false) or private.can_manage_match(match_id));
revoke insert,update,delete on public.match_analysis_sync_log from anon,authenticated;
grant select on public.match_analysis_sync_log to authenticated;

create or replace function private.phase7_assignment_valid_at(p_match_id text,p_captured_at timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
  select private.current_user_is_admin()
    or private.can_manage_tournament((select tournament_id from public.matches where id=p_match_id))
    or exists(
      select 1 from public.match_assignments a
      where a.match_id=p_match_id
        and private.phase5_role_normalize(a.role) in ('MATCH_ANALYST','ASSISTANT_ANALYST')
        and (a.user_id=auth.uid()::text or lower(coalesce(a.user_email,''))=lower(coalesce(auth.jwt()->>'email','')))
        and coalesce(a.assigned_at,a.created_at) <= p_captured_at
        and (a.revoked_at is null or p_captured_at < a.revoked_at)
        and (upper(coalesce(a.status,'')) <> 'REPLACED' or a.revoked_at is null or p_captured_at < a.revoked_at)
    );
$$;

create or replace function private.phase7_validate_event_time(p_match_id text,p_minute int,p_second int,p_period text)
returns void language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; maxm int;
begin
 select * into m from public.matches where id=p_match_id;
 if not found then raise exception 'Match not found'; end if;
 if p_minute<0 or p_second<0 or p_second>59 then raise exception 'Invalid event time'; end if;
 maxm:=coalesce(m.period_duration_minutes,45)*coalesce(m.regulation_periods,2)+60;
 if p_minute>maxm then raise exception 'Event time is outside configured match duration'; end if;
 if upper(coalesce(p_period,'')) not in ('FIRST_HALF','SECOND_HALF','EXTRA_TIME_FIRST_HALF','EXTRA_TIME_SECOND_HALF','PENALTY_SHOOTOUT') then
   raise exception 'Invalid analytical event period';
 end if;
end$$;

create or replace function public.phase7_sync_analysis_events(p_match_id text,p_events jsonb,p_session_id uuid default null,p_batch_id uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 item jsonb; results jsonb:='[]'::jsonb; start_ts timestamptz:=clock_timestamp();
 cid uuid; idem uuid; cap timestamptz; d public.analysis_event_definitions%rowtype; part public.match_player_participation%rowtype; ev public.match_analysis_events%rowtype;
 team text; player text; related text; v_code text; outc text; quals text[]; per text; mn int; sec int; src text; x numeric; y numeric; md jsonb;
 offid text; offcount int; dup boolean; status_code text; detail text;
 n int:=0; ok int:=0; idemhits int:=0; valfails int:=0; permfails int:=0; conflicts int:=0;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if jsonb_typeof(p_events)<>'array' then raise exception 'Events payload must be an array'; end if;
 if jsonb_array_length(p_events)>50 then raise exception 'Maximum sync batch is 50 events'; end if;

 for item in select value from jsonb_array_elements(p_events) loop
   n:=n+1; status_code:='SUCCESS'; detail:=null;
   begin
     cid:=coalesce(nullif(item->>'client_event_id','')::uuid,nullif(item->>'idempotency_key','')::uuid);
     idem:=coalesce(nullif(item->>'idempotency_key','')::uuid,cid);
     if cid is null or idem is null then raise exception 'Stable client event identity is required'; end if;
     select * into ev from public.match_analysis_events where match_id=p_match_id and (idempotency_key=idem or client_event_id=cid) limit 1;
     if found then
       idemhits:=idemhits+1; status_code:='ALREADY_EXISTS';
       results:=results||jsonb_build_array(jsonb_build_object('client_event_id',cid,'idempotency_key',idem,'status',status_code,'server_event',to_jsonb(ev)));
       continue;
     end if;

     cap:=coalesce(nullif(item->>'original_created_at','')::timestamptz,now());
     if not private.phase7_assignment_valid_at(p_match_id,cap) then raise exception 'Analyst assignment was not valid at capture time'; end if;
     team:=item->>'team_id'; player:=item->>'player_id'; related:=nullif(item->>'related_player_id',''); v_code:=upper(item->>'event_type'); outc:=upper(nullif(item->>'outcome',''));
     quals:=coalesce(array(select upper(value) from jsonb_array_elements_text(coalesce(item->'qualifiers','[]'::jsonb))),'{}'::text[]);
     per:=upper(item->>'period'); mn:=(item->>'minute')::int; sec:=coalesce((item->>'second')::int,0); src:=upper(coalesce(item->>'source','ANALYST_LIVE'));
     x:=nullif(item->>'x_coordinate','')::numeric; y:=nullif(item->>'y_coordinate','')::numeric; md:=coalesce(item->'metadata','{}'::jsonb);
     perform private.phase7_validate_event_time(p_match_id,mn,sec,per);
     if x is not null and (x<0 or x>100) or y is not null and (y<0 or y>100) then raise exception 'Invalid pitch coordinate'; end if;
     if (x is null)<>(y is null) then raise exception 'Both pitch coordinates are required together'; end if;
     select * into d from public.analysis_event_definitions aed where aed.sport='FOOTBALL' and aed.code=v_code and aed.active=true;
     if not found then raise exception 'Unknown or inactive analysis event definition'; end if;
     if outc is not null and not (outc=any(d.available_outcomes)) then raise exception 'Invalid outcome for %',d.code; end if;
     if exists(select 1 from unnest(quals) q where not (q=any(d.available_qualifiers))) then raise exception 'Invalid qualifier for %',d.code; end if;
     part:=private.phase6_player_at_time(p_match_id,team,player,mn,sec);
     if related is not null then perform private.phase6_player_at_time(p_match_id,team,related,mn,sec); end if;

     -- Historical/offline events are judged by participation at event time, not current player/match state.
     select exists(select 1 from public.match_analysis_events x1 where x1.match_id=p_match_id and x1.player_id=player and x1.event_type=d.code and coalesce(x1.outcome,'')=coalesce(outc,'') and x1.minute=mn and x1.second=sec and x1.deleted_at is null and x1.created_at>now()-interval '4 seconds') into dup;
     offid:=null; offcount:=0;
     if d.code='SHOT' and outc='GOAL' then
       select count(*),min(id) into offcount,offid from public.match_events
       where match_id=p_match_id and team_id=team and player_id=player and event_type in ('goal','penalty_goal') and abs(coalesce(minute,0)-mn)<=1 and status in ('approved','confirmed','verified','published');
     end if;
     insert into public.match_analysis_events(match_id,competition_id,tournament_id,team_id,player_id,tournament_player_id,event_definition_id,event_type,event_category,outcome,qualifiers,period,minute,second,related_player_id,official_match_event_id,official_link_status,x_coordinate,y_coordinate,source,analyst_id,idempotency_key,client_event_id,captured_at,payload_version,duplicate_suspected,metadata,created_by)
     select p_match_id,m.competition_id,m.tournament_id,team,player,part.tournament_player_id,d.id,d.code,d.category,outc,quals,per,mn,sec,related,
       case when offcount=1 then offid else null end,
       case when d.code='SHOT' and outc='GOAL' then case when offcount=1 then 'LINKED' when offcount=0 then 'UNLINKED_OFFICIAL_EVENT' else 'AMBIGUOUS' end else 'NOT_APPLICABLE' end,
       x,y,src,auth.uid(),idem,cid,cap,coalesce((item->>'payload_version')::int,1),dup,md,auth.uid()
     from public.matches m where m.id=p_match_id returning * into ev;
     insert into public.match_analysis_event_audit(analysis_event_id,match_id,actor_id,action,after_value,reason)
     values(ev.id,p_match_id,auth.uid(),'CREATED',to_jsonb(ev),'Phase 7 sync');
     ok:=ok+1;
     results:=results||jsonb_build_array(jsonb_build_object('client_event_id',cid,'idempotency_key',idem,'status','SUCCESS','server_event',to_jsonb(ev)));
   exception when others then
     detail:=sqlerrm;
     if detail ilike '%assignment%' or detail ilike '%permission%' or detail ilike '%authentication%' then status_code:='PERMISSION_DENIED'; permfails:=permfails+1;
     elsif detail ilike '%conflict%' then status_code:='CONFLICT'; conflicts:=conflicts+1;
     else status_code:='VALIDATION_FAILED'; valfails:=valfails+1; end if;
     results:=results||jsonb_build_array(jsonb_build_object('client_event_id',coalesce(cid,null),'idempotency_key',coalesce(idem,null),'status',status_code,'error',detail));
   end;
 end loop;

 insert into public.match_analysis_sync_log(match_id,analyst_id,session_id,batch_id,event_count,success_count,idempotent_count,validation_failure_count,permission_failure_count,conflict_count,duration_ms)
 values(p_match_id,auth.uid(),p_session_id,p_batch_id,n,ok,idemhits,valfails,permfails,conflicts,greatest(0,(extract(epoch from (clock_timestamp()-start_ts))*1000)::int));
 update public.match_analysis_sessions set last_activity_at=now(),last_sync_at=now(),heartbeat_at=now(),sync_state=case when valfails+permfails+conflicts>0 then 'SYNC_ISSUE' else 'ONLINE' end,last_server_event_id=(select id from public.match_analysis_events where match_id=p_match_id order by created_at desc limit 1)
 where id=p_session_id and analyst_id=auth.uid();
 return jsonb_build_object('batch_id',p_batch_id,'results',results,'success_count',ok,'already_exists_count',idemhits,'failure_count',valfails+permfails+conflicts,'duration_ms',greatest(0,(extract(epoch from (clock_timestamp()-start_ts))*1000)::int),'server_sync_at',now());
end$$;

create or replace function public.phase7_analysis_heartbeat(p_session_id uuid,p_pending_count int default 0,p_sync_state text default 'ONLINE')
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.match_analysis_sessions%rowtype;
begin
 update public.match_analysis_sessions set last_activity_at=now(),heartbeat_at=now(),pending_count=greatest(coalesce(p_pending_count,0),0),sync_state=upper(coalesce(p_sync_state,'ONLINE'))
 where id=p_session_id and analyst_id=auth.uid() and ended_at is null returning * into s;
 if not found then raise exception 'Active analysis session not found'; end if;
 return to_jsonb(s);
end$$;

create or replace function public.phase7_reconcile_analysis(p_match_id text,p_since timestamptz default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase6_can_analyze_match(p_match_id,false) or private.can_manage_match(p_match_id) then jsonb_build_object(
  'server_sync_at',now(),
  'match',(select to_jsonb(m) from public.matches m where m.id=p_match_id),
  'participation',coalesce((select jsonb_agg(to_jsonb(p)) from public.match_player_participation p where p.match_id=p_match_id),'[]'::jsonb),
  'assignment',(select to_jsonb(a) from public.match_assignments a where a.match_id=p_match_id and private.phase5_role_normalize(a.role) in ('MATCH_ANALYST','ASSISTANT_ANALYST') and (a.user_id=auth.uid()::text or lower(coalesce(a.user_email,''))=lower(coalesce(auth.jwt()->>'email',''))) order by a.assigned_at desc limit 1),
  'definitions_version',(select max(updated_at) from public.analysis_event_definitions where sport='FOOTBALL'),
  'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.updated_at,e.id) from public.match_analysis_events e where e.match_id=p_match_id and (p_since is null or e.updated_at>=p_since)),'[]'::jsonb)
 ) else null end;
$$;

create or replace function public.phase7_sync_diagnostics(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase6_can_analyze_match(p_match_id,false) or private.can_manage_match(p_match_id) then jsonb_build_object(
 'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'analyst_id',s.analyst_id,'device_id',s.device_id,'status',s.status,'last_activity_at',s.last_activity_at,'heartbeat_at',s.heartbeat_at,'last_sync_at',s.last_sync_at,'pending_count',s.pending_count,'sync_state',s.sync_state,'last_server_event_id',s.last_server_event_id)) from public.match_analysis_sessions s where s.match_id=p_match_id),'[]'::jsonb),
 'event_count',(select count(*) from public.match_analysis_events where match_id=p_match_id and deleted_at is null),
 'last_server_event_at',(select max(created_at) from public.match_analysis_events where match_id=p_match_id and deleted_at is null),
 'last_sync_batch',(select to_jsonb(l) from public.match_analysis_sync_log l where l.match_id=p_match_id order by created_at desc limit 1)
 ) else null end;
$$;

revoke execute on function public.phase7_sync_analysis_events(text,jsonb,uuid,uuid) from public,anon;
revoke execute on function public.phase7_analysis_heartbeat(uuid,int,text) from public,anon;
revoke execute on function public.phase7_reconcile_analysis(text,timestamptz) from public,anon;
revoke execute on function public.phase7_sync_diagnostics(text) from public,anon;
grant execute on function public.phase7_sync_analysis_events(text,jsonb,uuid,uuid) to authenticated;
grant execute on function public.phase7_analysis_heartbeat(uuid,int,text) to authenticated;
grant execute on function public.phase7_reconcile_analysis(text,timestamptz) to authenticated;
grant execute on function public.phase7_sync_diagnostics(text) to authenticated;
