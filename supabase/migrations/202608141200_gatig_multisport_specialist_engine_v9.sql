-- GATIG / SKOR Multi-Sport Specialist Engine V9
-- Volleyball, Table Tennis, Badminton, Tennis, Chess, Ayo, Athletics + Taekwondo completion.

alter table public.game_sports
  add column if not exists rules jsonb not null default '{}'::jsonb,
  add column if not exists qualification_rule jsonb not null default '{}'::jsonb,
  add column if not exists automation_enabled boolean not null default true,
  add column if not exists engine_version text not null default 'v9';

alter table public.game_events
  add column if not exists group_id uuid,
  add column if not exists home_athlete_id uuid references public.game_athletes(id) on delete set null,
  add column if not exists away_athlete_id uuid references public.game_athletes(id) on delete set null,
  add column if not exists winner_athlete_id uuid references public.game_athletes(id) on delete set null,
  add column if not exists result_method text,
  add column if not exists medal_mode text not null default 'none',
  add column if not exists progression_status text not null default 'pending';

create table if not exists public.game_groups (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  name text not null,
  stage text not null default 'group',
  qualification_slots integer not null default 2,
  display_order integer not null default 0,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(sport_id,name)
);

create table if not exists public.game_group_members (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  group_id uuid not null references public.game_groups(id) on delete cascade,
  institution_id uuid references public.game_institutions(id) on delete cascade,
  athlete_id uuid references public.game_athletes(id) on delete cascade,
  seed integer,
  created_at timestamptz not null default now(),
  check (institution_id is not null or athlete_id is not null)
);
create unique index if not exists game_group_members_inst_uq on public.game_group_members(group_id,institution_id) where institution_id is not null;
create unique index if not exists game_group_members_ath_uq on public.game_group_members(group_id,athlete_id) where athlete_id is not null;

alter table public.game_events drop constraint if exists game_events_group_id_fkey;
alter table public.game_events add constraint game_events_group_id_fkey foreign key(group_id) references public.game_groups(id) on delete set null;

create table if not exists public.game_group_standings (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  group_id uuid not null references public.game_groups(id) on delete cascade,
  institution_id uuid references public.game_institutions(id) on delete cascade,
  athlete_id uuid references public.game_athletes(id) on delete cascade,
  played integer not null default 0,
  won integer not null default 0,
  drawn integer not null default 0,
  lost integer not null default 0,
  sets_for numeric not null default 0,
  sets_against numeric not null default 0,
  points_for numeric not null default 0,
  points_against numeric not null default 0,
  score_difference numeric generated always as (points_for-points_against) stored,
  set_difference numeric generated always as (sets_for-sets_against) stored,
  table_points numeric not null default 0,
  rank integer,
  qualified boolean not null default false,
  updated_at timestamptz not null default now(),
  check (institution_id is not null or athlete_id is not null)
);
create unique index if not exists game_group_standings_inst_uq on public.game_group_standings(group_id,institution_id) where institution_id is not null;
create unique index if not exists game_group_standings_ath_uq on public.game_group_standings(group_id,athlete_id) where athlete_id is not null;

create table if not exists public.game_event_units (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  event_id uuid not null references public.game_events(id) on delete cascade,
  unit_number integer not null,
  unit_type text not null default 'set',
  home_score numeric,
  away_score numeric,
  home_detail text,
  away_detail text,
  winner_institution_id uuid references public.game_institutions(id) on delete set null,
  winner_athlete_id uuid references public.game_athletes(id) on delete set null,
  status text not null default 'completed',
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,unit_number,unit_type)
);

create table if not exists public.game_chess_board_results (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  event_id uuid not null references public.game_events(id) on delete cascade,
  board_number integer not null,
  home_athlete_id uuid references public.game_athletes(id) on delete set null,
  away_athlete_id uuid references public.game_athletes(id) on delete set null,
  home_score numeric not null default 0,
  away_score numeric not null default 0,
  result_code text,
  status text not null default 'verified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,board_number)
);

create table if not exists public.game_athletics_disciplines (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  name text not null,
  discipline_type text not null check (discipline_type in ('track','field','relay','combined')),
  gender text,
  distance_m numeric,
  measurement_unit text not null default 'seconds',
  lower_is_better boolean not null default true,
  lanes integer,
  advancement_rule jsonb not null default '{}'::jsonb,
  record_rule jsonb not null default '{}'::jsonb,
  display_order integer not null default 0,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(sport_id,name,gender)
);

