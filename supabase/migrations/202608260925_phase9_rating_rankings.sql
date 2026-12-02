-- Phase 9: deterministic SKOR player rating engine, MOTM recommendation and rankings
create table if not exists public.rating_configurations (
  id uuid primary key default gen_random_uuid(), sport text not null default 'football', name text not null,
  description text, version integer not null, baseline_rating numeric(5,2) not null default 6.0,
  minimum_rating numeric(5,2) not null default 1.0, maximum_rating numeric(5,2) not null default 10.0,
  allow_basic_ratings boolean not null default true, minimum_minutes_for_public_rating integer not null default 1,
  minimum_minutes_for_average_rating integer not null default 15, minimum_minutes_for_leaderboard integer not null default 180,
  minimum_appearances_for_leaderboard integer not null default 3, minimum_pass_attempts_percentage integer not null default 100,
  minimum_duel_attempts_percentage integer not null default 20, minimum_shots_faced_save_percentage integer not null default 10,
  active boolean not null default false, status text not null default 'DRAFT' check (status in ('DRAFT','ACTIVE','RETIRED')),
  effective_from timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(sport, version)
);
create unique index if not exists uq_rating_config_active_sport on public.rating_configurations(sport) where active;

create table if not exists public.rating_rules (
  id uuid primary key default gen_random_uuid(), rating_configuration_id uuid not null references public.rating_configurations(id) on delete cascade,
  stat_code text not null, weight numeric(10,4) not null, per_unit numeric(10,4) not null default 1,
  threshold numeric(10,4), position_group text check(position_group is null or position_group in ('GOALKEEPER','DEFENDER','MIDFIELDER','FORWARD')),
  required_coverage text not null default 'BASIC' check(required_coverage in ('BASIC','ADVANCED')),
  cap_positive numeric(10,4), cap_negative numeric(10,4), enabled boolean not null default true, sort_order integer not null default 0,
  label text, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(rating_configuration_id, stat_code, position_group)
);

create table if not exists public.rating_configuration_audit (
  id uuid primary key default gen_random_uuid(), configuration_id uuid references public.rating_configurations(id) on delete set null,
  action text not null, actor_id uuid default auth.uid(), before_value jsonb, after_value jsonb, created_at timestamptz not null default now()
);

alter table public.player_match_ratings
  add column if not exists competition_id text,
  add column if not exists team_id text,
  add column if not exists rating_configuration_id uuid references public.rating_configurations(id) on delete set null,
  add column if not exists rating_version integer,
  add column if not exists raw_rating numeric(7,3),
  add column if not exists final_rating numeric(5,2),
  add column if not exists minutes_played integer,
  add column if not exists eligible boolean not null default false,
  add column if not exists eligibility_reason text,
  add column if not exists rating_mode text check(rating_mode is null or rating_mode in ('UNAVAILABLE','BASIC','ADVANCED')),
  add column if not exists calculation_breakdown jsonb not null default '{}'::jsonb,
  add column if not exists stats_calculation_version integer,
  add column if not exists stats_calculated_at timestamptz,
  add column if not exists status text not null default 'NOT_CALCULATED' check(status in ('NOT_CALCULATED','CURRENT','STALE','FAILED')),
  add column if not exists publication_status text not null default 'PROVISIONAL' check(publication_status in ('PROVISIONAL','FINAL','VERIFIED')),
  add column if not exists calculated_at timestamptz,
  add column if not exists position_group text;

create index if not exists idx_player_match_ratings_comp_rating on public.player_match_ratings(competition_id, final_rating desc) where eligible;
create index if not exists idx_player_match_ratings_tournament_rating on public.player_match_ratings(tournament_id, final_rating desc) where eligible;
create index if not exists idx_player_match_ratings_player on public.player_match_ratings(tournament_player_id, calculated_at desc);
create index if not exists idx_player_match_ratings_status on public.player_match_ratings(match_id,status);

create table if not exists public.match_rating_recommendations (
  id uuid primary key default gen_random_uuid(), match_id text not null references public.matches(id) on delete cascade,
  tournament_id text, competition_id text, rating_configuration_id uuid references public.rating_configurations(id), rating_version integer,
  recommended_player_id text, recommended_rating numeric(5,2), candidates jsonb not null default '[]'::jsonb,
  status text not null default 'RECOMMENDED' check(status in ('RECOMMENDED','CONFIRMED','OVERRIDDEN','NO_AWARD')),
  official_player_id text, selected_by uuid, selected_at timestamptz, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(match_id)
);

