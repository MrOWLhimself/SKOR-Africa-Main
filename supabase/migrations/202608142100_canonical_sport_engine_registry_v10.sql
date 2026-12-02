-- SKOR Canonical Sport Engine Registry V10
-- One platform sport + engine + rule profile layer consumed by competitions, tournaments and multi-sport Games.

create table if not exists public.platform_sports (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  icon_key text,
  category text not null default 'other',
  legacy_name text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  is_competition_sport boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sport_engines (
  id uuid primary key default gen_random_uuid(),
  platform_sport_id uuid not null unique references public.platform_sports(id) on delete cascade,
  engine_key text not null unique,
  engine_family text not null,
  engine_type text not null,
  version text not null default 'v10',
  lifecycle_status text not null default 'ready',
  automation_enabled boolean not null default false,
  supports_team boolean not null default true,
  supports_individual boolean not null default false,
  supports_groups boolean not null default false,
  supports_knockout boolean not null default false,
  supports_sets boolean not null default false,
  supports_timed_performance boolean not null default false,
  supports_medals boolean not null default false,
  capabilities jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sport_rule_profiles (
  id uuid primary key default gen_random_uuid(),
  platform_sport_id uuid not null references public.platform_sports(id) on delete cascade,
  engine_id uuid not null references public.sport_engines(id) on delete cascade,
  slug text not null,
  name text not null,
  profile_type text not null default 'platform_default',
  source_authority text,
  is_official boolean not null default false,
  status text not null default 'active',
  competition_format text not null default 'knockout',
  scoring_mode text not null default 'points',
  best_of_default integer not null default 1,
  participant_mode text not null default 'team',
  rules jsonb not null default '{}'::jsonb,
  qualification_rule jsonb not null default '{}'::jsonb,
  version text not null default 'v10',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(platform_sport_id, slug)
);

create table if not exists public.sport_engine_bindings (
  id uuid primary key default gen_random_uuid(),
  platform_sport_id uuid not null references public.platform_sports(id) on delete restrict,
  engine_id uuid not null references public.sport_engines(id) on delete restrict,
  rule_profile_id uuid references public.sport_rule_profiles(id) on delete set null,
  context_type text not null check (context_type in ('competition','tournament','game_sport','single_match')),
  context_id text not null,
  competition_id text,
  tournament_id text,
  game_id uuid references public.multi_sport_games(id) on delete cascade,
  game_sport_id uuid references public.game_sports(id) on delete cascade,
  status text not null default 'active',
  config jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(context_type, context_id)
);

create index if not exists idx_sport_engine_bindings_sport on public.sport_engine_bindings(platform_sport_id);
create index if not exists idx_sport_engine_bindings_game on public.sport_engine_bindings(game_id, game_sport_id);
create index if not exists idx_sport_rule_profiles_sport on public.sport_rule_profiles(platform_sport_id, status);

alter table public.competitions add column if not exists platform_sport_id uuid references public.platform_sports(id) on delete set null;
alter table public.competitions add column if not exists sport_engine_binding_id uuid references public.sport_engine_bindings(id) on delete set null;
alter table public.tournaments add column if not exists platform_sport_id uuid references public.platform_sports(id) on delete set null;
alter table public.tournaments add column if not exists sport_engine_binding_id uuid references public.sport_engine_bindings(id) on delete set null;
alter table public.game_sports add column if not exists platform_sport_id uuid references public.platform_sports(id) on delete restrict;
alter table public.game_sports add column if not exists sport_engine_id uuid references public.sport_engines(id) on delete restrict;
alter table public.game_sports add column if not exists rule_profile_id uuid references public.sport_rule_profiles(id) on delete set null;
alter table public.game_sports add column if not exists engine_binding_id uuid references public.sport_engine_bindings(id) on delete set null;

-- Canonical sport catalog: the original platform catalog plus sports added through the GATIG specialist build.
insert into public.platform_sports(slug,name,icon_key,category,legacy_name,display_order,is_active,is_competition_sport) values
 ('football','Football','football','field','Football',1,true,true),
 ('futsal','Futsal','football','court','Futsal',2,true,true),
 ('basketball','Basketball','basketball','court','Basketball',3,true,true),
 ('volleyball','Volleyball','volleyball','court','Volleyball',4,true,true),
 ('tennis','Tennis','tennis','racket','Tennis',5,true,true),
 ('table-tennis','Table Tennis','table-tennis','racket','Table Tennis',6,true,true),
 ('athletics','Athletics','athletics','track-field','Athletics',7,true,true),
 ('ea-sports-fc','EA Sports FC','esports','esports','EA Sports FC',8,true,true),
 ('free-fire','Free Fire','esports','esports','Free Fire',9,true,true),
 ('moba','MOBA','esports','esports','MOBA',10,true,true),
 ('handball','Handball','handball','court','Handball',11,true,true),
 ('other','Other','trophy','other','Other',12,true,true),
 ('badminton','Badminton','badminton','racket','Badminton',13,true,true),
 ('chess','Chess','chess','board','Chess',14,true,true),
 ('ayo','Ayo','ayo','board','Ayo',15,true,true),
 ('taekwondo','Taekwondo','taekwondo','combat','Taekwondo',16,true,true)
on conflict (slug) do update set
 name=excluded.name, icon_key=excluded.icon_key, category=excluded.category,
 legacy_name=excluded.legacy_name, display_order=excluded.display_order,
 is_active=excluded.is_active, is_competition_sport=excluded.is_competition_sport,
 updated_at=now();

-- One engine definition per canonical sport. Mature/specialist engines are marked ready;
-- catalog/adapter sports remain selectable but do not falsely claim specialist automation.
insert into public.sport_engines(platform_sport_id,engine_key,engine_family,engine_type,version,lifecycle_status,automation_enabled,supports_team,supports_individual,supports_groups,supports_knockout,supports_sets,supports_timed_performance,supports_medals,capabilities)
select p.id, x.engine_key, x.engine_family, x.engine_type, 'v10', x.lifecycle_status, x.automation_enabled,
 x.supports_team,x.supports_individual,x.supports_groups,x.supports_knockout,x.supports_sets,x.supports_timed,x.supports_medals,x.capabilities
from (values
 ('football','football-core','score_match','football','ready',true,true,false,true,true,false,false,false,'{"mature_engine":true,"live_events":true,"standings":true,"brackets":true}'::jsonb),
 ('futsal','futsal-adapter','score_match','futsal','adapter_ready',false,true,false,true,true,false,false,false,'{"uses_score_match_adapter":true}'::jsonb),
 ('basketball','basketball-core','score_match','basketball','ready',true,true,false,true,true,false,false,false,'{"mature_engine":true,"quarters":true,"live_events":true}'::jsonb),
 ('volleyball','volleyball-core','set_match','specialist_sets','ready',true,true,false,true,true,true,false,true,'{"set_scoring":true,"group_tables":true,"auto_progression":true,"auto_medals":true}'::jsonb),
 ('tennis','tennis-core','set_match','specialist_sets','ready',true,true,true,false,true,true,false,true,'{"set_scoring":true,"auto_progression":true,"auto_medals":true}'::jsonb),
 ('table-tennis','table-tennis-core','set_match','specialist_sets','ready',true,true,true,true,true,true,false,true,'{"game_scoring":true,"auto_progression":true,"auto_medals":true}'::jsonb),
 ('athletics','athletics-core','performance','athletics_specialist','ready',true,true,true,false,false,false,true,true,'{"heats":true,"semifinals":true,"finals":true,"field_attempts":true,"auto_rank":true,"auto_medals":true}'::jsonb),
 ('ea-sports-fc','ea-sports-fc-adapter','score_match','esports_match','catalog_only',false,true,false,true,true,false,false,false,'{"catalog_only":true}'::jsonb),
 ('free-fire','free-fire-adapter','leaderboard_points','battle_royale','catalog_only',false,true,true,false,false,false,false,false,'{"catalog_only":true}'::jsonb),
 ('moba','moba-adapter','series_match','moba_series','catalog_only',false,true,false,true,true,true,false,false,'{"catalog_only":true}'::jsonb),
 ('handball','handball-adapter','score_match','handball','adapter_ready',false,true,false,true,true,false,false,false,'{"uses_score_match_adapter":true}'::jsonb),
 ('other','configurable-generic','configurable','generic','adapter_ready',false,true,true,true,true,true,true,true,'{"configurable":true}'::jsonb),
 ('badminton','badminton-core','set_match','specialist_sets','ready',true,true,true,true,true,true,false,true,'{"game_scoring":true,"auto_progression":true,"auto_medals":true}'::jsonb),
 ('chess','chess-core','board_match','specialist_table','ready',true,true,true,true,true,false,false,true,'{"board_results":true,"team_aggregation":true,"group_tables":true}'::jsonb),
 ('ayo','ayo-core','table_points','specialist_table','ready',true,true,true,true,true,false,false,true,'{"round_robin":true,"group_tables":true,"auto_progression":true}'::jsonb),
 ('taekwondo','taekwondo-core','combat_bracket','taekwondo_specialist','ready',true,true,true,false,true,false,false,true,'{"categories":true,"round_scoring":true,"auto_progression":true,"auto_medals":true}'::jsonb)
) as x(slug,engine_key,engine_family,engine_type,lifecycle_status,automation_enabled,supports_team,supports_individual,supports_groups,supports_knockout,supports_sets,supports_timed,supports_medals,capabilities)
join public.platform_sports p on p.slug=x.slug
on conflict (platform_sport_id) do update set
 engine_key=excluded.engine_key, engine_family=excluded.engine_family, engine_type=excluded.engine_type,
 version=excluded.version,lifecycle_status=excluded.lifecycle_status,automation_enabled=excluded.automation_enabled,
 supports_team=excluded.supports_team,supports_individual=excluded.supports_individual,
 supports_groups=excluded.supports_groups,supports_knockout=excluded.supports_knockout,
 supports_sets=excluded.supports_sets,supports_timed_performance=excluded.supports_timed_performance,
 supports_medals=excluded.supports_medals,capabilities=excluded.capabilities,updated_at=now();

-- Platform default rule profiles. These are configurable SKOR defaults, not federation certification.
insert into public.sport_rule_profiles(platform_sport_id,engine_id,slug,name,profile_type,source_authority,is_official,status,competition_format,scoring_mode,best_of_default,participant_mode,rules,qualification_rule,version)
select p.id,e.id,'platform-default',p.name||' — Platform Default','platform_default','SKOR configurable default',false,'active',
 x.competition_format,x.scoring_mode,x.best_of,x.participant_mode,x.rules,x.qualification,'v10'
from (values
 ('football','league_or_knockout','points',1,'team','{"points_win":3,"points_draw":1,"points_loss":0}'::jsonb,'{}'::jsonb),
 ('futsal','league_or_knockout','points',1,'team','{"points_win":3,"points_draw":1,"points_loss":0}'::jsonb,'{}'::jsonb),
 ('basketball','league_or_knockout','points',1,'team','{"periods":4,"draw_allowed":false}'::jsonb,'{}'::jsonb),
 ('volleyball','group_knockout','sets',5,'team','{"win_by":2,"best_of":5,"tie_break":["table_points","wins","set_ratio","point_ratio"],"points_win":3,"set_target":25,"points_loss":0,"points_win_3_2":2,"points_loss_2_3":1,"deciding_set_target":15}'::jsonb,'{"rank_by":["table_points","wins","set_ratio","point_ratio"],"group_slots":2}'::jsonb),
 ('tennis','knockout','sets',3,'athlete','{"best_of":3,"tiebreak_at":"6-6","win_by_games":2,"games_per_set":6,"tiebreak_target":7,"tiebreak_win_by":2}'::jsonb,'{}'::jsonb),
 ('table-tennis','knockout','sets',5,'athlete','{"win_by":2,"best_of":5,"tie_break":["wins","game_ratio","point_ratio"],"game_target":11}'::jsonb,'{}'::jsonb),
 ('athletics','heats_finals','performance',1,'athlete','{"auto_rank":true,"auto_medals":true,"status_codes":["OK","DNS","DNF","DQ","NM"]}'::jsonb,'{"field":"best_mark","relay":"place_then_time","track":"place_then_time"}'::jsonb),
 ('ea-sports-fc','league_or_knockout','points',1,'team','{}'::jsonb,'{}'::jsonb),
 ('free-fire','leaderboard','points',1,'team','{}'::jsonb,'{}'::jsonb),
 ('moba','group_knockout','series',3,'team','{"best_of":3}'::jsonb,'{}'::jsonb),
 ('handball','league_or_knockout','points',1,'team','{"points_win":2,"points_draw":1,"points_loss":0}'::jsonb,'{}'::jsonb),
 ('other','configurable','configurable',1,'team','{}'::jsonb,'{}'::jsonb),
 ('badminton','knockout','sets',3,'athlete','{"cap":30,"win_by":2,"best_of":3,"tie_break":["wins","game_ratio","point_ratio"],"game_target":21}'::jsonb,'{}'::jsonb),
 ('chess','round_robin','points',1,'team','{"tie_break":["table_points","head_to_head","buchholz","sonneborn_berger"],"points_win":1,"points_draw":0.5,"points_loss":0}'::jsonb,'{"rank_by":["table_points","head_to_head","score_difference"],"group_slots":2}'::jsonb),
 ('ayo','round_robin','points',1,'team','{"tie_break":["table_points","wins","score_difference"],"points_win":3,"points_draw":1,"points_loss":0}'::jsonb,'{"rank_by":["table_points","wins","score_difference"],"group_slots":2}'::jsonb),
 ('taekwondo','category_knockout','combat_points',1,'athlete','{"rounds":3,"auto_medals":true,"round_minutes":2,"result_methods":["points","RSC","PTG","GDP","SUP","WDR","DSQ","PUN","WO"],"auto_progression":true}'::jsonb,'{}'::jsonb)
) as x(slug,competition_format,scoring_mode,best_of,participant_mode,rules,qualification)
join public.platform_sports p on p.slug=x.slug
join public.sport_engines e on e.platform_sport_id=p.id
on conflict (platform_sport_id,slug) do update set
 engine_id=excluded.engine_id,name=excluded.name,profile_type=excluded.profile_type,source_authority=excluded.source_authority,
 competition_format=excluded.competition_format,scoring_mode=excluded.scoring_mode,best_of_default=excluded.best_of_default,
 participant_mode=excluded.participant_mode,rules=excluded.rules,qualification_rule=excluded.qualification_rule,
 version=excluded.version,updated_at=now();

-- Map legacy text sport names to canonical identities.
update public.competitions c set platform_sport_id=p.id
from public.platform_sports p
where c.platform_sport_id is null and lower(trim(c.sport))=lower(p.legacy_name);

update public.tournaments t set platform_sport_id=p.id
from public.platform_sports p
where t.platform_sport_id is null and lower(trim(t.sport))=lower(p.legacy_name);

update public.game_sports gs set platform_sport_id=p.id
from public.platform_sports p
where gs.platform_sport_id is null and (lower(gs.slug)=lower(p.slug) or lower(trim(gs.name))=lower(p.name));

-- Hydrate a Games sport from its canonical engine + rule profile.
create or replace function public.hydrate_game_sport_from_canonical()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
declare e public.sport_engines%rowtype; r public.sport_rule_profiles%rowtype;
begin
  if new.platform_sport_id is null then return new; end if;
  select * into e from public.sport_engines where platform_sport_id=new.platform_sport_id;
  if not found then return new; end if;
  new.sport_engine_id := e.id;
  if new.rule_profile_id is null then
    select * into r from public.sport_rule_profiles where platform_sport_id=new.platform_sport_id and slug='platform-default' limit 1;
    if found then new.rule_profile_id := r.id; end if;
  else
    select * into r from public.sport_rule_profiles where id=new.rule_profile_id;
  end if;
  new.engine_type := e.engine_type;
  new.engine_version := e.version;
  new.automation_enabled := e.automation_enabled;
  if r.id is not null then
    new.competition_format := r.competition_format;
    new.scoring_mode := r.scoring_mode;
    new.best_of_default := r.best_of_default;
    new.participant_mode := case when r.participant_mode='team' then 'institution' else r.participant_mode end;
    new.rules := r.rules;
    new.qualification_rule := r.qualification_rule;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_game_sports_canonical_engine on public.game_sports;
create trigger trg_game_sports_canonical_engine
before insert or update of platform_sport_id,rule_profile_id on public.game_sports
for each row execute function public.hydrate_game_sport_from_canonical();

-- Force a one-time hydration for current Games sports.
update public.game_sports set platform_sport_id=platform_sport_id where platform_sport_id is not null;

-- Create canonical bindings for all existing Competition/Tournament/Games contexts.
insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,status)
select c.platform_sport_id,e.id,r.id,'competition',c.id,c.id,'active'
from public.competitions c
join public.sport_engines e on e.platform_sport_id=c.platform_sport_id
left join public.sport_rule_profiles r on r.platform_sport_id=c.platform_sport_id and r.slug='platform-default'
where c.platform_sport_id is not null
on conflict (context_type,context_id) do update set platform_sport_id=excluded.platform_sport_id,engine_id=excluded.engine_id,rule_profile_id=excluded.rule_profile_id,competition_id=excluded.competition_id,updated_at=now();

insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,tournament_id,status)
select t.platform_sport_id,e.id,r.id,'tournament',t.id,t.competition_id,t.id,'active'
from public.tournaments t
join public.sport_engines e on e.platform_sport_id=t.platform_sport_id
left join public.sport_rule_profiles r on r.platform_sport_id=t.platform_sport_id and r.slug='platform-default'
where t.platform_sport_id is not null
on conflict (context_type,context_id) do update set platform_sport_id=excluded.platform_sport_id,engine_id=excluded.engine_id,rule_profile_id=excluded.rule_profile_id,competition_id=excluded.competition_id,tournament_id=excluded.tournament_id,updated_at=now();

insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,game_id,game_sport_id,status)
select gs.platform_sport_id,e.id,coalesce(gs.rule_profile_id,r.id),'game_sport',gs.id::text,gs.game_id,gs.id,'active'
from public.game_sports gs
join public.sport_engines e on e.platform_sport_id=gs.platform_sport_id
left join public.sport_rule_profiles r on r.platform_sport_id=gs.platform_sport_id and r.slug='platform-default'
where gs.platform_sport_id is not null
on conflict (context_type,context_id) do update set platform_sport_id=excluded.platform_sport_id,engine_id=excluded.engine_id,rule_profile_id=excluded.rule_profile_id,game_id=excluded.game_id,game_sport_id=excluded.game_sport_id,updated_at=now();

update public.competitions c set sport_engine_binding_id=b.id from public.sport_engine_bindings b where b.context_type='competition' and b.context_id=c.id;
update public.tournaments t set sport_engine_binding_id=b.id from public.sport_engine_bindings b where b.context_type='tournament' and b.context_id=t.id;
update public.game_sports gs set engine_binding_id=b.id from public.sport_engine_bindings b where b.context_type='game_sport' and b.context_id=gs.id::text;

-- Central attachment API used by all future competition creation flows.
create or replace function public.attach_sport_engine(
  p_context_type text,
  p_context_id text,
  p_sport_slug text,
  p_rule_profile_slug text default 'platform-default'
) returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare p public.platform_sports%rowtype; e public.sport_engines%rowtype; r public.sport_rule_profiles%rowtype; b public.sport_engine_bindings%rowtype; gs public.game_sports%rowtype;
begin
  select * into p from public.platform_sports where slug=p_sport_slug and is_active=true;
  if not found then raise exception 'Unknown platform sport: %', p_sport_slug; end if;
  select * into e from public.sport_engines where platform_sport_id=p.id;
  if not found then raise exception 'No engine registered for %', p.name; end if;
  select * into r from public.sport_rule_profiles where platform_sport_id=p.id and slug=coalesce(p_rule_profile_slug,'platform-default') and status='active' limit 1;
  if not found then raise exception 'Rule profile not found for %', p.name; end if;

  if p_context_type='competition' then
    if not private.can_manage_competition(p_context_id) then raise exception 'Competition management access required'; end if;
    insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,competition_id,created_by)
    values(p.id,e.id,r.id,'competition',p_context_id,p_context_id,auth.uid())
    on conflict(context_type,context_id) do update set platform_sport_id=excluded.platform_sport_id,engine_id=excluded.engine_id,rule_profile_id=excluded.rule_profile_id,updated_at=now()
    returning * into b;
    update public.competitions set platform_sport_id=p.id,sport=p.name,sport_engine_binding_id=b.id where id=p_context_id;
  elsif p_context_type='tournament' then
    if not private.can_manage_tournament(p_context_id) then raise exception 'Tournament management access required'; end if;
    insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,tournament_id,competition_id,created_by)
    select p.id,e.id,r.id,'tournament',t.id,t.id,t.competition_id,auth.uid() from public.tournaments t where t.id=p_context_id
    on conflict(context_type,context_id) do update set platform_sport_id=excluded.platform_sport_id,engine_id=excluded.engine_id,rule_profile_id=excluded.rule_profile_id,updated_at=now()
    returning * into b;
    update public.tournaments set platform_sport_id=p.id,sport=p.name,sport_engine_binding_id=b.id where id=p_context_id;
  elsif p_context_type='game_sport' then
    select * into gs from public.game_sports where id=p_context_id::uuid;
    if not found then raise exception 'Games sport not found'; end if;
    if not private.can_manage_game(gs.game_id) then raise exception 'Games management access required'; end if;
    update public.game_sports set platform_sport_id=p.id,rule_profile_id=r.id where id=gs.id returning * into gs;
    insert into public.sport_engine_bindings(platform_sport_id,engine_id,rule_profile_id,context_type,context_id,game_id,game_sport_id,created_by)
    values(p.id,e.id,r.id,'game_sport',gs.id::text,gs.game_id,gs.id,auth.uid())
    on conflict(context_type,context_id) do update set platform_sport_id=excluded.platform_sport_id,engine_id=excluded.engine_id,rule_profile_id=excluded.rule_profile_id,game_id=excluded.game_id,game_sport_id=excluded.game_sport_id,updated_at=now()
    returning * into b;
    update public.game_sports set engine_binding_id=b.id where id=gs.id;
  else
    raise exception 'Unsupported context type: %', p_context_type;
  end if;

  return jsonb_build_object('success',true,'binding_id',b.id,'sport',p.name,'sport_slug',p.slug,'engine_key',e.engine_key,'engine_type',e.engine_type,'engine_version',e.version,'engine_status',e.lifecycle_status,'rule_profile',r.name,'rule_profile_id',r.id);