create table if not exists public.game_athletics_entries (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  discipline_id uuid not null references public.game_athletics_disciplines(id) on delete cascade,
  athlete_id uuid references public.game_athletes(id) on delete cascade,
  institution_id uuid not null references public.game_institutions(id) on delete cascade,
  relay_name text,
  seed_mark numeric,
  bib_number text,
  status text not null default 'registered',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists game_athletics_entries_ath_uq on public.game_athletics_entries(discipline_id,athlete_id) where athlete_id is not null;

create table if not exists public.game_athletics_rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  discipline_id uuid not null references public.game_athletics_disciplines(id) on delete cascade,
  event_id uuid references public.game_events(id) on delete set null,
  round_type text not null default 'final',
  round_number integer not null default 1,
  heat_number integer,
  qualification_slots integer,
  next_round_id uuid references public.game_athletics_rounds(id) on delete set null,
  status text not null default 'scheduled',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_athletics_performances (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  discipline_id uuid not null references public.game_athletics_disciplines(id) on delete cascade,
  round_id uuid not null references public.game_athletics_rounds(id) on delete cascade,
  entry_id uuid not null references public.game_athletics_entries(id) on delete cascade,
  lane integer,
  attempt_number integer,
  performance numeric,
  wind numeric,
  status_code text not null default 'OK',
  position integer,
  qualified boolean not null default false,
  qualification_method text,
  is_games_record boolean not null default false,
  is_personal_best boolean not null default false,
  detail jsonb not null default '{}'::jsonb,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(round_id,entry_id,attempt_number)
);

alter table public.game_taekwondo_bouts
  add column if not exists medal_mode text not null default 'none',
  add column if not exists verification_status text not null default 'pending',
  add column if not exists result_detail jsonb not null default '{}'::jsonb;

create table if not exists public.game_taekwondo_rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  bout_id uuid not null references public.game_taekwondo_bouts(id) on delete cascade,
  round_number integer not null,
  red_score integer not null default 0,
  blue_score integer not null default 0,
  red_penalties integer not null default 0,
  blue_penalties integer not null default 0,
  winner_athlete_id uuid references public.game_athletes(id) on delete set null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(bout_id,round_number)
);

-- Default sport rules are conservative/configurable. Official GATIG technical rules can override these values.
update public.game_sports set
 rules = case slug
  when 'volleyball' then '{"points_win":3,"points_loss":0,"points_win_3_2":2,"points_loss_2_3":1,"set_target":25,"deciding_set_target":15,"win_by":2,"best_of":5,"tie_break":["table_points","wins","set_ratio","point_ratio"]}'::jsonb
  when 'table-tennis' then '{"game_target":11,"win_by":2,"best_of":5,"tie_break":["wins","game_ratio","point_ratio"]}'::jsonb
  when 'badminton' then '{"game_target":21,"win_by":2,"cap":30,"best_of":3,"tie_break":["wins","game_ratio","point_ratio"]}'::jsonb
  when 'tennis' then '{"best_of":3,"games_per_set":6,"win_by_games":2,"tiebreak_at":"6-6","tiebreak_target":7,"tiebreak_win_by":2}'::jsonb
  when 'chess' then '{"points_win":1,"points_draw":0.5,"points_loss":0,"tie_break":["table_points","head_to_head","buchholz","sonneborn_berger"]}'::jsonb
  when 'ayo' then '{"points_win":3,"points_draw":1,"points_loss":0,"tie_break":["table_points","wins","score_difference"]}'::jsonb
  when 'athletics' then '{"status_codes":["OK","DNS","DNF","DQ","NM"],"auto_rank":true,"auto_medals":true}'::jsonb
  when 'taekwondo' then '{"rounds":3,"round_minutes":2,"result_methods":["points","RSC","PTG","GDP","SUP","WDR","DSQ","PUN","WO"],"auto_progression":true,"auto_medals":true}'::jsonb
  else rules end,
 qualification_rule = case slug
  when 'volleyball' then '{"group_slots":2,"rank_by":["table_points","wins","set_ratio","point_ratio"]}'::jsonb
  when 'chess' then '{"group_slots":2,"rank_by":["table_points","head_to_head","score_difference"]}'::jsonb
  when 'ayo' then '{"group_slots":2,"rank_by":["table_points","wins","score_difference"]}'::jsonb
  when 'athletics' then '{"track":"place_then_time","field":"best_mark","relay":"place_then_time"}'::jsonb
  else qualification_rule end,
 automation_enabled=true,
 engine_version='v9'
