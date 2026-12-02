-- SKOR Canonical Sport Runtime V10
-- Shared event/group/unit runtime for specialist sports. Games use adapters/mirrors; standalone tournaments use this directly.

create table if not exists public.sport_engine_groups (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  name text not null,
  qualification_slots integer not null default 2,
  display_order integer not null default 0,
  mirror_game_group_id uuid references public.game_groups(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(binding_id,name)
);

create table if not exists public.sport_engine_group_members (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  group_id uuid not null references public.sport_engine_groups(id) on delete cascade,
  participant_id text not null,
  participant_name text,
  seed integer,
  created_at timestamptz not null default now(),
  unique(group_id,participant_id)
);

create table if not exists public.sport_engine_events (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  platform_sport_id uuid not null references public.platform_sports(id) on delete restrict,
  rule_profile_id uuid references public.sport_rule_profiles(id) on delete set null,
  group_id uuid references public.sport_engine_groups(id) on delete set null,
  title text not null,
  stage text,
  category text,
  gender text,
  event_date date,
  start_time text,
  round_number integer,
  bracket_order integer,
  home_participant_id text,
  away_participant_id text,
  home_name text,
  away_name text,
  home_score numeric not null default 0,
  away_score numeric not null default 0,
  winner_participant_id text,
  best_of integer not null default 1,
  scoring_mode text not null default 'points',
  status text not null default 'scheduled',
  verification_status text not null default 'pending',
  result_method text,
  score_detail jsonb not null default '{}'::jsonb,
  next_event_id uuid references public.sport_engine_events(id) on delete set null,
  next_slot text,
  medal_mode text not null default 'none',
  mirror_game_event_id uuid references public.game_events(id) on delete set null,
  created_by uuid,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sport_engine_event_units (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  event_id uuid not null references public.sport_engine_events(id) on delete cascade,
  unit_number integer not null,
  unit_type text not null default 'set',
  home_score numeric not null,
  away_score numeric not null,
  winner_participant_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,unit_number,unit_type)
);

create table if not exists public.sport_engine_group_standings (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  group_id uuid not null references public.sport_engine_groups(id) on delete cascade,
  participant_id text not null,
  participant_name text,
  played integer not null default 0,
  won integer not null default 0,
  drawn integer not null default 0,
  lost integer not null default 0,
  units_for numeric not null default 0,
  units_against numeric not null default 0,
  points_for numeric not null default 0,
  points_against numeric not null default 0,
  table_points numeric not null default 0,
  rank integer,
  qualified boolean not null default false,
  updated_at timestamptz not null default now(),
  unique(group_id,participant_id)
);

create table if not exists public.sport_engine_chess_boards (
  id uuid primary key default gen_random_uuid(),
  binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
  event_id uuid not null references public.sport_engine_events(id) on delete cascade,
  board_number integer not null,
  home_participant_id text,
  away_participant_id text,
  home_score numeric not null default 0,
  away_score numeric not null default 0,
  result_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,board_number)
);

alter table public.game_events add column if not exists sport_engine_event_id uuid references public.sport_engine_events(id) on delete set null;

create index if not exists idx_sport_engine_events_binding_date on public.sport_engine_events(binding_id,event_date,round_number);
create index if not exists idx_sport_engine_units_event on public.sport_engine_event_units(event_id,unit_number);
create index if not exists idx_sport_engine_standings_group on public.sport_engine_group_standings(group_id,rank);