end;
$$;

create or replace function public.resolve_sport_engine(p_context_type text,p_context_id text)
returns jsonb
language sql
stable
security definer
set search_path=public
as $$
select coalesce((
  select jsonb_build_object(
    'binding_id',b.id,
    'context_type',b.context_type,
    'context_id',b.context_id,
    'sport',jsonb_build_object('id',p.id,'slug',p.slug,'name',p.name,'icon_key',p.icon_key,'category',p.category),
    'engine',jsonb_build_object('id',e.id,'key',e.engine_key,'family',e.engine_family,'type',e.engine_type,'version',e.version,'status',e.lifecycle_status,'automation_enabled',e.automation_enabled,'capabilities',e.capabilities),
    'rule_profile',case when r.id is null then null else jsonb_build_object('id',r.id,'slug',r.slug,'name',r.name,'profile_type',r.profile_type,'source_authority',r.source_authority,'is_official',r.is_official,'competition_format',r.competition_format,'scoring_mode',r.scoring_mode,'best_of_default',r.best_of_default,'participant_mode',r.participant_mode,'rules',r.rules,'qualification_rule',r.qualification_rule) end
  )
  from public.sport_engine_bindings b
  join public.platform_sports p on p.id=b.platform_sport_id
  join public.sport_engines e on e.id=b.engine_id
  left join public.sport_rule_profiles r on r.id=b.rule_profile_id
  where b.context_type=p_context_type and b.context_id=p_context_id and b.status='active'
  limit 1
),'{}'::jsonb)
$$;

