-- SKOR Africa V66.9, production hardening Phases A-E.
-- Canonical match event identity, canonical event deletion, atomic standings,
-- competition-specific ranking, adjustments, group partitioning and Phase 3-12 wiring.

alter table public.standings add column if not exists rank_position integer;
alter table public.standings add column if not exists points_adjustment integer not null default 0;
alter table public.standings add column if not exists ranking_detail jsonb not null default '{}'::jsonb;
alter table public.standings add column if not exists group_name text;

create table if not exists public.standings_adjustments (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  team_id text not null references public.teams(id) on delete cascade,
  points_delta integer not null,
  reason text not null,
  status text not null default 'APPROVED' check (status in ('PENDING','APPROVED','REVOKED')),
  effective_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists idx_standings_adjustments_tournament_team on public.standings_adjustments(tournament_id,team_id,status);
alter table public.standings_adjustments enable row level security;
drop policy if exists standings_adjustments_read on public.standings_adjustments;
create policy standings_adjustments_read on public.standings_adjustments for select to authenticated using (true);
drop policy if exists standings_adjustments_manage on public.standings_adjustments;
create policy standings_adjustments_manage on public.standings_adjustments for all to authenticated
  using (private.can_manage_tournament(tournament_id))
  with check (private.can_manage_tournament(tournament_id));

-- match_assignments must be attached to an actual canonical match.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname='match_assignments_match_id_fkey'
  ) then
    alter table public.match_assignments
      add constraint match_assignments_match_id_fkey foreign key(match_id)
      references public.matches(id) on delete cascade not valid;
    alter table public.match_assignments validate constraint match_assignments_match_id_fkey;
  end if;
end $$;

-- Realtime is required for operational state, lineups and official document availability.
do $$
begin
  begin alter publication supabase_realtime add table public.match_lineup_submissions; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.match_report_documents; exception when duplicate_object then null; end;
end $$;

