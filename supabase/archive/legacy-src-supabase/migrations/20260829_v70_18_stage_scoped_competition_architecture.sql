-- V70.18: stage-scoped competition architecture hardening
-- Purpose: prevent League / Group / Knockout standings contamination while
-- preserving all existing tournament, match-centre, lineup and result flows.

alter table public.tournament_stages
  add column if not exists competition_id text,
  add column if not exists season_id text,
  add column if not exists format text,
  add column if not exists zone_name text,
  add column if not exists division_name text;

alter table public.matches
  add column if not exists stage_type text,
  add column if not exists matchweek integer,
  add column if not exists zone_name text,
  add column if not exists division_name text,
  add column if not exists home_score_90 integer,
  add column if not exists away_score_90 integer,
  add column if not exists home_score_et integer,
  add column if not exists away_score_et integer;

alter table public.standings
  add column if not exists stage_id text,
  add column if not exists stage_type text,
  add column if not exists zone_name text,
  add column if not exists division_name text;

create index if not exists idx_tournament_stages_scope
  on public.tournament_stages(tournament_id, stage_order, stage_type);

create index if not exists idx_matches_stage_scope
  on public.matches(tournament_id, stage_id, stage_type, matchweek);

create index if not exists idx_matches_zone_scope
  on public.matches(tournament_id, zone_name, division_name)
  where zone_name is not null or division_name is not null;

create index if not exists idx_standings_stage_scope
  on public.standings(tournament_id, stage_id, stage_type, group_name);

-- Existing legacy standings remain valid as tournament-level snapshots.
-- New stage-scoped rows get a separate uniqueness boundary.
create unique index if not exists standings_unique_tournament_stage_team
  on public.standings(tournament_id, stage_id, team_id)
  where tournament_id is not null and stage_id is not null;

-- Backfill stage metadata on matches where stage_id already exists.
update public.matches m
set stage_type = lower(coalesce(nullif(m.stage_type,''), ts.stage_type)),
    zone_name = coalesce(m.zone_name, ts.zone_name),
    division_name = coalesce(m.division_name, ts.division_name)
from public.tournament_stages ts
where m.stage_id = ts.id
  and (m.stage_type is null or m.stage_type = '' or m.zone_name is null or m.division_name is null);

-- Preserve the existing final score while making regulation-time score explicit
-- for completed matches that did not use penalties or extra time.
update public.matches
set home_score_90 = coalesce(home_score_90, home_score),
    away_score_90 = coalesce(away_score_90, away_score)
where lower(coalesce(status,'')) in ('completed','full time','full_time','ft')
  and coalesce(went_to_pens,false) = false
  and nullif(trim(coalesce(extra_time_score,'')),'') is null;

create or replace function public.v70_18_recalculate_stage_standings(
  p_tournament_id text,
  p_stage_id text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage public.tournament_stages%rowtype;
  v_t public.tournaments%rowtype;
  v_stage_type text;
  v_rows integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into v_t from public.tournaments where id = p_tournament_id;
  if not found then raise exception 'Tournament not found'; end if;

  select * into v_stage
  from public.tournament_stages
  where id = p_stage_id and tournament_id = p_tournament_id;
  if not found then raise exception 'Stage not found'; end if;

  v_stage_type := lower(coalesce(v_stage.stage_type,''));
  if v_stage_type not in ('league','group','qualifying','qualification') then
    return jsonb_build_object(
      'success', true,
      'skipped', true,
      'stage_id', p_stage_id,
      'stage_type', v_stage_type,
      'message', 'Knockout/final stages do not generate a league table.'
    );
  end if;

  delete from public.standings
  where tournament_id = p_tournament_id and stage_id = p_stage_id;

  with eligible_matches as (
    select *
    from public.matches
    where tournament_id = p_tournament_id
      and stage_id = p_stage_id
      and lower(coalesce(status,'')) in ('completed','full time','full_time','ft')
      and home_team_id is not null
      and away_team_id is not null
  ), team_rows as (
    select home_team_id as team_id, home_team_name as team_name,
           coalesce(group_name,'') as group_name,
           coalesce(zone_name,'') as zone_name,
           coalesce(division_name,'') as division_name,
           1 as played,
           case when coalesce(home_score,0) > coalesce(away_score,0) then 1 else 0 end as won,
           case when coalesce(home_score,0) = coalesce(away_score,0) then 1 else 0 end as drawn,
           case when coalesce(home_score,0) < coalesce(away_score,0) then 1 else 0 end as lost,
           coalesce(home_score,0) as gf,
           coalesce(away_score,0) as ga,
           case when coalesce(home_score,0) > coalesce(away_score,0) then coalesce(v_t.victory_points,3)
                when coalesce(home_score,0) = coalesce(away_score,0) then coalesce(v_t.draw_points,1)
                else coalesce(v_t.defeat_points,0) end as pts
    from eligible_matches
    union all
    select away_team_id, away_team_name,
           coalesce(group_name,''), coalesce(zone_name,''), coalesce(division_name,''),
           1,
           case when coalesce(away_score,0) > coalesce(home_score,0) then 1 else 0 end,
           case when coalesce(away_score,0) = coalesce(home_score,0) then 1 else 0 end,
           case when coalesce(away_score,0) < coalesce(home_score,0) then 1 else 0 end,
           coalesce(away_score,0),
           coalesce(home_score,0),
           case when coalesce(away_score,0) > coalesce(home_score,0) then coalesce(v_t.victory_points,3)
                when coalesce(away_score,0) = coalesce(home_score,0) then coalesce(v_t.draw_points,1)
                else coalesce(v_t.defeat_points,0) end
    from eligible_matches
  ), agg as (
    select team_id,
           max(team_name) as team_name,
           nullif(max(group_name),'') as group_name,
           nullif(max(zone_name),'') as zone_name,
           nullif(max(division_name),'') as division_name,
           sum(played)::int as played,
           sum(won)::int as won,
           sum(drawn)::int as drawn,
           sum(lost)::int as lost,
           sum(gf)::int as goals_for,
           sum(ga)::int as goals_against,
           (sum(gf)-sum(ga))::int as goal_difference,
           sum(pts)::int as points
    from team_rows
    group by team_id
  ), inserted as (
    insert into public.standings(
      tournament_id, competition_id, season_id, stage_id, stage_type,
      team_id, team_name, played, won, drawn, lost,
      goals_for, goals_against, goal_difference, points,
      group_name, zone_name, division_name, updated_at
    )
    select p_tournament_id, v_t.competition_id, v_t.season_id, p_stage_id, v_stage_type,
           a.team_id, a.team_name, a.played, a.won, a.drawn, a.lost,
           a.goals_for, a.goals_against, a.goal_difference, a.points,
           a.group_name, a.zone_name, a.division_name, now()
    from agg a
    returning 1
  )
  select count(*) into v_rows from inserted;

  return jsonb_build_object(
    'success', true,
    'tournament_id', p_tournament_id,
    'stage_id', p_stage_id,
    'stage_type', v_stage_type,
    'rows', v_rows
  );
end;
$$;

revoke all on function public.v70_18_recalculate_stage_standings(text,text) from public;
revoke all on function public.v70_18_recalculate_stage_standings(text,text) from anon;
grant execute on function public.v70_18_recalculate_stage_standings(text,text) to authenticated;