create or replace function public.get_sport_engine_catalog()
returns jsonb
language sql
stable
security definer
set search_path=public
as $$
select coalesce(jsonb_agg(jsonb_build_object(
  'id',p.id,'slug',p.slug,'name',p.name,'icon_key',p.icon_key,'category',p.category,'display_order',p.display_order,
  'engine_id',e.id,'engine_key',e.engine_key,'engine_family',e.engine_family,'engine_type',e.engine_type,'engine_version',e.version,'engine_status',e.lifecycle_status,'automation_enabled',e.automation_enabled,
  'capabilities',e.capabilities,
  'default_rule_profile_id',r.id,'default_rule_profile',r.name,'competition_format',r.competition_format,'scoring_mode',r.scoring_mode,'best_of_default',r.best_of_default,'participant_mode',r.participant_mode
) order by p.display_order),'[]'::jsonb)
from public.platform_sports p
join public.sport_engines e on e.platform_sport_id=p.id
left join public.sport_rule_profiles r on r.platform_sport_id=p.id and r.slug='platform-default' and r.status='active'
where p.is_active=true and p.is_competition_sport=true
$$;

-- Keep Games bindings synchronized when the rule profile changes.
create or replace function public.propagate_rule_profile_to_games()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
begin
  update public.game_sports
  set rule_profile_id=new.id
  where rule_profile_id=new.id;
  return new;
