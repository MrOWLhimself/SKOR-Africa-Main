-- SKOR Africa Phase 12: spatial intelligence foundation.
-- Extends match_analysis_events. No duplicate analytical ledger is introduced.

alter table public.analysis_event_definitions
  add column if not exists location_mode text not null default 'OPTIONAL',
  add column if not exists supports_end_location boolean not null default false,
  add column if not exists supports_receiver boolean not null default false,
  add column if not exists spatial_config_version integer not null default 1;

alter table public.analysis_event_definitions drop constraint if exists analysis_event_definitions_location_mode_check;
alter table public.analysis_event_definitions add constraint analysis_event_definitions_location_mode_check
  check (location_mode in ('NONE','OPTIONAL','RECOMMENDED','REQUIRED'));

update public.analysis_event_definitions set
 location_mode = case code
   when 'SHOT' then 'REQUIRED'
   when 'SAVE' then 'RECOMMENDED'
   when 'INTERCEPTION' then 'RECOMMENDED'
   when 'RECOVERY' then 'RECOMMENDED'
   when 'TACKLE' then 'OPTIONAL'
   when 'PRESSURE' then 'OPTIONAL'
   when 'CLEARANCE' then 'OPTIONAL'
   when 'BLOCK' then 'OPTIONAL'
   when 'BLOCKED_SHOT' then 'OPTIONAL'
   when 'BLOCKED_CROSS' then 'OPTIONAL'
   when 'PASS' then 'OPTIONAL'
   when 'CARRY' then 'OPTIONAL'
   when 'PROGRESSIVE_CARRY' then 'OPTIONAL'
   when 'DRIBBLE' then 'OPTIONAL'
   when 'CROSS' then 'OPTIONAL'
   when 'DISTRIBUTION' then 'OPTIONAL'
   else 'OPTIONAL' end,
 supports_end_location = code in ('PASS','CARRY','PROGRESSIVE_CARRY','CROSS','DISTRIBUTION'),
 supports_receiver = code='PASS',
 updated_at=now()
where sport='FOOTBALL';

alter table public.match_analysis_events
  add column if not exists end_x_coordinate numeric(5,2),
  add column if not exists end_y_coordinate numeric(5,2),
  add column if not exists receiver_player_id text,
  add column if not exists spatial_zone text,
  add column if not exists possession_id uuid,
  add column if not exists spatial_calculation_version integer not null default 1;

alter table public.match_analysis_events drop constraint if exists match_analysis_events_x_bounds;
alter table public.match_analysis_events drop constraint if exists match_analysis_events_y_bounds;
alter table public.match_analysis_events drop constraint if exists match_analysis_events_end_x_bounds;
alter table public.match_analysis_events drop constraint if exists match_analysis_events_end_y_bounds;
alter table public.match_analysis_events add constraint match_analysis_events_x_bounds check (x_coordinate is null or (x_coordinate between 0 and 100));
alter table public.match_analysis_events add constraint match_analysis_events_y_bounds check (y_coordinate is null or (y_coordinate between 0 and 100));
alter table public.match_analysis_events add constraint match_analysis_events_end_x_bounds check (end_x_coordinate is null or (end_x_coordinate between 0 and 100));
alter table public.match_analysis_events add constraint match_analysis_events_end_y_bounds check (end_y_coordinate is null or (end_y_coordinate between 0 and 100));

create index if not exists idx_analysis_events_match_spatial on public.match_analysis_events(match_id,event_type) where deleted_at is null and x_coordinate is not null;
create index if not exists idx_analysis_events_match_receiver on public.match_analysis_events(match_id,receiver_player_id) where deleted_at is null and receiver_player_id is not null;

create or replace function private.phase12_zone(p_x numeric,p_y numeric)
returns text language sql immutable set search_path='' as $$
 select case
   when p_x is null or p_y is null then null
   when p_x >= 94 and p_y between 36 and 64 then 'SIX_YARD_BOX'
   when p_x >= 84 and p_y between 21 and 79 then 'PENALTY_AREA'
   when p_x > 66.66 then 'FINAL_THIRD'
   when p_x >= 33.33 then 'MIDDLE_THIRD'
   else 'DEFENSIVE_THIRD'
 end;
$$;