create or replace function public.record_match_event_internal(
  p_match_id text,p_team_id text,p_player_id text,p_profile_id text,p_player_name text,
  p_related_player_id text,p_related_player_name text,p_event_type text,p_minute integer,
  p_mutation_id uuid,p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.matches%rowtype; ev public.match_events%rowtype;
begin
 if p_match_id is null or p_event_type is null then raise exception 'match_id and event_type are required'; end if;
 select * into m from public.matches where id=p_match_id for update; if not found then raise exception 'Match not found'; end if;
 if p_team_id is not null and p_team_id not in(m.home_team_id,m.away_team_id) then raise exception 'Team is not part of this match'; end if;
 if p_mutation_id is not null then
   select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1;
   if found then return to_jsonb(ev)||jsonb_build_object('idempotent_replay',true,'home_score',m.home_score,'away_score',m.away_score); end if;
 end if;
 insert into public.match_events(match_id,tournament_id,competition_id,season_id,team_id,player_id,profile_id,player_name,related_player_id,related_player_name,event_type,minute,status,source_system,metadata,mutation_id)
 values(m.id,m.tournament_id,m.competition_id,m.season_id,p_team_id,p_player_id,p_profile_id,p_player_name,p_related_player_id,p_related_player_name,lower(trim(p_event_type)),greatest(coalesce(p_minute,0),0),'approved','SKOR_MANAGED_EVENT',coalesce(p_metadata,'{}'::jsonb),p_mutation_id)
 returning * into ev;
 if lower(trim(p_event_type)) in('goal','penalty_goal','own_goal') then perform private.phase5_recalculate_score(p_match_id); end if;
 perform private.rebuild_player_match_records(p_match_id);
 select * into m from public.matches where id=p_match_id;
 return to_jsonb(ev)||jsonb_build_object('idempotent_replay',false,'home_score',m.home_score,'away_score',m.away_score);
exception when unique_violation then
 if p_mutation_id is not null then
   select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1;
   if found then select * into m from public.matches where id=p_match_id; return to_jsonb(ev)||jsonb_build_object('idempotent_replay',true,'home_score',m.home_score,'away_score',m.away_score); end if;
 end if;
 raise;
end$function$;
revoke all on function public.record_match_event_internal(text,text,text,text,text,text,text,text,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.record_match_event_internal(text,text,text,text,text,text,text,text,integer,uuid,jsonb) to service_role;

create or replace function public.delete_match_event_internal(p_event_id text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare ev public.match_events%rowtype; m public.matches%rowtype; out jsonb;
begin
  select * into ev from public.match_events where id=p_event_id for update;
  if not found then raise exception 'Match event not found'; end if;
  select * into m from public.matches where id=ev.match_id for update;
  if not found then raise exception 'Match not found'; end if;
  delete from public.match_events where id=p_event_id;
  if lower(coalesce(ev.event_type,'')) in ('goal','penalty_goal','own_goal') then perform private.phase5_recalculate_score(ev.match_id); end if;
  perform private.rebuild_player_match_records(ev.match_id);
  if lower(coalesce(m.status,''))='completed' and m.tournament_id is not null then perform private.recalculate_standings_core(m.tournament_id,'event_deleted'); end if;
  select jsonb_build_object('success',true,'deleted_event',to_jsonb(ev),'home_score',home_score,'away_score',away_score) into out from public.matches where id=ev.match_id;
  return out;
end$function$;
revoke all on function public.delete_match_event_internal(text) from public,anon,authenticated;
grant execute on function public.delete_match_event_internal(text) to service_role;

-- Canonical standings engine. Completed group/league matches only. Knockout rounds do not contaminate
-- group tables. Adjustments are applied after base match points. Ranking is partitioned per group.
create or replace function private.recalculate_standings_core(p_tournament_id text,p_reason text default 'automatic'::text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments%rowtype; w int; d int; l int; ct int:=0; rw int:=0; typ text; gm boolean:=false;
begin
  if p_tournament_id is null then raise exception 'tournament_id required'; end if;
  perform pg_advisory_xact_lock(hashtext('skor-standings:'||p_tournament_id));
  select * into t from public.tournaments where id=p_tournament_id; if not found then raise exception 'Tournament not found'; end if;
  typ:=lower(trim(coalesce(t.tournament_type,''))); w:=coalesce(t.victory_points,3); d:=coalesce(t.draw_points,1); l:=coalesce(t.defeat_points,0);
  gm:=typ like '%group%' or typ like '%round robin%';
  if typ like '%knockout%' and not gm and typ not like '%league%' then delete from public.standings where tournament_id=p_tournament_id; return jsonb_build_object('success',true,'skipped',true,'rows',0,'reason','pure_knockout'); end if;

  create temporary table if not exists pg_temp.skcalc(team_id text primary key,team_name text,group_name text,played int,won int,drawn int,lost int,gf int,ga int,base_points int,adjustment int,forfeits int) on commit drop;
  truncate pg_temp.skcalc;
  insert into pg_temp.skcalc
  select tm.id,tm.name,case when gm then (select coalesce(max(nullif(m.group_name,'')),max(case when lower(coalesce(m.stage,'')) like 'group%' then m.stage end)) from public.matches m where m.tournament_id=p_tournament_id and tm.id in(m.home_team_id,m.away_team_id)) else null end,0,0,0,0,0,0,0,0,0
  from public.teams tm where tm.tournament_id=p_tournament_id on conflict(team_id) do update set team_name=excluded.team_name,group_name=excluded.group_name;

  with eligible as (
    select * from public.matches where tournament_id=p_tournament_id and lower(coalesce(status,''))='completed'
      and (not gm or lower(coalesce(stage,'group')) in('group','group stage','league','round robin','round_robin') or group_name is not null)
  ),x as (
    select home_team_id team_id,home_team_name team_name,coalesce(nullif(group_name,''),case when lower(coalesce(stage,'')) like 'group%' then stage end) grp,(home_score>away_score)::int won,(home_score=away_score)::int drawn,(home_score<away_score)::int lost,coalesce(home_score,0) gf,coalesce(away_score,0) ga,case when lower(coalesce(result_type,''))='walkover' and home_score<away_score then 1 else 0 end forfeits from eligible
    union all
    select away_team_id,away_team_name,coalesce(nullif(group_name,''),case when lower(coalesce(stage,'')) like 'group%' then stage end),(away_score>home_score)::int,(away_score=home_score)::int,(away_score<home_score)::int,coalesce(away_score,0),coalesce(home_score,0),case when lower(coalesce(result_type,''))='walkover' and away_score<home_score then 1 else 0 end from eligible
  ),a as (
    select team_id,max(team_name) team_name,max(grp) grp,count(*)::int played,sum(won)::int won,sum(drawn)::int drawn,sum(lost)::int lost,sum(gf)::int gf,sum(ga)::int ga,sum(won*w+drawn*d+lost*l)::int base_points,sum(forfeits)::int forfeits from x where team_id is not null group by team_id
  )
  insert into pg_temp.skcalc select a.team_id,a.team_name,a.grp,a.played,a.won,a.drawn,a.lost,a.gf,a.ga,a.base_points,0,a.forfeits from a
  on conflict(team_id) do update set team_name=excluded.team_name,group_name=coalesce(excluded.group_name,pg_temp.skcalc.group_name),played=excluded.played,won=excluded.won,drawn=excluded.drawn,lost=excluded.lost,gf=excluded.gf,ga=excluded.ga,base_points=excluded.base_points,forfeits=excluded.forfeits;

  update pg_temp.skcalc c set adjustment=coalesce(x.delta,0) from (select team_id,sum(points_delta)::int delta from public.standings_adjustments where tournament_id=p_tournament_id and status='APPROVED' group by team_id)x where x.team_id=c.team_id;
  select count(*) into ct from public.matches where tournament_id=p_tournament_id and lower(coalesce(status,''))='completed' and (not gm or lower(coalesce(stage,'group')) in('group','group stage','league','round robin','round_robin') or group_name is not null);
  delete from public.standings where tournament_id=p_tournament_id;

  with base as (select c.*,(c.base_points+c.adjustment) final_points,(c.gf-c.ga) gd from pg_temp.skcalc c),
  h2h as (
    select b.team_id,coalesce(sum(case when m.home_team_id=b.team_id and m.home_score>m.away_score then w when m.away_team_id=b.team_id and m.away_score>m.home_score then w when m.home_score=m.away_score then d else l end),0)::int h2h_points,
    coalesce(sum(case when m.home_team_id=b.team_id then m.home_score-m.away_score else m.away_score-m.home_score end),0)::int h2h_gd,
    coalesce(sum(case when m.home_team_id=b.team_id then m.home_score else m.away_score end),0)::int h2h_gf
    from base b left join public.matches m on m.tournament_id=p_tournament_id and lower(coalesce(m.status,''))='completed' and b.team_id in(m.home_team_id,m.away_team_id)
      and exists(select 1 from base o where o.team_id<>b.team_id and o.team_id in(m.home_team_id,m.away_team_id) and o.final_points=b.final_points and o.gd=b.gd and o.gf=b.gf and (not gm or coalesce(o.group_name,'')=coalesce(b.group_name,'')))
      and (not gm or lower(coalesce(m.stage,'group')) in('group','group stage','league','round robin','round_robin') or m.group_name is not null)
    group by b.team_id
  ),ranked as (
    select b.*,h.h2h_points,h.h2h_gd,h.h2h_gf,row_number() over(partition by case when gm then coalesce(b.group_name,'__UNGROUPED__') else '__ALL__' end order by b.final_points desc,b.gd desc,b.gf desc,h.h2h_points desc,h.h2h_gd desc,h.h2h_gf desc,b.team_name asc)::int rank_position from base b join h2h h using(team_id)
  )
  insert into public.standings(tournament_id,season_id,competition_id,team_id,team_name,group_name,played,won,drawn,lost,goals_for,goals_against,goal_difference,points,forfeits,rank_position,points_adjustment,ranking_detail,updated_at)
  select p_tournament_id,t.season_id,t.competition_id,team_id,team_name,group_name,played,won,drawn,lost,gf,ga,gd,final_points,forfeits,rank_position,adjustment,jsonb_build_object('base_points',base_points,'adjustment',adjustment,'h2h_points',h2h_points,'h2h_gd',h2h_gd,'h2h_gf',h2h_gf,'group_name',group_name,'criteria',coalesce(t.ranking_criteria,'[]'::jsonb)),now() from ranked;
  get diagnostics rw=row_count;
  insert into public.standings_recalculation_runs(tournament_id,reason,rows_written,completed_matches) values(p_tournament_id,p_reason,rw,ct);
  return jsonb_build_object('success',true,'tournament_id',p_tournament_id,'rows',rw,'completed_matches',ct,'win_points',w,'draw_points',d,'loss_points',l,'group_mode',gm,'adjustments_enabled',true,'head_to_head_enabled',true,'group_partitioning',gm);
end$function$;

-- Keep only the atomic canonical match-trigger path. The old trigger used a legacy calculator and
-- could overwrite point adjustments or group rankings after the new trigger had already run.
drop trigger if exists trg_match_auto_recalculate_standings on public.matches;