where slug in ('volleyball','table-tennis','badminton','tennis','chess','ayo','athletics','taekwondo');

-- RLS
alter table public.game_groups enable row level security;
alter table public.game_group_members enable row level security;
alter table public.game_group_standings enable row level security;
alter table public.game_event_units enable row level security;
alter table public.game_chess_board_results enable row level security;
alter table public.game_athletics_disciplines enable row level security;
alter table public.game_athletics_entries enable row level security;
alter table public.game_athletics_rounds enable row level security;
alter table public.game_athletics_performances enable row level security;
alter table public.game_taekwondo_rounds enable row level security;

do $$
declare t text;
begin
 foreach t in array array['game_groups','game_group_members','game_group_standings','game_event_units','game_chess_board_results','game_athletics_disciplines','game_athletics_entries','game_athletics_rounds','game_athletics_performances','game_taekwondo_rounds'] loop
   execute format('drop policy if exists %I_public_read on public.%I',t,t);
   execute format('create policy %I_public_read on public.%I for select to public using (exists(select 1 from public.multi_sport_games g where g.id=game_id and g.is_public))',t,t);
   execute format('drop policy if exists %I_manager_write on public.%I',t,t);
   execute format('create policy %I_manager_write on public.%I for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id))',t,t);
 end loop;
end $$;