end;
$$;
drop trigger if exists trg_rule_profile_propagate_games on public.sport_rule_profiles;
create trigger trg_rule_profile_propagate_games
after update of rules,qualification_rule,competition_format,scoring_mode,best_of_default,participant_mode,version on public.sport_rule_profiles
for each row execute function public.propagate_rule_profile_to_games();

-- RLS: catalog is public read; platform-level mutations remain admin-only.
alter table public.platform_sports enable row level security;
alter table public.sport_engines enable row level security;
alter table public.sport_rule_profiles enable row level security;
alter table public.sport_engine_bindings enable row level security;

do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='platform_sports' and policyname='platform_sports_public_read') then
    create policy platform_sports_public_read on public.platform_sports for select to public using (is_active=true);
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='sport_engines' and policyname='sport_engines_public_read') then
    create policy sport_engines_public_read on public.sport_engines for select to public using (true);
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='sport_rule_profiles' and policyname='sport_rule_profiles_public_read') then
    create policy sport_rule_profiles_public_read on public.sport_rule_profiles for select to public using (status='active');
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='sport_engine_bindings' and policyname='sport_engine_bindings_public_read') then
    create policy sport_engine_bindings_public_read on public.sport_engine_bindings for select to public using (status='active');
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='platform_sports' and policyname='platform_sports_admin_write') then
    create policy platform_sports_admin_write on public.platform_sports for all to authenticated using (private.current_user_is_admin()) with check (private.current_user_is_admin());
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='sport_engines' and policyname='sport_engines_admin_write') then
    create policy sport_engines_admin_write on public.sport_engines for all to authenticated using (private.current_user_is_admin()) with check (private.current_user_is_admin());
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='sport_rule_profiles' and policyname='sport_rule_profiles_admin_write') then
    create policy sport_rule_profiles_admin_write on public.sport_rule_profiles for all to authenticated using (private.current_user_is_admin()) with check (private.current_user_is_admin());
  end if;
