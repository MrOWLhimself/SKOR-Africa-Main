-- Tournament owns match results. Season and competition provide identity and projections.
-- Keep stage-scoped standings separate from tournament-level legacy standings.
do $$
declare definition text;
begin
  select pg_get_functiondef(p.oid) into definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='private' and p.proname='recalculate_standings_core'
    and pg_get_function_identity_arguments(p.oid)='p_tournament_id text, p_reason text';
  if definition is null or position('delete from public.standings where tournament_id=p_tournament_id;' in definition)=0 then
    raise exception 'Expected standings calculator version is missing';
  end if;
  definition:=replace(definition,
    'delete from public.standings where tournament_id=p_tournament_id;',
    'delete from public.standings where tournament_id=p_tournament_id and stage_id is null;');
  execute definition;
end $$;

create or replace function private.recalculate_stage_standings_v1(p_tournament_id text,p_stage_id text)
returns void language plpgsql security definer set search_path='' as $$
declare
  stage_type text; win_points int; draw_points int; loss_points int;
  competition_key text; season_key text;
begin
  if p_tournament_id is null or p_stage_id is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('skor-stage-standings:'||p_tournament_id||':'||p_stage_id));
  select lower(coalesce(s.stage_type,'')) into stage_type from public.competition_stages s
  where s.id=p_stage_id and s.tournament_id=p_tournament_id;
  if not found or stage_type in ('qualification','qualified','qualified_list','knockout','bracket','elimination') then return; end if;
  select coalesce(t.victory_points,3),coalesce(t.draw_points,1),coalesce(t.defeat_points,0),t.competition_id,t.season_id
  into win_points,draw_points,loss_points,competition_key,season_key
  from public.tournaments t where t.id=p_tournament_id;
  if not found then return; end if;

  insert into public.standings(tournament_id,season_id,competition_id,team_id,team_name,stage_id,stage_type,group_name,
    played,won,drawn,lost,goals_for,goals_against,goal_difference,points)
  select p_tournament_id,season_key,competition_key,participant.team_id,
    coalesce(team.name,participant.team_name,participant.team_id),p_stage_id,stage_type,participant.group_name,
    0,0,0,0,0,0,0,0
  from (
    select team_id,max(team_name) team_name,max(group_name) group_name from (
      select home_team_id team_id,home_team_name team_name,group_name
        from public.matches where tournament_id=p_tournament_id and stage_id=p_stage_id and home_team_id is not null
      union all
      select away_team_id,away_team_name,group_name
        from public.matches where tournament_id=p_tournament_id and stage_id=p_stage_id and away_team_id is not null
    ) raw_participants group by team_id
  ) participant left join public.teams team on team.id=participant.team_id
  on conflict(tournament_id,stage_id,team_id) where tournament_id is not null and stage_id is not null
  do update set team_name=excluded.team_name,group_name=coalesce(excluded.group_name,public.standings.group_name),updated_at=now();

  update public.standings set played=0,won=0,drawn=0,lost=0,goals_for=0,goals_against=0,goal_difference=0,
    points=coalesce(points_adjustment,0),updated_at=now()
  where tournament_id=p_tournament_id and stage_id=p_stage_id;

  with sides as (
    select home_team_id team_id,home_score gf,away_score ga from public.matches
    where tournament_id=p_tournament_id and stage_id=p_stage_id
      and lower(coalesce(status,'')) in ('completed','ended','finished','full_time','full time','full-time','ft','closed')
      and home_score is not null and away_score is not null
    union all
    select away_team_id,away_score,home_score from public.matches
    where tournament_id=p_tournament_id and stage_id=p_stage_id
      and lower(coalesce(status,'')) in ('completed','ended','finished','full_time','full time','full-time','ft','closed')
      and home_score is not null and away_score is not null
  ), tally as (
    select team_id,count(*)::int played,count(*) filter(where gf>ga)::int won,
      count(*) filter(where gf=ga)::int drawn,count(*) filter(where gf<ga)::int lost,
      sum(gf)::int gf,sum(ga)::int ga from sides where team_id is not null group by team_id
  )
  update public.standings s set played=tally.played,won=tally.won,drawn=tally.drawn,lost=tally.lost,
    goals_for=tally.gf,goals_against=tally.ga,goal_difference=tally.gf-tally.ga,
    points=tally.won*win_points+tally.drawn*draw_points+tally.lost*loss_points+coalesce(s.points_adjustment,0),updated_at=now()
  from tally where s.tournament_id=p_tournament_id and s.stage_id=p_stage_id and s.team_id=tally.team_id;

  with ranked as (
    select id,row_number() over(partition by coalesce(group_name,'')
      order by points desc,goal_difference desc,goals_for desc,team_name,id)::int position
    from public.standings where tournament_id=p_tournament_id and stage_id=p_stage_id
  ) update public.standings s set rank_position=ranked.position from ranked where s.id=ranked.id;
end $$;

create or replace function private.sync_standings_after_match_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare old_tournament text; new_tournament text; old_stage text; new_stage text; relevant boolean:=false;
begin
  if tg_op<>'INSERT' then old_tournament:=old.tournament_id; old_stage:=old.stage_id; end if;
  if tg_op<>'DELETE' then new_tournament:=new.tournament_id; new_stage:=new.stage_id; end if;
  if tg_op='DELETE' then
    relevant:=lower(coalesce(old.status,'')) in ('completed','ended','finished','full_time','full time','full-time','ft','closed');
  elsif tg_op='INSERT' then
    relevant:=lower(coalesce(new.status,'')) in ('completed','ended','finished','full_time','full time','full-time','ft','closed');
  else
    relevant:=(lower(coalesce(old.status,'')) in ('completed','ended','finished','full_time','full time','full-time','ft','closed')
      or lower(coalesce(new.status,'')) in ('completed','ended','finished','full_time','full time','full-time','ft','closed'))
      and (new.status is distinct from old.status or new.home_score is distinct from old.home_score
      or new.away_score is distinct from old.away_score or new.stage_id is distinct from old.stage_id
      or new.group_name is distinct from old.group_name or new.home_team_id is distinct from old.home_team_id
      or new.away_team_id is distinct from old.away_team_id or new.tournament_id is distinct from old.tournament_id);
  end if;
  if relevant then
    if old_tournament is not null then
      perform private.recalculate_standings_core(old_tournament,'match_'||lower(tg_op));
      perform private.recalculate_stage_standings_v1(old_tournament,old_stage);
    end if;
    if new_tournament is not null and (tg_op='INSERT' or new_tournament is distinct from old_tournament) then
      perform private.recalculate_standings_core(new_tournament,'match_'||lower(tg_op));
    end if;
    if new_tournament is not null and (tg_op='INSERT' or new_tournament is distinct from old_tournament or new_stage is distinct from old_stage) then
      perform private.recalculate_stage_standings_v1(new_tournament,new_stage);
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

revoke all on function private.recalculate_stage_standings_v1(text,text) from public,anon,authenticated;