create or replace function public.record_game_event_unit(
 p_event_id uuid,
 p_unit_number integer,
 p_home_score numeric,
 p_away_score numeric,
 p_unit_type text default 'set',
 p_detail jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path='public','private' as $$
declare e public.game_events%rowtype; s public.game_sports%rowtype; hwin uuid; awin uuid; hw integer; aw integer; need integer;
begin
 select * into e from public.game_events where id=p_event_id for update;
 if not found then raise exception 'Game event not found'; end if;
 if not private.can_manage_game(e.game_id) then raise exception 'Games management access required'; end if;
 select * into s from public.game_sports where id=e.sport_id;
 if p_unit_number < 1 then raise exception 'Unit number must be positive'; end if;
 if p_home_score is null or p_away_score is null or p_home_score=p_away_score then raise exception 'Completed unit requires a winner'; end if;
 hwin := case when p_home_score>p_away_score then e.home_institution_id else null end;
 awin := case when p_away_score>p_home_score then e.away_institution_id else null end;
 insert into public.game_event_units(game_id,sport_id,event_id,unit_number,unit_type,home_score,away_score,winner_institution_id,winner_athlete_id,detail)
 values(e.game_id,e.sport_id,e.id,p_unit_number,coalesce(nullif(p_unit_type,''),'set'),p_home_score,p_away_score,coalesce(hwin,awin),case when p_home_score>p_away_score then e.home_athlete_id else e.away_athlete_id end,coalesce(p_detail,'{}'::jsonb))
 on conflict(event_id,unit_number,unit_type) do update set home_score=excluded.home_score,away_score=excluded.away_score,winner_institution_id=excluded.winner_institution_id,winner_athlete_id=excluded.winner_athlete_id,detail=excluded.detail,updated_at=now();
 select count(*) filter(where home_score>away_score),count(*) filter(where away_score>home_score) into hw,aw from public.game_event_units where event_id=e.id and unit_type=coalesce(nullif(p_unit_type,''),'set');
 need := greatest(1,ceil(coalesce(e.best_of,s.best_of_default,1)::numeric/2)::integer);
 update public.game_events set home_score=hw,away_score=aw,
  winner_institution_id=case when hw>=need then home_institution_id when aw>=need then away_institution_id else null end,
  winner_athlete_id=case when hw>=need then home_athlete_id when aw>=need then away_athlete_id else null end,
  status=case when hw>=need or aw>=need then 'completed' else status end,
  progression_status=case when hw>=need or aw>=need then 'ready' else progression_status end,
  updated_at=now() where id=e.id;
 return jsonb_build_object('success',true,'home_units',hw,'away_units',aw,'needed',need,'complete',(hw>=need or aw>=need));
end $$;

grant execute on function public.record_game_event_unit(uuid,integer,numeric,numeric,text,jsonb) to authenticated;

create or replace function public.recalculate_game_group_standings(p_group_id uuid)
returns jsonb language plpgsql security definer set search_path='public','private' as $$
declare g public.game_groups%rowtype; s public.game_sports%rowtype; ptsw numeric; ptsd numeric; ptsl numeric; qslots integer;
begin
 select * into g from public.game_groups where id=p_group_id;
 if not found then raise exception 'Group not found'; end if;
 if not private.can_manage_game(g.game_id) then raise exception 'Games management access required'; end if;
 select * into s from public.game_sports where id=g.sport_id;
 ptsw:=coalesce((s.rules->>'points_win')::numeric,3); ptsd:=coalesce((s.rules->>'points_draw')::numeric,1); ptsl:=coalesce((s.rules->>'points_loss')::numeric,0); qslots:=coalesce(g.qualification_slots,2);
 delete from public.game_group_standings where group_id=g.id;
 insert into public.game_group_standings(game_id,sport_id,group_id,institution_id,played,won,drawn,lost,sets_for,sets_against,points_for,points_against,table_points)
 select g.game_id,g.sport_id,g.id,m.institution_id,
  count(e.id) filter(where e.verification_status='verified'),
  count(e.id) filter(where e.verification_status='verified' and e.winner_institution_id=m.institution_id),
  count(e.id) filter(where e.verification_status='verified' and e.home_score=e.away_score),
  count(e.id) filter(where e.verification_status='verified' and e.winner_institution_id is not null and e.winner_institution_id<>m.institution_id),
  coalesce(sum(case when e.home_institution_id=m.institution_id then e.home_score when e.away_institution_id=m.institution_id then e.away_score else 0 end) filter(where e.verification_status='verified'),0),
  coalesce(sum(case when e.home_institution_id=m.institution_id then e.away_score when e.away_institution_id=m.institution_id then e.home_score else 0 end) filter(where e.verification_status='verified'),0),
  coalesce(sum(case when e.home_institution_id=m.institution_id then coalesce((e.score_detail->>'home_points')::numeric,e.home_score) when e.away_institution_id=m.institution_id then coalesce((e.score_detail->>'away_points')::numeric,e.away_score) else 0 end) filter(where e.verification_status='verified'),0),
  coalesce(sum(case when e.home_institution_id=m.institution_id then coalesce((e.score_detail->>'away_points')::numeric,e.away_score) when e.away_institution_id=m.institution_id then coalesce((e.score_detail->>'home_points')::numeric,e.home_score) else 0 end) filter(where e.verification_status='verified'),0),
  coalesce(sum(case
    when e.verification_status<>'verified' then 0
    when e.winner_institution_id=m.institution_id then
      case when s.slug='volleyball' and greatest(e.home_score,e.away_score)=3 and least(e.home_score,e.away_score)=2 then coalesce((s.rules->>'points_win_3_2')::numeric,2) else ptsw end
    when e.winner_institution_id is null and e.home_score=e.away_score then ptsd
    else case when s.slug='volleyball' and greatest(e.home_score,e.away_score)=3 and least(e.home_score,e.away_score)=2 then coalesce((s.rules->>'points_loss_2_3')::numeric,1) else ptsl end end),0)
 from public.game_group_members m
 left join public.game_events e on e.group_id=g.id and (e.home_institution_id=m.institution_id or e.away_institution_id=m.institution_id)
 where m.group_id=g.id and m.institution_id is not null
 group by m.institution_id;

 with ranked as (
   select id,row_number() over(order by table_points desc,won desc,
     case when sets_against=0 then sets_for else sets_for/nullif(sets_against,0) end desc,
     case when points_against=0 then points_for else points_for/nullif(points_against,0) end desc,
     score_difference desc) r
   from public.game_group_standings where group_id=g.id
 ) update public.game_group_standings sgs set rank=r.r,qualified=(r.r<=qslots),updated_at=now() from ranked r where sgs.id=r.id;
 return jsonb_build_object('success',true,'rows',(select count(*) from public.game_group_standings where group_id=g.id),'qualified',qslots);
end $$;
grant execute on function public.recalculate_game_group_standings(uuid) to authenticated;

create or replace function public.finalize_game_event_auto(p_event_id uuid,p_result_method text default 'official')
returns jsonb language plpgsql security definer set search_path='public','private' as $$
declare e public.game_events%rowtype; winner uuid; loser uuid; medals jsonb:='[]'::jsonb; r jsonb;
begin
 select * into e from public.game_events where id=p_event_id for update;
 if not found then raise exception 'Game event not found'; end if;
 if not private.can_manage_game(e.game_id) then raise exception 'Games management access required'; end if;
 winner:=coalesce(e.winner_institution_id,case when e.home_score>e.away_score then e.home_institution_id when e.away_score>e.home_score then e.away_institution_id else null end);
 if winner is null and coalesce(e.result_method,p_result_method) not in ('draw','tie') then raise exception 'Unable to determine winner'; end if;
 loser:=case when winner=e.home_institution_id then e.away_institution_id when winner=e.away_institution_id then e.home_institution_id else null end;
 if e.medal_mode='gold_silver' and winner is not null then medals:=jsonb_build_array(jsonb_build_object('medal','gold','institution_id',winner,'category',e.category),jsonb_build_object('medal','silver','institution_id',loser,'category',e.category));
 elsif e.medal_mode in ('gold','silver','bronze') and winner is not null then medals:=jsonb_build_array(jsonb_build_object('medal',e.medal_mode,'institution_id',winner,'category',e.category));
 end if;
 select public.confirm_game_event_result(e.id,e.home_score,e.away_score,e.result_text,winner,'specialist_engine',p_result_method,medals) into r;
 update public.game_events set winner_athlete_id=coalesce(winner_athlete_id,case when winner=home_institution_id then home_athlete_id when winner=away_institution_id then away_athlete_id end),result_method=coalesce(nullif(p_result_method,''),result_method),progression_status='verified',updated_at=now() where id=e.id;
 if e.group_id is not null then perform public.recalculate_game_group_standings(e.group_id); end if;
 if e.next_event_id is not null and winner is not null then perform public.advance_game_event_winner(e.id); update public.game_events set progression_status='advanced' where id=e.id; end if;
 return r || jsonb_build_object('advanced',e.next_event_id is not null,'group_recalculated',e.group_id is not null);
end $$;
grant execute on function public.finalize_game_event_auto(uuid,text) to authenticated;

create or replace function public.upsert_chess_board_result(p_event_id uuid,p_board integer,p_home_score numeric,p_away_score numeric,p_home_athlete uuid default null,p_away_athlete uuid default null,p_result_code text default null)
returns jsonb language plpgsql security definer set search_path='public','private' as $$
declare e public.game_events%rowtype; hs numeric; ascore numeric;
begin
 select * into e from public.game_events where id=p_event_id for update;
 if not found then raise exception 'Event not found'; end if; if not private.can_manage_game(e.game_id) then raise exception 'Games management access required'; end if;
 if p_home_score+p_away_score not in (0,1) and not (p_home_score=1 and p_away_score=1) then null; end if;
 insert into public.game_chess_board_results(game_id,sport_id,event_id,board_number,home_athlete_id,away_athlete_id,home_score,away_score,result_code)
 values(e.game_id,e.sport_id,e.id,p_board,p_home_athlete,p_away_athlete,p_home_score,p_away_score,p_result_code)
 on conflict(event_id,board_number) do update set home_athlete_id=excluded.home_athlete_id,away_athlete_id=excluded.away_athlete_id,home_score=excluded.home_score,away_score=excluded.away_score,result_code=excluded.result_code,updated_at=now();
 select coalesce(sum(home_score),0),coalesce(sum(away_score),0) into hs,ascore from public.game_chess_board_results where event_id=e.id;
 update public.game_events set home_score=hs,away_score=ascore,winner_institution_id=case when hs>ascore then home_institution_id when ascore>hs then away_institution_id else null end,score_detail=jsonb_set(jsonb_set(coalesce(score_detail,'{}'::jsonb),'{home_points}',to_jsonb(hs),true),'{away_points}',to_jsonb(ascore),true),updated_at=now() where id=e.id;
 return jsonb_build_object('success',true,'home_score',hs,'away_score',ascore);
end $$;
grant execute on function public.upsert_chess_board_result(uuid,integer,numeric,numeric,uuid,uuid,text) to authenticated;

create or replace function public.rank_athletics_round(p_round_id uuid,p_finalize boolean default false)
returns jsonb language plpgsql security definer set search_path='public','private' as $$
declare r public.game_athletics_rounds%rowtype; d public.game_athletics_disciplines%rowtype; q integer; isfinal boolean; gold uuid; silver uuid; bronze uuid; evt uuid;
begin
 select * into r from public.game_athletics_rounds where id=p_round_id for update; if not found then raise exception 'Athletics round not found'; end if;
 if not private.can_manage_game(r.game_id) then raise exception 'Games management access required'; end if;
 select * into d from public.game_athletics_disciplines where id=r.discipline_id; q:=coalesce(r.qualification_slots,0); isfinal:=lower(r.round_type)='final'; evt:=r.event_id;
 with best as (
  select distinct on (entry_id) id,entry_id,performance,status_code
  from public.game_athletics_performances where round_id=r.id
  order by entry_id,
   case when status_code='OK' and performance is not null then 0 else 1 end,
   case when d.lower_is_better then performance end asc nulls last,
   case when not d.lower_is_better then performance end desc nulls last,
   attempt_number asc nulls last
 ), ranked as (
  select id,row_number() over(order by case when status_code='OK' and performance is not null then 0 else 1 end,
   case when d.lower_is_better then performance end asc nulls last,
   case when not d.lower_is_better then performance end desc nulls last) pos
  from best
 ) update public.game_athletics_performances p set position=x.pos,qualified=(not isfinal and q>0 and x.pos<=q),qualification_method=case when not isfinal and q>0 and x.pos<=q then 'place' else null end,verified_by=auth.uid(),verified_at=now(),updated_at=now() from ranked x where p.id=x.id;
 update public.game_athletics_rounds set status=case when p_finalize then 'completed' else status end,updated_at=now() where id=r.id;
 if p_finalize and isfinal then
   select ae.institution_id into gold from public.game_athletics_performances p join public.game_athletics_entries ae on ae.id=p.entry_id where p.round_id=r.id and p.position=1 limit 1;
   select ae.institution_id into silver from public.game_athletics_performances p join public.game_athletics_entries ae on ae.id=p.entry_id where p.round_id=r.id and p.position=2 limit 1;
   select ae.institution_id into bronze from public.game_athletics_performances p join public.game_athletics_entries ae on ae.id=p.entry_id where p.round_id=r.id and p.position=3 limit 1;
   if evt is not null then
     delete from public.game_medals where event_id=evt;
     if gold is not null then insert into public.game_medals(game_id,sport_id,institution_id,event_id,medal,category,awarded_at,verification_status,verified_by,verified_at) values(r.game_id,r.sport_id,gold,evt,'gold',d.name,now(),'verified',auth.uid(),now()); end if;
     if silver is not null then insert into public.game_medals(game_id,sport_id,institution_id,event_id,medal,category,awarded_at,verification_status,verified_by,verified_at) values(r.game_id,r.sport_id,silver,evt,'silver',d.name,now(),'verified',auth.uid(),now()); end if;
     if bronze is not null then insert into public.game_medals(game_id,sport_id,institution_id,event_id,medal,category,awarded_at,verification_status,verified_by,verified_at) values(r.game_id,r.sport_id,bronze,evt,'bronze',d.name,now(),'verified',auth.uid(),now()); end if;
     update public.game_events set status='completed',verification_status='verified',verified_by=auth.uid(),verified_at=now(),result_source='athletics_engine',result_text='Official final result',updated_at=now() where id=evt;
   end if;
 end if;
 return jsonb_build_object('success',true,'finalized',p_finalize,'is_final',isfinal,'ranked',(select count(*) from public.game_athletics_performances where round_id=r.id and position is not null));
end $$;
grant execute on function public.rank_athletics_round(uuid,boolean) to authenticated;

create or replace function public.finalize_taekwondo_bout(p_bout_id uuid,p_red_score integer,p_blue_score integer,p_method text default 'points')
returns jsonb language plpgsql security definer set search_path='public','private' as $$
declare b public.game_taekwondo_bouts%rowtype; wi uuid; wa uuid; li uuid; la uuid; medals jsonb:='[]'::jsonb;
begin
 select * into b from public.game_taekwondo_bouts where id=p_bout_id for update; if not found then raise exception 'Bout not found'; end if;
 if not private.can_manage_game(b.game_id) then raise exception 'Games management access required'; end if;
 if p_red_score=p_blue_score and lower(p_method) not in ('sup','golden_point') then raise exception 'Bout requires a winner'; end if;
 wi:=case when p_red_score>p_blue_score then b.red_institution_id else b.blue_institution_id end; wa:=case when p_red_score>p_blue_score then b.red_athlete_id else b.blue_athlete_id end; li:=case when wi=b.red_institution_id then b.blue_institution_id else b.red_institution_id end; la:=case when wa=b.red_athlete_id then b.blue_athlete_id else b.red_athlete_id end;
 update public.game_taekwondo_bouts set red_score=p_red_score,blue_score=p_blue_score,winner_institution_id=wi,winner_athlete_id=wa,result_method=p_method,status='completed',verification_status='verified',verified_by=auth.uid(),verified_at=now(),updated_at=now() where id=b.id;
 if b.next_bout_id is not null then
   if b.next_slot='red' then update public.game_taekwondo_bouts set red_institution_id=wi,red_athlete_id=wa,updated_at=now() where id=b.next_bout_id;
   else update public.game_taekwondo_bouts set blue_institution_id=wi,blue_athlete_id=wa,updated_at=now() where id=b.next_bout_id; end if;
 end if;
 if b.medal_mode='gold_silver' then
   delete from public.game_medals where event_id=b.event_id;
   if wi is not null then insert into public.game_medals(game_id,sport_id,institution_id,event_id,medal,category,athlete_name,awarded_at,verification_status,verified_by,verified_at) select b.game_id,b.sport_id,wi,b.event_id,'gold',c.name,a.full_name,now(),'verified',auth.uid(),now() from public.game_taekwondo_categories c left join public.game_athletes a on a.id=wa where c.id=b.category_id; end if;
   if li is not null then insert into public.game_medals(game_id,sport_id,institution_id,event_id,medal,category,athlete_name,awarded_at,verification_status,verified_by,verified_at) select b.game_id,b.sport_id,li,b.event_id,'silver',c.name,a.full_name,now(),'verified',auth.uid(),now() from public.game_taekwondo_categories c left join public.game_athletes a on a.id=la where c.id=b.category_id; end if;
 elsif b.medal_mode='bronze' and wi is not null then
   insert into public.game_medals(game_id,sport_id,institution_id,event_id,medal,category,athlete_name,awarded_at,verification_status,verified_by,verified_at) select b.game_id,b.sport_id,wi,b.event_id,'bronze',c.name,a.full_name,now(),'verified',auth.uid(),now() from public.game_taekwondo_categories c left join public.game_athletes a on a.id=wa where c.id=b.category_id;
 end if;
 return jsonb_build_object('success',true,'winner_institution_id',wi,'winner_athlete_id',wa,'advanced',b.next_bout_id is not null);
end $$;
grant execute on function public.finalize_taekwondo_bout(uuid,integer,integer,text) to authenticated;

create or replace function public.gatig_multisport_engine_readiness(p_game_id uuid)
returns jsonb language sql stable security definer set search_path='public','private' as $$
 select jsonb_build_object(
  'sports',(select jsonb_agg(jsonb_build_object('slug',slug,'ready',is_engine_ready,'automation',automation_enabled,'version',engine_version,'events',(select count(*) from public.game_events e where e.sport_id=s.id)) order by display_order) from public.game_sports s where s.game_id=p_game_id),
  'groups',(select count(*) from public.game_groups where game_id=p_game_id),
  'units',(select count(*) from public.game_event_units where game_id=p_game_id),
  'athletics_disciplines',(select count(*) from public.game_athletics_disciplines where game_id=p_game_id),
  'taekwondo_bouts',(select count(*) from public.game_taekwondo_bouts where game_id=p_game_id)
 );
$$;
grant execute on function public.gatig_multisport_engine_readiness(uuid) to anon,authenticated;

-- Specialist engine identity on GATIG 2026. This changes engine implementation only; official draws/rules still require event data.
update public.game_sports set engine_type='athletics_specialist',competition_format='heats_finals',scoring_mode='performance',participant_mode='athlete',engine_version='v9',automation_enabled=true where slug='athletics' and game_id=(select id from public.multi_sport_games where slug='gatig-2026');
update public.game_sports set engine_type='specialist_sets',engine_version='v9',automation_enabled=true where slug in ('volleyball','table-tennis','badminton','tennis') and game_id=(select id from public.multi_sport_games where slug='gatig-2026');
update public.game_sports set engine_type='specialist_table',engine_version='v9',automation_enabled=true where slug in ('chess','ayo') and game_id=(select id from public.multi_sport_games where slug='gatig-2026');
update public.game_sports set engine_type='taekwondo_specialist',engine_version='v9',automation_enabled=true where slug='taekwondo' and game_id=(select id from public.multi_sport_games where slug='gatig-2026');