create or replace function private.phase12_apply_spatial_fields()
returns trigger language plpgsql set search_path='' as $$
declare d public.analysis_event_definitions%rowtype; sx numeric; sy numeric; ex numeric; ey numeric; recv text;
begin
 select * into d from public.analysis_event_definitions where id=new.event_definition_id;
 sx:=new.x_coordinate; sy:=new.y_coordinate;
 ex:=coalesce(new.end_x_coordinate,nullif(new.metadata->>'end_x_coordinate','')::numeric);
 ey:=coalesce(new.end_y_coordinate,nullif(new.metadata->>'end_y_coordinate','')::numeric);
 recv:=coalesce(new.receiver_player_id,nullif(new.metadata->>'receiver_player_id',''));
 if (sx is null) <> (sy is null) then raise exception 'Both pitch origin coordinates are required together'; end if;
 if (ex is null) <> (ey is null) then raise exception 'Both pitch destination coordinates are required together'; end if;
 if sx is not null and (sx<0 or sx>100 or sy<0 or sy>100) then raise exception 'Pitch origin coordinates must be between 0 and 100'; end if;
 if ex is not null and (ex<0 or ex>100 or ey<0 or ey>100) then raise exception 'Pitch destination coordinates must be between 0 and 100'; end if;
 if d.location_mode='REQUIRED' and sx is null then raise exception 'Pitch location is required for %',d.code; end if;
 if ex is not null and not d.supports_end_location then raise exception 'Destination location is not supported for %',d.code; end if;
 if recv is not null and not d.supports_receiver then raise exception 'Receiver is not supported for %',d.code; end if;
 if recv is not null then
   if recv=new.player_id then raise exception 'Pass receiver cannot be the same player'; end if;
   perform private.phase6_player_at_time(new.match_id,new.team_id,recv,new.minute,new.second);
 end if;
 new.end_x_coordinate:=ex; new.end_y_coordinate:=ey; new.receiver_player_id:=recv;
 new.spatial_zone:=private.phase12_zone(sx,sy);
 new.metadata:=coalesce(new.metadata,'{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
   'end_x_coordinate',ex,'end_y_coordinate',ey,'receiver_player_id',recv,
   'spatial_zone',private.phase12_zone(sx,sy),'spatial_calculation_version',1));
 return new;
end$$;

drop trigger if exists trg_phase12_spatial_fields on public.match_analysis_events;
create trigger trg_phase12_spatial_fields before insert or update of x_coordinate,y_coordinate,end_x_coordinate,end_y_coordinate,receiver_player_id,metadata,event_definition_id
on public.match_analysis_events for each row execute function private.phase12_apply_spatial_fields();

create table if not exists public.player_match_spatial_stats (
 match_id text not null references public.matches(id) on delete cascade,
 player_id text not null,
 team_id text not null,
 spatial_coverage numeric(5,2),
 average_x numeric(6,2), average_y numeric(6,2),
 actions_defensive_third integer not null default 0,
 actions_middle_third integer not null default 0,
 actions_final_third integer not null default 0,
 passes_into_final_third integer not null default 0,
 passes_into_box integer not null default 0,
 progressive_passes_spatial integer not null default 0,
 progressive_carries_spatial integer not null default 0,
 heatmap_grid jsonb not null default '[]'::jsonb,
 calculation_version integer not null default 1,
 source_event_count integer not null default 0,
 last_calculated_at timestamptz not null default now(),
 primary key(match_id,player_id)
);

create table if not exists public.team_match_spatial_stats (
 match_id text not null references public.matches(id) on delete cascade,
 team_id text not null,
 spatial_coverage numeric(5,2),
 average_x numeric(6,2), average_y numeric(6,2),
 actions_defensive_third integer not null default 0,
 actions_middle_third integer not null default 0,
 actions_final_third integer not null default 0,
 passes_into_final_third integer not null default 0,
 passes_into_box integer not null default 0,
 heatmap_grid jsonb not null default '[]'::jsonb,
 calculation_version integer not null default 1,
 source_event_count integer not null default 0,
 last_calculated_at timestamptz not null default now(),
 primary key(match_id,team_id)
);

alter table public.player_match_spatial_stats enable row level security;
alter table public.team_match_spatial_stats enable row level security;
revoke all on public.player_match_spatial_stats, public.team_match_spatial_stats from anon,public;
grant select on public.player_match_spatial_stats, public.team_match_spatial_stats to authenticated;

