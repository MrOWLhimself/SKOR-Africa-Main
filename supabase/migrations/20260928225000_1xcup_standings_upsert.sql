CREATE OR REPLACE FUNCTION private.recalculate_standings_core(p_tournament_id text, p_reason text DEFAULT 'automatic'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  t public.tournaments%rowtype;
  w int; d int; l int; ct int:=0; rw int:=0; typ text; gm boolean:=false;
begin
  if p_tournament_id is null then raise exception 'tournament_id required'; end if;
  perform pg_advisory_xact_lock(hashtext('skor-standings:'||p_tournament_id));
  select * into t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'Tournament not found'; end if;
  if p_tournament_id='1xcup-2026-tournament' then
    with ranked as (
      select v.*,row_number() over(partition by v.group_name order by v.points desc,v.goal_difference desc,v.goals_for desc,v.team_name)::int as position
      from public.season_match_standings v where v.tournament_id=p_tournament_id and v.group_name<>''
    )
    update public.standings s set team_name=v.team_name,played=v.played,won=v.won,drawn=v.drawn,lost=v.lost,
      goals_for=v.goals_for,goals_against=v.goals_against,goal_difference=v.goal_difference,
      points=v.points,rank_position=v.position,updated_at=now()
    from ranked v where s.competition_id=v.competition_id and s.season_id=v.season_id
      and coalesce(s.group_name,'')=v.group_name and s.team_id=v.team_id;
    with ranked as (
      select v.*,row_number() over(partition by v.group_name order by v.points desc,v.goal_difference desc,v.goals_for desc,v.team_name)::int as position
      from public.season_match_standings v where v.tournament_id=p_tournament_id and v.group_name<>''
    )
    insert into public.standings(tournament_id,season_id,competition_id,group_name,team_id,team_name,
      played,won,drawn,lost,goals_for,goals_against,goal_difference,points,rank_position,updated_at)
    select v.tournament_id,v.season_id,v.competition_id,v.group_name,v.team_id,v.team_name,
      v.played,v.won,v.drawn,v.lost,v.goals_for,v.goals_against,v.goal_difference,v.points,v.position,now()
    from ranked v where not exists (
      select 1 from public.standings s where s.competition_id=v.competition_id and s.season_id=v.season_id
        and coalesce(s.group_name,'')=v.group_name and s.team_id=v.team_id
    );
    select count(*) into rw from public.standings where tournament_id=p_tournament_id and group_name is not null;
    return jsonb_build_object('success',true,'tournament_id',p_tournament_id,'rows',rw,'source','completed_matches');
  end if;
  typ:=lower(trim(coalesce(t.tournament_type,'')));
  w:=coalesce(t.victory_points,3); d:=coalesce(t.draw_points,1); l:=coalesce(t.defeat_points,0);
  gm:=typ like '%group%' or typ like '%round robin%';
  if typ like '%knockout%' and not gm and typ not like '%league%' then
    delete from public.standings where tournament_id=p_tournament_id;
    return jsonb_build_object('success',true,'skipped',true,'rows',0,'reason','pure_knockout');
  end if;

  create temporary table if not exists pg_temp.skcalc(
    team_id text primary key, team_name text, group_name text, played int, won int, drawn int, lost int,
    gf int, ga int, base_points int, adjustment int, forfeits int
  ) on commit drop;
  truncate pg_temp.skcalc;
  insert into pg_temp.skcalc(team_id,team_name,group_name,played,won,drawn,lost,gf,ga,base_points,adjustment,forfeits)
    select tm.id,tm.name,
      case when gm then (
        select coalesce(max(nullif(m.group_name,'')),max(case when lower(coalesce(m.stage,'')) like 'group%' then m.stage end))
        from public.matches m where m.tournament_id=p_tournament_id and tm.id in(m.home_team_id,m.away_team_id)
      ) else null end,
      0,0,0,0,0,0,0,0,0
    from public.teams tm where tm.tournament_id=p_tournament_id
    on conflict(team_id) do update set team_name=excluded.team_name,group_name=excluded.group_name;

  with eligible as (
    select * from public.matches
    where tournament_id=p_tournament_id
      and lower(coalesce(status,''))='completed'
      and (not gm or lower(coalesce(stage,'group')) in('group','group stage','league','round robin','round_robin') or group_name is not null)
  ), x as (
    select home_team_id team_id,home_team_name team_name,
      coalesce(nullif(group_name,''),case when lower(coalesce(stage,'')) like 'group%' then stage else null end) grp,
      (home_score>away_score)::int won,(home_score=away_score)::int drawn,(home_score<away_score)::int lost,
      coalesce(home_score,0) gf,coalesce(away_score,0) ga,
      case when lower(coalesce(result_type,''))='walkover' and home_score<away_score then 1 else 0 end forfeits
    from eligible
    union all
    select away_team_id,away_team_name,
      coalesce(nullif(group_name,''),case when lower(coalesce(stage,'')) like 'group%' then stage else null end),
      (away_score>home_score)::int,(away_score=home_score)::int,(away_score<home_score)::int,
      coalesce(away_score,0),coalesce(home_score,0),
      case when lower(coalesce(result_type,''))='walkover' and away_score<home_score then 1 else 0 end
    from eligible
  ), a as (
    select team_id,max(team_name) team_name,max(grp) grp,count(*)::int played,sum(won)::int won,sum(drawn)::int drawn,sum(lost)::int lost,
      sum(gf)::int gf,sum(ga)::int ga,sum(won*w+drawn*d+lost*l)::int base_points,sum(forfeits)::int forfeits
    from x where team_id is not null group by team_id
  )
  insert into pg_temp.skcalc(team_id,team_name,group_name,played,won,drawn,lost,gf,ga,base_points,adjustment,forfeits)
  select a.team_id,a.team_name,a.grp,a.played,a.won,a.drawn,a.lost,a.gf,a.ga,a.base_points,0,a.forfeits from a
  on conflict(team_id) do update set team_name=excluded.team_name,group_name=coalesce(excluded.group_name,pg_temp.skcalc.group_name),played=excluded.played,won=excluded.won,drawn=excluded.drawn,lost=excluded.lost,gf=excluded.gf,ga=excluded.ga,base_points=excluded.base_points,forfeits=excluded.forfeits;

  update pg_temp.skcalc c set adjustment=coalesce(x.delta,0)
  from (select team_id,sum(points_delta)::int delta from public.standings_adjustments where tournament_id=p_tournament_id and status='APPROVED' group by team_id) x
  where x.team_id=c.team_id;

  select count(*) into ct from public.matches
  where tournament_id=p_tournament_id and lower(coalesce(status,''))='completed'
    and (not gm or lower(coalesce(stage,'group')) in('group','group stage','league','round robin','round_robin') or group_name is not null);

  delete from public.standings where tournament_id=p_tournament_id;

  with base as (
    select c.*, (c.base_points+c.adjustment) final_points, (c.gf-c.ga) gd from pg_temp.skcalc c
  ), h2h as (
    select b.team_id,
      coalesce(sum(case when m.home_team_id=b.team_id and m.home_score>m.away_score then w when m.away_team_id=b.team_id and m.away_score>m.home_score then w when m.home_score=m.away_score then d else l end),0)::int h2h_points,
      coalesce(sum(case when m.home_team_id=b.team_id then m.home_score-m.away_score else m.away_score-m.home_score end),0)::int h2h_gd,
      coalesce(sum(case when m.home_team_id=b.team_id then m.home_score else m.away_score end),0)::int h2h_gf
    from base b
    left join public.matches m on m.tournament_id=p_tournament_id and lower(coalesce(m.status,''))='completed'
      and b.team_id in (m.home_team_id,m.away_team_id)
      and exists (
        select 1 from base o where o.team_id<>b.team_id and o.team_id in(m.home_team_id,m.away_team_id)
          and o.final_points=b.final_points and o.gd=b.gd and o.gf=b.gf
          and (not gm or coalesce(o.group_name,'')=coalesce(b.group_name,''))
      )
      and (not gm or lower(coalesce(m.stage,'group')) in('group','group stage','league','round robin','round_robin') or m.group_name is not null)
    group by b.team_id
  ), ranked as (
    select b.*,h.h2h_points,h.h2h_gd,h.h2h_gf,
      row_number() over(partition by case when gm then coalesce(b.group_name,'__UNGROUPED__') else '__ALL__' end
        order by b.final_points desc,b.gd desc,b.gf desc,h.h2h_points desc,h.h2h_gd desc,h.h2h_gf desc,b.team_name asc)::int rank_position
    from base b join h2h h using(team_id)
  )
  insert into public.standings(tournament_id,season_id,competition_id,team_id,team_name,group_name,played,won,drawn,lost,goals_for,goals_against,goal_difference,points,forfeits,rank_position,points_adjustment,ranking_detail,updated_at)
  select p_tournament_id,t.season_id,t.competition_id,team_id,team_name,group_name,played,won,drawn,lost,gf,ga,gd,final_points,forfeits,rank_position,adjustment,
    jsonb_build_object('base_points',base_points,'adjustment',adjustment,'h2h_points',h2h_points,'h2h_gd',h2h_gd,'h2h_gf',h2h_gf,'group_name',group_name,'criteria',coalesce(t.ranking_criteria,'[]'::jsonb)),now()
  from ranked;
  get diagnostics rw=row_count;
  insert into public.standings_recalculation_runs(tournament_id,reason,rows_written,completed_matches) values(p_tournament_id,p_reason,rw,ct);
  return jsonb_build_object('success',true,'tournament_id',p_tournament_id,'rows',rw,'completed_matches',ct,'win_points',w,'draw_points',d,'loss_points',l,'group_mode',gm,'adjustments_enabled',true,'head_to_head_enabled',true,'group_partitioning',gm);
end$function$