create table if not exists public.rating_calculation_audit (
  id uuid primary key default gen_random_uuid(), match_id text, tournament_player_id text, action text not null,
  rating_configuration_id uuid, rating_version integer, before_value jsonb, after_value jsonb, actor_id uuid default auth.uid(), created_at timestamptz not null default now()
);

-- Seed an understandable conservative V1. Existing active configuration is preserved.
do $$ declare cfg uuid; begin
  select id into cfg from public.rating_configurations where sport='football' and version=1;
  if cfg is null then
    insert into public.rating_configurations(sport,name,description,version,baseline_rating,minimum_rating,maximum_rating,allow_basic_ratings,active,status,effective_from)
    values('football','SKOR Football Rating','Deterministic baseline-plus-contributions player rating model.',1,6,1,10,true,
      not exists(select 1 from public.rating_configurations where sport='football' and active),
      case when not exists(select 1 from public.rating_configurations where sport='football' and active) then 'ACTIVE' else 'DRAFT' end,
      case when not exists(select 1 from public.rating_configurations where sport='football' and active) then now() else null end)
    returning id into cfg;
  end if;
  insert into public.rating_rules(rating_configuration_id,stat_code,weight,per_unit,required_coverage,cap_positive,cap_negative,sort_order,label) values
    (cfg,'goals',0.85,1,'BASIC',2.55,null,10,'Goals'),
    (cfg,'assists',0.55,1,'BASIC',1.65,null,20,'Assists'),
    (cfg,'own_goals',-0.70,1,'BASIC',null,-1.40,30,'Own goals'),
    (cfg,'yellow_cards',-0.12,1,'BASIC',null,-0.24,40,'Yellow cards'),
    (cfg,'second_yellows',-0.55,1,'BASIC',null,-0.55,50,'Second yellow dismissal'),
    (cfg,'red_cards',-0.90,1,'BASIC',null,-0.90,60,'Direct red cards'),
    (cfg,'penalties_missed',-0.45,1,'BASIC',null,-0.90,70,'Penalties missed'),
    (cfg,'penalties_saved',0.65,1,'BASIC',1.30,null,80,'Penalties saved'),
    (cfg,'shots_on_target',0.035,1,'ADVANCED',0.28,null,100,'Shots on target'),
    (cfg,'key_passes',0.045,1,'ADVANCED',0.45,null,110,'Key passes'),
    (cfg,'progressive_passes',0.012,1,'ADVANCED',0.30,null,120,'Progressive passes'),
    (cfg,'tackles_won',0.025,1,'ADVANCED',0.30,null,130,'Tackles won'),
    (cfg,'interceptions',0.03,1,'ADVANCED',0.30,null,140,'Interceptions'),
    (cfg,'recoveries',0.012,1,'ADVANCED',0.24,null,150,'Recoveries'),
    (cfg,'ground_duels_won',0.012,1,'ADVANCED',0.24,null,160,'Ground duels won'),
    (cfg,'aerial_duels_won',0.015,1,'ADVANCED',0.24,null,170,'Aerial duels won'),
    (cfg,'dribbles_completed',0.025,1,'ADVANCED',0.25,null,180,'Successful dribbles'),
    (cfg,'errors',-0.12,1,'ADVANCED',null,-0.36,190,'Errors'),
    (cfg,'errors_leading_to_shot',-0.35,1,'ADVANCED',null,-0.70,200,'Errors leading to shot'),
    (cfg,'errors_leading_to_goal',-0.80,1,'ADVANCED',null,-1.60,210,'Errors leading to goal'),
    (cfg,'goalkeeper_saves',0.04,1,'ADVANCED',0.60,null,220,'Goalkeeper saves'),
    (cfg,'clean_sheet',0.30,1,'ADVANCED',0.30,null,230,'Clean sheet')
  on conflict do nothing;
  -- Position-specific modifiers layer on top of common rules.
  insert into public.rating_rules(rating_configuration_id,stat_code,weight,per_unit,required_coverage,position_group,cap_positive,cap_negative,sort_order,label) values
    (cfg,'goalkeeper_saves',0.025,1,'ADVANCED','GOALKEEPER',0.40,null,300,'GK save modifier'),
    (cfg,'penalties_saved',0.25,1,'BASIC','GOALKEEPER',0.50,null,310,'GK penalty save modifier'),
    (cfg,'clean_sheet',0.20,1,'ADVANCED','GOALKEEPER',0.20,null,320,'GK clean sheet modifier'),
    (cfg,'clearances',0.012,1,'ADVANCED','DEFENDER',0.18,null,330,'Defender clearances'),
    (cfg,'blocks',0.018,1,'ADVANCED','DEFENDER',0.18,null,340,'Defender blocks'),
    (cfg,'key_passes',0.015,1,'ADVANCED','MIDFIELDER',0.15,null,350,'Midfielder creativity modifier'),
    (cfg,'progressive_passes',0.008,1,'ADVANCED','MIDFIELDER',0.18,null,360,'Midfielder progression modifier'),
    (cfg,'goals',0.10,1,'BASIC','FORWARD',0.30,null,370,'Forward goal modifier'),
    (cfg,'shots_on_target',0.015,1,'ADVANCED','FORWARD',0.12,null,380,'Forward shot modifier')
  on conflict do nothing;