drop policy if exists phase12_player_spatial_read on public.player_match_spatial_stats;
create policy phase12_player_spatial_read on public.player_match_spatial_stats for select to authenticated using(private.phase6_can_analyze_match(match_id,false) or private.can_manage_match(match_id));
drop policy if exists phase12_team_spatial_read on public.team_match_spatial_stats;
create policy phase12_team_spatial_read on public.team_match_spatial_stats for select to authenticated using(private.phase6_can_analyze_match(match_id,false) or private.can_manage_match(match_id));

create or replace function private.phase12_heat_grid(p_match_id text,p_player_id text default null,p_team_id text default null)
returns jsonb language sql stable set search_path='' as $$
 with pts as (
   select floor(x_coordinate/8.333333)::int gx, floor(y_coordinate/12.5)::int gy, count(*)::int n
   from public.match_analysis_events
   where match_id=p_match_id and deleted_at is null and x_coordinate is not null and y_coordinate is not null
     and (p_player_id is null or player_id=p_player_id) and (p_team_id is null or team_id=p_team_id)
   group by 1,2
 ) select coalesce(jsonb_agg(jsonb_build_object('x',least(gx,11),'y',least(gy,7),'count',n) order by gx,gy),'[]'::jsonb) from pts;
$$;

create or replace function private.phase12_recalculate_spatial_match(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r record; total int; located int; pcount int:=0; tcount int:=0;
begin
 if not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_analyze_match(p_match_id,false)) then raise exception 'Spatial statistics permission required'; end if;
 delete from public.player_match_spatial_stats where match_id=p_match_id;
 delete from public.team_match_spatial_stats where match_id=p_match_id;
 for r in select distinct player_id,team_id from public.match_analysis_events where match_id=p_match_id and deleted_at is null loop
   select count(*),count(*) filter(where x_coordinate is not null and y_coordinate is not null) into total,located from public.match_analysis_events where match_id=p_match_id and deleted_at is null and player_id=r.player_id;
   insert into public.player_match_spatial_stats(match_id,player_id,team_id,spatial_coverage,average_x,average_y,actions_defensive_third,actions_middle_third,actions_final_third,passes_into_final_third,passes_into_box,progressive_passes_spatial,progressive_carries_spatial,heatmap_grid,source_event_count)
   select p_match_id,r.player_id,r.team_id,case when total=0 then null else round(located*100.0/total,2) end,round(avg(x_coordinate),2),round(avg(y_coordinate),2),
     count(*) filter(where x_coordinate<33.33),count(*) filter(where x_coordinate>=33.33 and x_coordinate<=66.66),count(*) filter(where x_coordinate>66.66),
     count(*) filter(where event_type='PASS' and x_coordinate<=66.66 and end_x_coordinate>66.66),
     count(*) filter(where event_type in ('PASS','CARRY','PROGRESSIVE_CARRY') and not (x_coordinate>=84 and y_coordinate between 21 and 79) and end_x_coordinate>=84 and end_y_coordinate between 21 and 79),
     count(*) filter(where event_type='PASS' and end_x_coordinate is not null and end_x_coordinate-x_coordinate>=15),
     count(*) filter(where event_type in ('CARRY','PROGRESSIVE_CARRY') and end_x_coordinate is not null and end_x_coordinate-x_coordinate>=15),
     private.phase12_heat_grid(p_match_id,r.player_id,null),located
   from public.match_analysis_events where match_id=p_match_id and deleted_at is null and player_id=r.player_id;
   pcount:=pcount+1;
 end loop;
 for r in select distinct team_id from public.match_analysis_events where match_id=p_match_id and deleted_at is null loop
   select count(*),count(*) filter(where x_coordinate is not null and y_coordinate is not null) into total,located from public.match_analysis_events where match_id=p_match_id and deleted_at is null and team_id=r.team_id;
   insert into public.team_match_spatial_stats(match_id,team_id,spatial_coverage,average_x,average_y,actions_defensive_third,actions_middle_third,actions_final_third,passes_into_final_third,passes_into_box,heatmap_grid,source_event_count)
   select p_match_id,r.team_id,case when total=0 then null else round(located*100.0/total,2) end,round(avg(x_coordinate),2),round(avg(y_coordinate),2),
     count(*) filter(where x_coordinate<33.33),count(*) filter(where x_coordinate>=33.33 and x_coordinate<=66.66),count(*) filter(where x_coordinate>66.66),
     count(*) filter(where event_type='PASS' and x_coordinate<=66.66 and end_x_coordinate>66.66),
     count(*) filter(where event_type in ('PASS','CARRY','PROGRESSIVE_CARRY') and not (x_coordinate>=84 and y_coordinate between 21 and 79) and end_x_coordinate>=84 and end_y_coordinate between 21 and 79),
     private.phase12_heat_grid(p_match_id,null,r.team_id),located
   from public.match_analysis_events where match_id=p_match_id and deleted_at is null and team_id=r.team_id;
   tcount:=tcount+1;
 end loop;
 return jsonb_build_object('match_id',p_match_id,'player_rows',pcount,'team_rows',tcount,'calculation_version',1,'calculated_at',now());