end $$;

-- Bindings are normally written through attach_sport_engine; allow managers direct access only to their own context.
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='sport_engine_bindings' and policyname='sport_engine_bindings_manager_write') then
    create policy sport_engine_bindings_manager_write on public.sport_engine_bindings for all to authenticated
    using (
      private.current_user_is_admin()
      or (context_type='competition' and private.can_manage_competition(context_id))
      or (context_type='tournament' and private.can_manage_tournament(context_id))
      or (context_type='game_sport' and game_id is not null and private.can_manage_game(game_id))
    )
    with check (
      private.current_user_is_admin()
      or (context_type='competition' and private.can_manage_competition(context_id))
      or (context_type='tournament' and private.can_manage_tournament(context_id))
      or (context_type='game_sport' and game_id is not null and private.can_manage_game(game_id))
    );
  end if;
end $$;

grant select on public.platform_sports,public.sport_engines,public.sport_rule_profiles,public.sport_engine_bindings to anon,authenticated;
grant execute on function public.get_sport_engine_catalog() to anon,authenticated;
grant execute on function public.resolve_sport_engine(text,text) to anon,authenticated;
grant execute on function public.attach_sport_engine(text,text,text,text) to authenticated;

comment on table public.platform_sports is 'Canonical SKOR sport registry. All competitions and multi-sport Games select sports from here.';
comment on table public.sport_engines is 'One reusable sport engine definition per canonical sport.';
comment on table public.sport_rule_profiles is 'Reusable configurable rule profiles for each sport engine; platform defaults are not federation certification.';
comment on table public.sport_engine_bindings is 'Connects a canonical sport engine/rule profile to any Competition, Tournament or Games sport.';