end $$;

create or replace function private.phase9_position_group(p_position text) returns text language sql immutable as $$
  select case
    when upper(coalesce(p_position,'')) ~ '(GK|GOALKEEP)' then 'GOALKEEPER'
    when upper(coalesce(p_position,'')) ~ '(CB|LB|RB|WB|DEF)' then 'DEFENDER'
    when upper(coalesce(p_position,'')) ~ '(CM|DM|AM|MID|MF)' then 'MIDFIELDER'
    else 'FORWARD' end;
$$;

create or replace function private.phase9_stat_value(p_stats jsonb,p_code text) returns numeric language plpgsql immutable as $$
declare v text; begin
  if p_code='clean_sheet' then return case when coalesce((p_stats->>p_code)::boolean,false) then 1 else 0 end; end if;
  v:=p_stats->>p_code; if v is null or v='' then return 0; end if;
  begin return v::numeric; exception when others then return 0; end;
end $$;

create or replace function private.phase9_can_manage_config() returns boolean language sql stable security definer set search_path='' as $$ select private.current_user_is_admin(); $$;

create or replace function public.phase9_activate_rating_configuration(p_configuration_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.rating_configurations%rowtype; old public.rating_configurations%rowtype; begin
  if not private.phase9_can_manage_config() then raise exception 'Admin permission required'; end if;
  select * into c from public.rating_configurations where id=p_configuration_id for update; if not found then raise exception 'Configuration not found'; end if;
  if c.status='RETIRED' then raise exception 'Retired configuration cannot be activated'; end if;
  update public.rating_configurations set active=false,status=case when status='ACTIVE' then 'RETIRED' else status end,updated_at=now() where sport=c.sport and active and id<>c.id;
  update public.rating_configurations set active=true,status='ACTIVE',effective_from=coalesce(effective_from,now()),updated_at=now() where id=c.id returning * into c;
  insert into public.rating_configuration_audit(configuration_id,action,after_value) values(c.id,'ACTIVATED',to_jsonb(c));
  return to_jsonb(c);
end $$;

create or replace function public.phase9_clone_rating_configuration(p_configuration_id uuid,p_new_version integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare src public.rating_configurations%rowtype; dst public.rating_configurations%rowtype; begin
  if not private.phase9_can_manage_config() then raise exception 'Admin permission required'; end if;
  select * into src from public.rating_configurations where id=p_configuration_id; if not found then raise exception 'Configuration not found'; end if;
  insert into public.rating_configurations(sport,name,description,version,baseline_rating,minimum_rating,maximum_rating,allow_basic_ratings,minimum_minutes_for_public_rating,minimum_minutes_for_average_rating,minimum_minutes_for_leaderboard,minimum_appearances_for_leaderboard,minimum_pass_attempts_percentage,minimum_duel_attempts_percentage,minimum_shots_faced_save_percentage,active,status,created_by)
  values(src.sport,src.name||' v'||p_new_version,src.description,p_new_version,src.baseline_rating,src.minimum_rating,src.maximum_rating,src.allow_basic_ratings,src.minimum_minutes_for_public_rating,src.minimum_minutes_for_average_rating,src.minimum_minutes_for_leaderboard,src.minimum_appearances_for_leaderboard,src.minimum_pass_attempts_percentage,src.minimum_duel_attempts_percentage,src.minimum_shots_faced_save_percentage,false,'DRAFT',auth.uid()) returning * into dst;
  insert into public.rating_rules(rating_configuration_id,stat_code,weight,per_unit,threshold,position_group,required_coverage,cap_positive,cap_negative,enabled,sort_order,label,metadata)
  select dst.id,stat_code,weight,per_unit,threshold,position_group,required_coverage,cap_positive,cap_negative,enabled,sort_order,label,metadata from public.rating_rules where rating_configuration_id=src.id;
  insert into public.rating_configuration_audit(configuration_id,action,after_value) values(dst.id,'CLONED',to_jsonb(dst)); return to_jsonb(dst);
end $$;

create or replace function private.phase9_calculate_one(p_match_id text,p_tournament_player_id text,p_configuration_id uuid) returns public.player_match_ratings language plpgsql security definer set search_path='' as $$
declare
  s public.player_match_records%rowtype; c public.rating_configurations%rowtype; r public.rating_rules%rowtype; tp public.tournament_players%rowtype;
  pos text; mode text; raw numeric; contribution numeric; statv numeric; breakdown jsonb:='[]'::jsonb; outrow public.player_match_ratings%rowtype;
  eligible boolean; reason text; beforej jsonb;
begin
  select * into s from public.player_match_records where match_id=p_match_id and tournament_player_id=p_tournament_player_id order by last_calculated_at desc nulls last limit 1;
  if not found then raise exception 'Player match statistics not found'; end if;
  select * into c from public.rating_configurations where id=p_configuration_id; if not found then raise exception 'Rating configuration not found'; end if;
  select * into tp from public.tournament_players where id=p_tournament_player_id;
  pos:=private.phase9_position_group(coalesce(s.position_played,tp.position));
  mode:=case when s.coverage_level='ADVANCED' then 'ADVANCED' when c.allow_basic_ratings then 'BASIC' else 'UNAVAILABLE' end;
  eligible:=coalesce(s.appearance,false) and coalesce(s.minutes_played,0)>=c.minimum_minutes_for_public_rating and mode<>'UNAVAILABLE';
  reason:=case when not coalesce(s.appearance,false) then 'NO_APPEARANCE' when coalesce(s.minutes_played,0)<c.minimum_minutes_for_public_rating then 'MINIMUM_MINUTES' when mode='UNAVAILABLE' then 'COVERAGE_UNAVAILABLE' else null end;
  raw:=c.baseline_rating;
  if eligible then
    for r in select * from public.rating_rules where rating_configuration_id=c.id and enabled and (position_group is null or position_group=pos) and (required_coverage='BASIC' or mode='ADVANCED') order by sort_order,id loop
      statv:=private.phase9_stat_value(to_jsonb(s),r.stat_code);
      if r.threshold is not null and abs(statv)<r.threshold then contribution:=0; else contribution:=(statv/nullif(r.per_unit,0))*r.weight; end if;
      if contribution>0 and r.cap_positive is not null then contribution:=least(contribution,r.cap_positive); end if;
      if contribution<0 and r.cap_negative is not null then contribution:=greatest(contribution,r.cap_negative); end if;
      if contribution<>0 then breakdown:=breakdown||jsonb_build_array(jsonb_build_object('stat',r.stat_code,'label',coalesce(r.label,r.stat_code),'value',statv,'weight',r.weight,'contribution',round(contribution,3),'position_rule',r.position_group)); end if;
      raw:=raw+contribution;
    end loop;
  end if;
  select to_jsonb(x) into beforej from public.player_match_ratings x where x.match_id=p_match_id and x.tournament_player_id=p_tournament_player_id;
  insert into public.player_match_ratings(id,match_id,tournament_id,tournament_player_id,rating,rated_by,created_at,updated_at,competition_id,team_id,rating_configuration_id,rating_version,raw_rating,final_rating,minutes_played,eligible,eligibility_reason,rating_mode,calculation_breakdown,stats_calculation_version,stats_calculated_at,status,publication_status,calculated_at,position_group)
  values(gen_random_uuid()::text,p_match_id,s.tournament_id,p_tournament_player_id,round(greatest(c.minimum_rating,least(c.maximum_rating,raw)),1),auth.uid(),now(),now(),s.competition_id,s.team_id,c.id,c.version,round(raw,3),round(greatest(c.minimum_rating,least(c.maximum_rating,raw)),2),s.minutes_played,eligible,reason,mode,jsonb_build_object('baseline',c.baseline_rating,'contributions',breakdown,'raw',round(raw,3),'final',round(greatest(c.minimum_rating,least(c.maximum_rating,raw)),2)),s.calculation_version,s.last_calculated_at,'CURRENT','PROVISIONAL',now(),pos)
  on conflict(match_id,tournament_player_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,team_id=excluded.team_id,rating=excluded.rating,rated_by=auth.uid(),updated_at=now(),rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,raw_rating=excluded.raw_rating,final_rating=excluded.final_rating,minutes_played=excluded.minutes_played,eligible=excluded.eligible,eligibility_reason=excluded.eligibility_reason,rating_mode=excluded.rating_mode,calculation_breakdown=excluded.calculation_breakdown,stats_calculation_version=excluded.stats_calculation_version,stats_calculated_at=excluded.stats_calculated_at,status='CURRENT',calculated_at=now(),position_group=excluded.position_group
  returning * into outrow;
  update public.player_match_records set rating=outrow.final_rating,rating_confidence=case when mode='ADVANCED' then 'advanced' when mode='BASIC' then 'basic' else 'no_rating' end where id=s.id;
  insert into public.rating_calculation_audit(match_id,tournament_player_id,action,rating_configuration_id,rating_version,before_value,after_value) values(p_match_id,p_tournament_player_id,'RATING_RECALCULATED',c.id,c.version,beforej,to_jsonb(outrow));
  return outrow;
end $$;

create or replace function public.recalculate_player_match_rating(p_match_id text,p_tournament_player_id text,p_configuration_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg uuid; r public.player_match_ratings%rowtype; begin
  if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if;
  cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if;
  if cfg is null then raise exception 'No active rating configuration'; end if;
  r:=private.phase9_calculate_one(p_match_id,p_tournament_player_id,cfg); return to_jsonb(r);
end $$;

create or replace function public.recalculate_match_ratings(p_match_id text,p_configuration_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg uuid; p record; countn int:=0; m public.matches%rowtype; candidates jsonb; topid text; toprating numeric; begin
  if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if;
  select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if;
  cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if;
  for p in select distinct tournament_player_id from public.player_match_records where match_id=p_match_id and tournament_player_id is not null loop perform private.phase9_calculate_one(p_match_id,p.tournament_player_id,cfg); countn:=countn+1; end loop;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.final_rating desc,x.minutes_played desc,x.tournament_player_id),'[]'::jsonb) into candidates from (select tournament_player_id,final_rating,minutes_played,position_group from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 3) x;
  select tournament_player_id,final_rating into topid,toprating from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 1;
  insert into public.match_rating_recommendations(match_id,tournament_id,competition_id,rating_configuration_id,rating_version,recommended_player_id,recommended_rating,candidates,status,updated_at)
  select m.id,m.tournament_id,m.competition_id,cfg,c.version,topid,toprating,candidates,case when topid is null then 'NO_AWARD' else 'RECOMMENDED' end,now() from public.rating_configurations c where c.id=cfg
  on conflict(match_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,recommended_player_id=excluded.recommended_player_id,recommended_rating=excluded.recommended_rating,candidates=excluded.candidates,status=case when public.match_rating_recommendations.status in ('CONFIRMED','OVERRIDDEN') then public.match_rating_recommendations.status else excluded.status end,updated_at=now();
  return jsonb_build_object('match_id',p_match_id,'ratings_calculated',countn,'recommendation',topid,'recommended_rating',toprating,'configuration_id',cfg);
end $$;

create or replace function public.get_match_ratings(p_match_id text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('player_id',r.tournament_player_id,'player_name',coalesce(tp.display_name,pm.player_name),'team_id',r.team_id,'rating',r.final_rating,'mode',r.rating_mode,'eligible',r.eligible,'minutes',r.minutes_played,'position_group',r.position_group,'publication_status',r.publication_status) order by r.final_rating desc nulls last,r.minutes_played desc),'[]'::jsonb)
 from public.player_match_ratings r left join public.tournament_players tp on tp.id=r.tournament_player_id left join public.player_match_records pm on pm.match_id=r.match_id and pm.tournament_player_id=r.tournament_player_id
 where r.match_id=p_match_id and r.status='CURRENT';
$$;

create or replace function public.get_player_rating_diagnostics(p_match_id text,p_player_id text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.player_match_ratings%rowtype; begin
  if auth.uid() is null or not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if;
  select * into r from public.player_match_ratings where match_id=p_match_id and tournament_player_id=p_player_id; if not found then return null; end if;
  return jsonb_build_object('match_id',p_match_id,'player_id',p_player_id,'stats_version',r.stats_calculation_version,'stats_calculated_at',r.stats_calculated_at,'rating_version',r.rating_version,'configuration_id',r.rating_configuration_id,'eligibility',r.eligible,'eligibility_reason',r.eligibility_reason,'rating_mode',r.rating_mode,'raw_rating',r.raw_rating,'final_rating',r.final_rating,'state',r.status,'breakdown',r.calculation_breakdown);
end $$;

create or replace function public.confirm_match_motm(p_match_id text,p_player_id text,p_notes text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; tp public.tournament_players%rowtype; rec public.match_rating_recommendations%rowtype; st text; begin
  if auth.uid() is null or not (private.current_user_is_admin() or private.can_manage_match(p_match_id)) then raise exception 'Permission denied'; end if;
  select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
  select * into tp from public.tournament_players where id=p_player_id; if not found then raise exception 'Player not found'; end if;
  if not exists(select 1 from public.player_match_records where match_id=p_match_id and tournament_player_id=p_player_id and appearance) then raise exception 'Player did not appear in match'; end if;
  select * into rec from public.match_rating_recommendations where match_id=p_match_id;
  st:=case when rec.recommended_player_id is null or rec.recommended_player_id=p_player_id then 'CONFIRMED' else 'OVERRIDDEN' end;
  update public.matches set man_of_match_player_id=p_player_id,man_of_match_name=tp.display_name,updated_at=now() where id=p_match_id;
  insert into public.match_rating_recommendations(match_id,tournament_id,competition_id,recommended_player_id,status,official_player_id,selected_by,selected_at,notes)
  values(p_match_id,m.tournament_id,m.competition_id,p_player_id,st,p_player_id,auth.uid(),now(),p_notes)
  on conflict(match_id) do update set status=st,official_player_id=p_player_id,selected_by=auth.uid(),selected_at=now(),notes=p_notes,updated_at=now();
  insert into public.rating_calculation_audit(match_id,tournament_player_id,action,after_value) values(p_match_id,p_player_id,'MOTM_'||st,jsonb_build_object('official_player_id',p_player_id,'recommended_player_id',rec.recommended_player_id,'notes',p_notes));
  return jsonb_build_object('match_id',p_match_id,'official_player_id',p_player_id,'status',st,'recommended_player_id',rec.recommended_player_id);
end $$;

create or replace view public.competition_player_rating_summary as
select r.tournament_id,r.competition_id,r.tournament_player_id,max(tp.display_name) player_name,max(tp.team_id) team_id,
 count(*) filter(where r.eligible and r.final_rating is not null)::int rated_appearances,
 coalesce(sum(r.minutes_played) filter(where r.eligible),0)::int rated_minutes,
 round(avg(r.final_rating) filter(where r.eligible),2) average_rating,
 max(r.final_rating) filter(where r.eligible) highest_rating,
 coalesce((select count(*)::int from public.match_player_awards a where a.tournament_player_id=r.tournament_player_id and a.award_type='motm' and a.is_verified),0) motm_awards,
 max(r.rating_version) rating_version
from public.player_match_ratings r join public.tournament_players tp on tp.id=r.tournament_player_id
where r.status='CURRENT' group by r.tournament_id,r.competition_id,r.tournament_player_id;

create or replace function public.get_player_form(p_player_id text,p_limit integer default 5) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('player_id',p_player_id,'ratings',coalesce(jsonb_agg(final_rating order by calculated_at desc),'[]'::jsonb),'average',round(avg(final_rating),2)) from (select final_rating,calculated_at from public.player_match_ratings where tournament_player_id=p_player_id and status='CURRENT' and eligible and final_rating is not null order by calculated_at desc limit greatest(1,least(coalesce(p_limit,5),10))) x;
$$;

create or replace function public.get_competition_player_rankings(p_tournament_id text,p_limit integer default 50) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg public.rating_configurations%rowtype; outj jsonb; begin
 select * into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.rank),'[]'::jsonb) into outj from (
   select row_number() over(order by s.average_rating desc,s.rated_appearances desc,s.rated_minutes desc,s.highest_rating desc,s.tournament_player_id)::int rank,s.*
   from public.competition_player_rating_summary s where s.tournament_id=p_tournament_id and s.rated_appearances>=coalesce(cfg.minimum_appearances_for_leaderboard,3) and s.rated_minutes>=coalesce(cfg.minimum_minutes_for_leaderboard,180) order by average_rating desc limit greatest(1,least(coalesce(p_limit,50),200))
 ) q; return outj;
end $$;

create or replace function public.get_competition_advanced_leaderboard(p_tournament_id text,p_code text,p_limit integer default 25) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg public.rating_configurations%rowtype; outj jsonb; code text:=upper(trim(p_code)); begin
 select * into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1;
 if code='RATING' then return public.get_competition_player_rankings(p_tournament_id,p_limit); end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.rank),'[]'::jsonb) into outj from (
  select row_number() over(order by metric desc, minutes desc, tournament_player_id)::int rank,z.* from (
   select pm.tournament_player_id,max(pm.player_name) player_name,max(pm.team_id) team_id,sum(coalesce(pm.minutes_played,0))::int minutes,
    case code
      when 'GOALS' then sum(coalesce(pm.goals,0))::numeric
      when 'ASSISTS' then sum(coalesce(pm.assists,0))::numeric
      when 'KEY_PASSES' then sum(coalesce(pm.key_passes,0))::numeric
      when 'TACKLES_WON' then sum(coalesce(pm.tackles_won,0))::numeric
      when 'INTERCEPTIONS' then sum(coalesce(pm.interceptions,0))::numeric
      when 'RECOVERIES' then sum(coalesce(pm.recoveries,0))::numeric
      when 'DRIBBLES_SUCCESSFUL' then sum(coalesce(pm.dribbles_completed,0))::numeric
      when 'GROUND_DUELS_WON' then sum(coalesce(pm.ground_duels_won,0))::numeric
      when 'AERIAL_DUELS_WON' then sum(coalesce(pm.aerial_duels_won,0))::numeric
      when 'SAVES' then sum(coalesce(pm.goalkeeper_saves,0))::numeric
      when 'PASS_ACCURACY' then case when sum(coalesce(pm.passes_attempted,0))>=cfg.minimum_pass_attempts_percentage then round(100.0*sum(coalesce(pm.passes_completed,0))/nullif(sum(coalesce(pm.passes_attempted,0)),0),2) end
      when 'GROUND_DUEL_PCT' then case when sum(coalesce(pm.ground_duels,0))>=cfg.minimum_duel_attempts_percentage then round(100.0*sum(coalesce(pm.ground_duels_won,0))/nullif(sum(coalesce(pm.ground_duels,0)),0),2) end
      when 'AERIAL_DUEL_PCT' then case when sum(coalesce(pm.aerial_duels,0))>=cfg.minimum_duel_attempts_percentage then round(100.0*sum(coalesce(pm.aerial_duels_won,0))/nullif(sum(coalesce(pm.aerial_duels,0)),0),2) end
      when 'SAVE_PCT' then case when sum(coalesce(pm.shots_on_target_faced,0))>=cfg.minimum_shots_faced_save_percentage then round(100.0*sum(coalesce(pm.goalkeeper_saves,0))/nullif(sum(coalesce(pm.shots_on_target_faced,0)),0),2) end
      when 'GOALS_PER90' then case when sum(coalesce(pm.minutes_played,0))>=cfg.minimum_minutes_for_leaderboard then round(90.0*sum(coalesce(pm.goals,0))/nullif(sum(coalesce(pm.minutes_played,0)),0),2) end
      when 'ASSISTS_PER90' then case when sum(coalesce(pm.minutes_played,0))>=cfg.minimum_minutes_for_leaderboard then round(90.0*sum(coalesce(pm.assists,0))/nullif(sum(coalesce(pm.minutes_played,0)),0),2) end
      when 'KEY_PASSES_PER90' then case when sum(coalesce(pm.minutes_played,0))>=cfg.minimum_minutes_for_leaderboard then round(90.0*sum(coalesce(pm.key_passes,0))/nullif(sum(coalesce(pm.minutes_played,0)),0),2) end
      else null end metric
   from public.player_match_records pm where pm.tournament_id=p_tournament_id and pm.appearance group by pm.tournament_player_id
  ) z where metric is not null order by metric desc limit greatest(1,least(coalesce(p_limit,25),200))
 ) q; return outj;
end $$;

create or replace function public.get_competition_ranking_diagnostics(p_tournament_id text,p_player_a text,p_player_b text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.competition_player_rating_summary%rowtype; b public.competition_player_rating_summary%rowtype; begin
 if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin permission required'; end if;
 select * into a from public.competition_player_rating_summary where tournament_id=p_tournament_id and tournament_player_id=p_player_a;
 select * into b from public.competition_player_rating_summary where tournament_id=p_tournament_id and tournament_player_id=p_player_b;
 return jsonb_build_object('player_a',to_jsonb(a),'player_b',to_jsonb(b),'tie_break_order',jsonb_build_array('average_rating desc','rated_appearances desc','rated_minutes desc','highest_rating desc','player_id'));
end $$;

-- Keep old cache columns aligned with deterministic match ratings.
create or replace function private.phase9_refresh_tournament_rating(p_player_id text) returns void language plpgsql security definer set search_path='' as $$ begin
 update public.tournament_players tp set avg_rating=coalesce(x.avg_rating,0),rating_count=coalesce(x.cnt,0)
 from (select round(avg(final_rating),2) avg_rating,count(*)::int cnt from public.player_match_ratings where tournament_player_id=p_player_id and status='CURRENT' and eligible and final_rating is not null) x where tp.id=p_player_id;
end $$;
create or replace function public.phase9_rating_cache_trigger() returns trigger language plpgsql security definer set search_path='' as $$ begin if tg_op in ('UPDATE','DELETE') then perform private.phase9_refresh_tournament_rating(old.tournament_player_id); end if; if tg_op in ('INSERT','UPDATE') then perform private.phase9_refresh_tournament_rating(new.tournament_player_id); end if; return coalesce(new,old); end $$;
drop trigger if exists trg_phase9_rating_cache on public.player_match_ratings; create trigger trg_phase9_rating_cache after insert or update or delete on public.player_match_ratings for each row execute function public.phase9_rating_cache_trigger();

-- Mark ratings stale when Phase 8 derived player stats change, without recalculating the whole competition on every pass.
create or replace function private.phase9_mark_rating_stale() returns trigger language plpgsql security definer set search_path='' as $$ begin update public.player_match_ratings set status='STALE',updated_at=now() where match_id=new.match_id and tournament_player_id=new.tournament_player_id and (stats_calculation_version is distinct from new.calculation_version or stats_calculated_at is distinct from new.last_calculated_at); return new; end $$;
drop trigger if exists trg_phase9_stale_from_stats on public.player_match_records; create trigger trg_phase9_stale_from_stats after update of last_calculated_at,calculation_version on public.player_match_records for each row execute function private.phase9_mark_rating_stale();

alter table public.rating_configurations enable row level security; alter table public.rating_rules enable row level security; alter table public.rating_configuration_audit enable row level security; alter table public.match_rating_recommendations enable row level security; alter table public.rating_calculation_audit enable row level security;

drop policy if exists rating_config_public_active on public.rating_configurations; create policy rating_config_public_active on public.rating_configurations for select using(active or private.current_user_is_admin());
drop policy if exists rating_rules_public_active on public.rating_rules; create policy rating_rules_public_active on public.rating_rules for select using(exists(select 1 from public.rating_configurations c where c.id=rating_configuration_id and (c.active or private.current_user_is_admin())));
drop policy if exists rating_config_audit_admin on public.rating_configuration_audit; create policy rating_config_audit_admin on public.rating_configuration_audit for select using(private.current_user_is_admin());
drop policy if exists match_rating_recommendations_read on public.match_rating_recommendations; create policy match_rating_recommendations_read on public.match_rating_recommendations for select using(private.current_user_is_admin() or private.can_manage_match(match_id) or exists(select 1 from public.matches m where m.id=match_id and lower(coalesce(m.status,'')) in ('completed','ended','finished','full time','full-time','ft','closed')));
drop policy if exists rating_calc_audit_admin on public.rating_calculation_audit; create policy rating_calc_audit_admin on public.rating_calculation_audit for select using(private.current_user_is_admin());

revoke insert,update,delete on public.rating_configurations,public.rating_rules,public.rating_configuration_audit,public.match_rating_recommendations,public.rating_calculation_audit from anon,authenticated;
revoke insert,update,delete on public.player_match_ratings from anon,authenticated;
grant select on public.rating_configurations,public.rating_rules,public.match_rating_recommendations,public.player_match_ratings,public.competition_player_rating_summary to anon,authenticated;
grant execute on function public.get_match_ratings(text),public.get_player_form(text,integer),public.get_competition_player_rankings(text,integer),public.get_competition_advanced_leaderboard(text,text,integer) to anon,authenticated;
grant execute on function public.recalculate_match_ratings(text,uuid),public.recalculate_player_match_rating(text,text,uuid),public.confirm_match_motm(text,text,text),public.get_player_rating_diagnostics(text,text),public.phase9_activate_rating_configuration(uuid),public.phase9_clone_rating_configuration(uuid,integer),public.get_competition_ranking_diagnostics(text,text,text) to authenticated;
revoke execute on function public.recalculate_match_ratings(text,uuid),public.recalculate_player_match_rating(text,text,uuid),public.confirm_match_motm(text,text,text),public.get_player_rating_diagnostics(text,text),public.phase9_activate_rating_configuration(uuid),public.phase9_clone_rating_configuration(uuid,integer),public.get_competition_ranking_diagnostics(text,text,text) from anon;

-- Realtime only for public derived ratings/recommendations; diagnostics/config drafts remain private.
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='player_match_ratings') then alter publication supabase_realtime add table public.player_match_ratings; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_rating_recommendations') then alter publication supabase_realtime add table public.match_rating_recommendations; end if;
end $$;