create or replace function private.can_manage_sport_binding(p_binding_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path=public,private
as $$
declare b public.sport_engine_bindings%rowtype;
begin
  if private.current_user_is_admin() then return true; end if;
  select * into b from public.sport_engine_bindings where id=p_binding_id;
  if not found then return false; end if;
  if b.context_type='competition' then return private.can_manage_competition(b.context_id); end if;
  if b.context_type='tournament' then return private.can_manage_tournament(b.context_id); end if;
  if b.context_type='game_sport' and b.game_id is not null then return private.can_manage_game(b.game_id); end if;
  return false;
end;
$$;
grant execute on function private.can_manage_sport_binding(uuid) to authenticated,service_role;

create or replace function public.create_sport_engine_group(p_binding_id uuid,p_name text,p_qualification_slots integer default 2)
returns uuid
language plpgsql security definer set search_path=public,private as $$
declare b public.sport_engine_bindings%rowtype; g public.sport_engine_groups%rowtype; gg uuid;
begin
 if not private.can_manage_sport_binding(p_binding_id) then raise exception 'Sport engine management access required'; end if;
 select * into b from public.sport_engine_bindings where id=p_binding_id;
 insert into public.sport_engine_groups(binding_id,name,qualification_slots,display_order)
 values(p_binding_id,trim(p_name),greatest(1,coalesce(p_qualification_slots,2)),(select count(*) from public.sport_engine_groups where binding_id=p_binding_id))
 returning * into g;
 if b.context_type='game_sport' then
   insert into public.game_groups(game_id,sport_id,name,qualification_slots,display_order)
   values(b.game_id,b.game_sport_id,g.name,g.qualification_slots,g.display_order) returning id into gg;
   update public.sport_engine_groups set mirror_game_group_id=gg where id=g.id;
 end if;
 return g.id;
end $$;
grant execute on function public.create_sport_engine_group(uuid,text,integer) to authenticated;

create or replace function public.add_sport_engine_group_member(p_group_id uuid,p_participant_id text,p_participant_name text default null,p_seed integer default null)
returns uuid
language plpgsql security definer set search_path=public,private as $$
declare g public.sport_engine_groups%rowtype; b public.sport_engine_bindings%rowtype; m uuid;
begin
 select * into g from public.sport_engine_groups where id=p_group_id; if not found then raise exception 'Group not found'; end if;
 if not private.can_manage_sport_binding(g.binding_id) then raise exception 'Sport engine management access required'; end if;
 select * into b from public.sport_engine_bindings where id=g.binding_id;
 insert into public.sport_engine_group_members(binding_id,group_id,participant_id,participant_name,seed)
 values(g.binding_id,g.id,p_participant_id,p_participant_name,p_seed)
 on conflict(group_id,participant_id) do update set participant_name=excluded.participant_name,seed=excluded.seed
 returning id into m;
 if b.context_type='game_sport' and g.mirror_game_group_id is not null then
   insert into public.game_group_members(game_id,sport_id,group_id,institution_id,seed)
   values(b.game_id,b.game_sport_id,g.mirror_game_group_id,p_participant_id::uuid,p_seed)
   on conflict do nothing;
 end if;
 return m;
end $$;
grant execute on function public.add_sport_engine_group_member(uuid,text,text,integer) to authenticated;

create or replace function public.create_sport_engine_event(
 p_binding_id uuid,p_title text,p_stage text default null,p_group_id uuid default null,p_round_number integer default 1,
 p_event_date date default null,p_start_time text default null,p_home_participant_id text default null,p_away_participant_id text default null,
 p_home_name text default null,p_away_name text default null,p_best_of integer default null,p_medal_mode text default 'none',
 p_category text default null,p_gender text default null
) returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare b public.sport_engine_bindings%rowtype; r public.sport_rule_profiles%rowtype; e public.sport_engine_events%rowtype; g public.sport_engine_groups%rowtype; ge uuid;
begin
 if not private.can_manage_sport_binding(p_binding_id) then raise exception 'Sport engine management access required'; end if;
 select * into b from public.sport_engine_bindings where id=p_binding_id and status='active'; if not found then raise exception 'Engine binding not found'; end if;
 select * into r from public.sport_rule_profiles where id=b.rule_profile_id;
 if p_group_id is not null then select * into g from public.sport_engine_groups where id=p_group_id and binding_id=b.id; if not found then raise exception 'Group does not belong to this engine binding'; end if; end if;
 insert into public.sport_engine_events(binding_id,platform_sport_id,rule_profile_id,group_id,title,stage,category,gender,event_date,start_time,round_number,home_participant_id,away_participant_id,home_name,away_name,best_of,scoring_mode,medal_mode,created_by)
 values(b.id,b.platform_sport_id,b.rule_profile_id,p_group_id,trim(p_title),p_stage,p_category,p_gender,p_event_date,p_start_time,coalesce(p_round_number,1),p_home_participant_id,p_away_participant_id,p_home_name,p_away_name,greatest(1,coalesce(p_best_of,r.best_of_default,1)),coalesce(r.scoring_mode,'points'),coalesce(p_medal_mode,'none'),auth.uid()) returning * into e;
 if b.context_type='game_sport' then
   insert into public.game_events(game_id,sport_id,title,stage,group_id,round_number,event_date,start_time,home_institution_id,away_institution_id,home_name,away_name,best_of,scoring_mode,status,verification_status,medal_mode,sport_engine_event_id)
   values(b.game_id,b.game_sport_id,e.title,e.stage,g.mirror_game_group_id,e.round_number,e.event_date,e.start_time,nullif(p_home_participant_id,'')::uuid,nullif(p_away_participant_id,'')::uuid,p_home_name,p_away_name,e.best_of,e.scoring_mode,'scheduled','pending',e.medal_mode,e.id)
   returning id into ge;
   update public.sport_engine_events set mirror_game_event_id=ge where id=e.id;
 end if;
 return jsonb_build_object('success',true,'event_id',e.id,'mirror_game_event_id',ge,'binding_id',b.id);
end $$;
grant execute on function public.create_sport_engine_event(uuid,text,text,uuid,integer,date,text,text,text,text,text,integer,text,text,text) to authenticated;

create or replace function public.record_sport_engine_unit(p_event_id uuid,p_unit_number integer,p_home_score numeric,p_away_score numeric,p_unit_type text default 'set',p_detail jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; b public.sport_engine_bindings%rowtype; r public.sport_rule_profiles%rowtype; hw integer; aw integer; need integer; w text; adapter jsonb;
begin
 select * into e from public.sport_engine_events where id=p_event_id for update; if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 if p_unit_number<1 then raise exception 'Unit number must be positive'; end if;
 if p_home_score is null or p_away_score is null or p_home_score=p_away_score then raise exception 'Completed unit requires a winner'; end if;
 select * into b from public.sport_engine_bindings where id=e.binding_id; select * into r from public.sport_rule_profiles where id=e.rule_profile_id;
 w:=case when p_home_score>p_away_score then e.home_participant_id else e.away_participant_id end;
 insert into public.sport_engine_event_units(binding_id,event_id,unit_number,unit_type,home_score,away_score,winner_participant_id,detail)
 values(e.binding_id,e.id,p_unit_number,coalesce(nullif(p_unit_type,''),'set'),p_home_score,p_away_score,w,coalesce(p_detail,'{}'::jsonb))
 on conflict(event_id,unit_number,unit_type) do update set home_score=excluded.home_score,away_score=excluded.away_score,winner_participant_id=excluded.winner_participant_id,detail=excluded.detail,updated_at=now();
 select count(*) filter(where home_score>away_score),count(*) filter(where away_score>home_score) into hw,aw from public.sport_engine_event_units where event_id=e.id and unit_type=coalesce(nullif(p_unit_type,''),'set');
 need:=greatest(1,ceil(coalesce(e.best_of,r.best_of_default,1)::numeric/2)::integer);
 update public.sport_engine_events set home_score=hw,away_score=aw,winner_participant_id=case when hw>=need then home_participant_id when aw>=need then away_participant_id else null end,status=case when hw>=need or aw>=need then 'completed' else status end,updated_at=now() where id=e.id;
 if e.mirror_game_event_id is not null then
   select public.record_game_event_unit(e.mirror_game_event_id,p_unit_number,p_home_score,p_away_score,p_unit_type,p_detail) into adapter;
 end if;
 return jsonb_build_object('success',true,'home_units',hw,'away_units',aw,'needed',need,'complete',(hw>=need or aw>=need),'adapter',adapter);
end $$;
grant execute on function public.record_sport_engine_unit(uuid,integer,numeric,numeric,text,jsonb) to authenticated;

create or replace function public.stage_sport_engine_score(p_event_id uuid,p_home_score numeric,p_away_score numeric,p_result_method text default 'official')
returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; w text;
begin
 select * into e from public.sport_engine_events where id=p_event_id for update; if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 w:=case when p_home_score>p_away_score then e.home_participant_id when p_away_score>p_home_score then e.away_participant_id else null end;
 update public.sport_engine_events set home_score=p_home_score,away_score=p_away_score,winner_participant_id=w,result_method=p_result_method,status='completed',updated_at=now() where id=e.id;
 if e.mirror_game_event_id is not null then update public.game_events set home_score=p_home_score,away_score=p_away_score,winner_institution_id=nullif(w,'')::uuid,result_method=p_result_method,status='completed',progression_status='ready',updated_at=now() where id=e.mirror_game_event_id; end if;
 return jsonb_build_object('success',true,'winner_participant_id',w);
end $$;
grant execute on function public.stage_sport_engine_score(uuid,numeric,numeric,text) to authenticated;

create or replace function public.upsert_sport_engine_chess_board(p_event_id uuid,p_board integer,p_home_score numeric,p_away_score numeric,p_result_code text default null)
returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; hs numeric; aw numeric; w text;
begin
 select * into e from public.sport_engine_events where id=p_event_id for update; if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 insert into public.sport_engine_chess_boards(binding_id,event_id,board_number,home_score,away_score,result_code)
 values(e.binding_id,e.id,p_board,p_home_score,p_away_score,p_result_code)
 on conflict(event_id,board_number) do update set home_score=excluded.home_score,away_score=excluded.away_score,result_code=excluded.result_code,updated_at=now();
 select coalesce(sum(home_score),0),coalesce(sum(away_score),0) into hs,aw from public.sport_engine_chess_boards where event_id=e.id;
 w:=case when hs>aw then e.home_participant_id when aw>hs then e.away_participant_id else null end;
 update public.sport_engine_events set home_score=hs,away_score=aw,winner_participant_id=w,score_detail=jsonb_build_object('home_points',hs,'away_points',aw),updated_at=now() where id=e.id;
 if e.mirror_game_event_id is not null then
   perform public.upsert_chess_board_result(e.mirror_game_event_id,p_board,p_home_score,p_away_score,null,null,p_result_code);
 end if;
 return jsonb_build_object('success',true,'home_score',hs,'away_score',aw,'winner_participant_id',w);
end $$;
grant execute on function public.upsert_sport_engine_chess_board(uuid,integer,numeric,numeric,text) to authenticated;

create or replace function public.recalculate_sport_engine_group(p_group_id uuid)
returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare g public.sport_engine_groups%rowtype; b public.sport_engine_bindings%rowtype; r public.sport_rule_profiles%rowtype; ptsw numeric; ptsd numeric; ptsl numeric; qslots integer;
begin
 select * into g from public.sport_engine_groups where id=p_group_id; if not found then raise exception 'Group not found'; end if;
 if not private.can_manage_sport_binding(g.binding_id) then raise exception 'Sport engine management access required'; end if;
 select * into b from public.sport_engine_bindings where id=g.binding_id; select * into r from public.sport_rule_profiles where id=b.rule_profile_id;
 ptsw:=coalesce((r.rules->>'points_win')::numeric,3); ptsd:=coalesce((r.rules->>'points_draw')::numeric,1); ptsl:=coalesce((r.rules->>'points_loss')::numeric,0); qslots:=coalesce(g.qualification_slots,2);
 delete from public.sport_engine_group_standings where group_id=g.id;
 insert into public.sport_engine_group_standings(binding_id,group_id,participant_id,participant_name,played,won,drawn,lost,units_for,units_against,points_for,points_against,table_points)
 select g.binding_id,g.id,m.participant_id,m.participant_name,
  count(e.id) filter(where e.verification_status='verified'),
  count(e.id) filter(where e.verification_status='verified' and e.winner_participant_id=m.participant_id),
  count(e.id) filter(where e.verification_status='verified' and e.home_score=e.away_score),
  count(e.id) filter(where e.verification_status='verified' and e.winner_participant_id is not null and e.winner_participant_id<>m.participant_id),
  coalesce(sum(case when e.home_participant_id=m.participant_id then e.home_score when e.away_participant_id=m.participant_id then e.away_score else 0 end) filter(where e.verification_status='verified'),0),
  coalesce(sum(case when e.home_participant_id=m.participant_id then e.away_score when e.away_participant_id=m.participant_id then e.home_score else 0 end) filter(where e.verification_status='verified'),0),
  coalesce(sum(case when e.home_participant_id=m.participant_id then coalesce((e.score_detail->>'home_points')::numeric,e.home_score) when e.away_participant_id=m.participant_id then coalesce((e.score_detail->>'away_points')::numeric,e.away_score) else 0 end) filter(where e.verification_status='verified'),0),
  coalesce(sum(case when e.home_participant_id=m.participant_id then coalesce((e.score_detail->>'away_points')::numeric,e.away_score) when e.away_participant_id=m.participant_id then coalesce((e.score_detail->>'home_points')::numeric,e.home_score) else 0 end) filter(where e.verification_status='verified'),0),
  coalesce(sum(case when e.verification_status<>'verified' then 0 when e.winner_participant_id=m.participant_id then case when (select slug from platform_sports where id=b.platform_sport_id)='volleyball' and greatest(e.home_score,e.away_score)=3 and least(e.home_score,e.away_score)=2 then coalesce((r.rules->>'points_win_3_2')::numeric,2) else ptsw end when e.winner_participant_id is null and e.home_score=e.away_score then ptsd else case when (select slug from platform_sports where id=b.platform_sport_id)='volleyball' and greatest(e.home_score,e.away_score)=3 and least(e.home_score,e.away_score)=2 then coalesce((r.rules->>'points_loss_2_3')::numeric,1) else ptsl end end),0)
 from public.sport_engine_group_members m
 left join public.sport_engine_events e on e.group_id=g.id and (e.home_participant_id=m.participant_id or e.away_participant_id=m.participant_id)
 where m.group_id=g.id group by m.participant_id,m.participant_name;
 with ranked as (select id,row_number() over(order by table_points desc,won desc,case when units_against=0 then units_for else units_for/nullif(units_against,0) end desc,case when points_against=0 then points_for else points_for/nullif(points_against,0) end desc,(points_for-points_against) desc) r from public.sport_engine_group_standings where group_id=g.id)
 update public.sport_engine_group_standings s set rank=x.r,qualified=(x.r<=qslots),updated_at=now() from ranked x where s.id=x.id;
 if g.mirror_game_group_id is not null then perform public.recalculate_game_group_standings(g.mirror_game_group_id); end if;
 return jsonb_build_object('success',true,'rows',(select count(*) from public.sport_engine_group_standings where group_id=g.id),'qualified',qslots);
end $$;
grant execute on function public.recalculate_sport_engine_group(uuid) to authenticated;

create or replace function public.finalize_sport_engine_event(p_event_id uuid,p_result_method text default 'official')
returns jsonb
language plpgsql security definer set search_path=public,private as $$
declare e public.sport_engine_events%rowtype; b public.sport_engine_bindings%rowtype; w text; adapter jsonb; nxt public.sport_engine_events%rowtype;
begin
 select * into e from public.sport_engine_events where id=p_event_id for update; if not found then raise exception 'Sport event not found'; end if;
 if not private.can_manage_sport_binding(e.binding_id) then raise exception 'Sport engine management access required'; end if;
 select * into b from public.sport_engine_bindings where id=e.binding_id;
 w:=coalesce(e.winner_participant_id,case when e.home_score>e.away_score then e.home_participant_id when e.away_score>e.home_score then e.away_participant_id else null end);
 if w is null and lower(coalesce(p_result_method,'')) not in ('draw','tie') then raise exception 'Unable to determine winner'; end if;
 update public.sport_engine_events set winner_participant_id=w,status='completed',verification_status='verified',result_method=p_result_method,verified_by=auth.uid(),verified_at=now(),updated_at=now() where id=e.id;
 if e.mirror_game_event_id is not null then
   select public.finalize_game_event_auto(e.mirror_game_event_id,p_result_method) into adapter;
 end if;
 if e.group_id is not null then perform public.recalculate_sport_engine_group(e.group_id); end if;
 if e.next_event_id is not null and w is not null then
   select * into nxt from public.sport_engine_events where id=e.next_event_id for update;
   if e.next_slot='home' then update public.sport_engine_events set home_participant_id=w,home_name=case when w=e.home_participant_id then e.home_name else e.away_name end,updated_at=now() where id=e.next_event_id;
   else update public.sport_engine_events set away_participant_id=w,away_name=case when w=e.home_participant_id then e.home_name else e.away_name end,updated_at=now() where id=e.next_event_id; end if;
 end if;
 return jsonb_build_object('success',true,'winner_participant_id',w,'verified',true,'advanced',e.next_event_id is not null,'adapter',adapter);
end $$;
grant execute on function public.finalize_sport_engine_event(uuid,text) to authenticated;

-- Runtime RLS
alter table public.sport_engine_groups enable row level security;
alter table public.sport_engine_group_members enable row level security;
alter table public.sport_engine_events enable row level security;
alter table public.sport_engine_event_units enable row level security;
alter table public.sport_engine_group_standings enable row level security;
alter table public.sport_engine_chess_boards enable row level security;

do $$ declare t text; begin
 foreach t in array array['sport_engine_groups','sport_engine_group_members','sport_engine_events','sport_engine_event_units','sport_engine_group_standings','sport_engine_chess_boards'] loop
   execute format('drop policy if exists %I_public_read on public.%I',t,t);
   execute format('create policy %I_public_read on public.%I for select to public using (exists(select 1 from public.sport_engine_bindings b where b.id=binding_id and b.status=''active''))',t,t);
   execute format('drop policy if exists %I_manager_write on public.%I',t,t);
   execute format('create policy %I_manager_write on public.%I for all to authenticated using (private.can_manage_sport_binding(binding_id)) with check (private.can_manage_sport_binding(binding_id))',t,t);
 end loop;
end $$;

grant select on public.sport_engine_groups,public.sport_engine_group_members,public.sport_engine_events,public.sport_engine_event_units,public.sport_engine_group_standings,public.sport_engine_chess_boards to anon,authenticated;

comment on table public.sport_engine_events is 'Canonical specialist sport runtime events. Normal tournaments use this directly; multi-sport Games can mirror through adapters.';
comment on function public.create_sport_engine_event is 'Context-neutral event creation API using a sport_engine_binding.';
comment on function public.record_sport_engine_unit is 'Context-neutral set/game unit scoring API using central rule profiles.';