end$$;

create or replace function public.phase12_recalculate_spatial_match(p_match_id text)
returns jsonb language sql security definer set search_path='' as $$ select private.phase12_recalculate_spatial_match(p_match_id); $$;

create or replace function public.phase12_get_spatial_diagnostics(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase6_can_analyze_match(p_match_id,false) or private.can_manage_match(p_match_id) then jsonb_build_object(
  'shots_with_coordinates_pct',(select case when count(*)=0 then null else round(count(*) filter(where x_coordinate is not null)*100.0/count(*),2) end from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type='SHOT'),
  'passes_with_origins_pct',(select case when count(*)=0 then null else round(count(*) filter(where x_coordinate is not null)*100.0/count(*),2) end from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type='PASS'),
  'passes_with_destinations_pct',(select case when count(*)=0 then null else round(count(*) filter(where end_x_coordinate is not null)*100.0/count(*),2) end from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type='PASS'),
  'passes_with_receivers_pct',(select case when count(*) filter(where outcome='COMPLETED')=0 then null else round(count(*) filter(where outcome='COMPLETED' and receiver_player_id is not null)*100.0/(count(*) filter(where outcome='COMPLETED')),2) end from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type='PASS'),
  'defensive_with_coordinates_pct',(select case when count(*)=0 then null else round(count(*) filter(where x_coordinate is not null)*100.0/count(*),2) end from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type in ('TACKLE','INTERCEPTION','RECOVERY','CLEARANCE','BLOCK','PRESSURE','BALL_WON','BLOCKED_CROSS','BLOCKED_SHOT')),
  'overall_spatial_coverage_pct',(select case when count(*)=0 then null else round(count(*) filter(where x_coordinate is not null)*100.0/count(*),2) end from public.match_analysis_events where match_id=p_match_id and deleted_at is null),
  'passing_network_eligible',(select coalesce((count(*) filter(where outcome='COMPLETED' and receiver_player_id is not null)*100.0/nullif(count(*) filter(where outcome='COMPLETED'),0))>=80,false) from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type='PASS'),
  'calculation_version',1
 ) else null end;
$$;

create or replace function public.phase12_get_shot_map(p_match_id text,p_team_id text default null,p_player_id text default null,p_period text default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase6_can_analyze_match(p_match_id,false) or private.can_manage_match(p_match_id) then coalesce(jsonb_agg(jsonb_build_object('id',id,'team_id',team_id,'player_id',player_id,'minute',minute,'second',second,'period',period,'outcome',outcome,'qualifiers',qualifiers,'x',x_coordinate,'y',y_coordinate,'official_match_event_id',official_match_event_id) order by minute,second,id),'[]'::jsonb) else null end
 from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type='SHOT' and x_coordinate is not null and (p_team_id is null or team_id=p_team_id) and (p_player_id is null or player_id=p_player_id) and (p_period is null or period=upper(p_period));
$$;

create or replace function public.phase12_get_passing_map(p_match_id text,p_player_id text default null,p_team_id text default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase6_can_analyze_match(p_match_id,false) or private.can_manage_match(p_match_id) then coalesce(jsonb_agg(jsonb_build_object('id',id,'team_id',team_id,'player_id',player_id,'receiver_player_id',receiver_player_id,'minute',minute,'second',second,'outcome',outcome,'qualifiers',qualifiers,'start_x',x_coordinate,'start_y',y_coordinate,'end_x',end_x_coordinate,'end_y',end_y_coordinate) order by minute,second,id),'[]'::jsonb) else null end
 from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type='PASS' and x_coordinate is not null and end_x_coordinate is not null and (p_player_id is null or player_id=p_player_id) and (p_team_id is null or team_id=p_team_id);
$$;

create or replace function public.phase12_get_defensive_map(p_match_id text,p_player_id text default null,p_team_id text default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when private.phase6_can_analyze_match(p_match_id,false) or private.can_manage_match(p_match_id) then coalesce(jsonb_agg(jsonb_build_object('id',id,'event_type',event_type,'team_id',team_id,'player_id',player_id,'minute',minute,'second',second,'outcome',outcome,'x',x_coordinate,'y',y_coordinate) order by minute,second,id),'[]'::jsonb) else null end
 from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type in ('TACKLE','INTERCEPTION','RECOVERY','CLEARANCE','BLOCK','PRESSURE','BALL_WON','BLOCKED_CROSS','BLOCKED_SHOT') and x_coordinate is not null and (p_player_id is null or player_id=p_player_id) and (p_team_id is null or team_id=p_team_id);
$$;

create or replace function public.phase12_get_passing_network(p_match_id text,p_team_id text,p_min_receiver_coverage numeric default 80)
returns jsonb language sql stable security definer set search_path='' as $$
 with base as (select * from public.match_analysis_events where match_id=p_match_id and team_id=p_team_id and deleted_at is null and event_type='PASS' and outcome='COMPLETED'),
 cov as (select count(*) total,count(*) filter(where receiver_player_id is not null) linked from base),
 edges as (select player_id source_player_id,receiver_player_id target_player_id,count(*) passes from base where receiver_player_id is not null group by 1,2),
 nodes as (select player_id,round(avg(x_coordinate),2) x,round(avg(y_coordinate),2) y,count(*) involvement from public.match_analysis_events where match_id=p_match_id and team_id=p_team_id and deleted_at is null and x_coordinate is not null group by player_id)
 select case when not(private.phase6_can_analyze_match(p_match_id,false) or private.can_manage_match(p_match_id)) then null else jsonb_build_object(
 'receiver_coverage_pct',case when cov.total=0 then null else round(cov.linked*100.0/cov.total,2) end,
 'eligible',coalesce(cov.linked*100.0/nullif(cov.total,0)>=p_min_receiver_coverage,false),
 'threshold',p_min_receiver_coverage,
 'directional',true,
 'nodes',coalesce((select jsonb_agg(to_jsonb(nodes)) from nodes),'[]'::jsonb),
 'edges',case when coalesce(cov.linked*100.0/nullif(cov.total,0)>=p_min_receiver_coverage,false) then coalesce((select jsonb_agg(to_jsonb(edges)) from edges),'[]'::jsonb) else '[]'::jsonb end) end from cov;
$$;

revoke execute on function public.phase12_recalculate_spatial_match(text), public.phase12_get_spatial_diagnostics(text), public.phase12_get_shot_map(text,text,text,text), public.phase12_get_passing_map(text,text,text), public.phase12_get_defensive_map(text,text,text), public.phase12_get_passing_network(text,text,numeric) from public,anon;
grant execute on function public.phase12_recalculate_spatial_match(text), public.phase12_get_spatial_diagnostics(text), public.phase12_get_shot_map(text,text,text,text), public.phase12_get_passing_map(text,text,text), public.phase12_get_defensive_map(text,text,text), public.phase12_get_passing_network(text,text,numeric) to authenticated;

-- Published matches may expose spatial derivatives through explicit public RPCs only, never raw ledger RLS.
create or replace function public.phase12_public_shot_map(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.match_verifications v where v.match_id=p_match_id and v.verification_status='PUBLISHED') then coalesce((select jsonb_agg(jsonb_build_object('team_id',team_id,'player_id',player_id,'minute',minute,'outcome',outcome,'qualifiers',qualifiers,'x',x_coordinate,'y',y_coordinate)) from public.match_analysis_events where match_id=p_match_id and deleted_at is null and event_type='SHOT' and x_coordinate is not null),'[]'::jsonb) else '[]'::jsonb end;
$$;
grant execute on function public.phase12_public_shot_map(text) to anon,authenticated;

-- Any spatial change invalidates derived spatial summaries. Recalculation is explicit/periodic.
create or replace function private.phase12_clear_spatial_cache()
returns trigger language plpgsql set search_path='' as $$
begin
 delete from public.player_match_spatial_stats where match_id=coalesce(new.match_id,old.match_id);
 delete from public.team_match_spatial_stats where match_id=coalesce(new.match_id,old.match_id);
 return coalesce(new,old);
end$$;
drop trigger if exists trg_phase12_clear_spatial_cache on public.match_analysis_events;
create trigger trg_phase12_clear_spatial_cache after insert or update or delete on public.match_analysis_events for each row execute function private.phase12_clear_spatial_cache();
