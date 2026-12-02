-- v330: one consistent league table per group. Safe to re-run.
-- Competitions with a league or group stage keep two copies of the table: the overall copy (no stage) and the copy
-- for the stage, which the public Standings tab shows. They had drifted apart (FUOYE: 33 of 36 teams ranked
-- differently):
--  1. The overall copy only ranked group by group when the competition type contained the word "group". FUOYE is
--     "league_knockout" with two campus tables, so it ranked all 36 teams as one table, and it also counted knockout
--     results in the league table.
--  2. The stage copy broke ties alphabetically, ignoring head-to-head and fair play.
-- Now: a competition whose matches carry a group name is ranked group by group, using only group/league matches, and
-- the stage copy takes its order from the overall copy (points, goal difference, goals, head-to-head, fair play).

do $$
declare v text; n text;
begin
  v := replace(pg_get_functiondef('private.recalculate_standings_core_base(text,text)'::regprocedure), chr(13), '');
  if position('v330 grouped by match groups' in v) = 0 then
    n := replace(v, $a$  gm:=typ like '%group%' or typ like '%round robin%';$a$,
$b$  gm:=typ like '%group%' or typ like '%round robin%';
  -- v330 grouped by match groups: league phases split into tables (e.g. campuses) are ranked table by table.
  if not gm then
    gm := exists(select 1 from public.matches mg where mg.tournament_id=p_tournament_id and nullif(trim(mg.group_name),'') is not null
                   and lower(coalesce(mg.stage,'')) not similar to '%(knock|final|semi|quarter|playoff|play-off|round of)%');
  end if;$b$);
    if n = v then raise exception 'recalculate_standings_core_base: group-mode line not found; not patched'; end if;
    execute n;
  end if;

  v := replace(pg_get_functiondef('private.recalculate_stage_standings_v1(text,text)'::regprocedure), chr(13), '');
  if position('v330 same order as overall table' in v) = 0 then
    n := replace(v, $a$  with ranked as (
    select id,row_number() over(partition by coalesce(group_name,'')
      order by points desc,goal_difference desc,goals_for desc,team_name,id)::int position
    from public.standings where tournament_id=p_tournament_id and stage_id=p_stage_id
  ) update public.standings s set rank_position=ranked.position from ranked where s.id=ranked.id;$a$,
$b$  -- v330 same order as overall table: ties follow the overall table (head-to-head, fair play) before names.
  with ranked as (
    select st.id,row_number() over(partition by coalesce(st.group_name,'')
      order by st.points desc,st.goal_difference desc,st.goals_for desc,
        (select b.rank_position from public.standings b where b.tournament_id=p_tournament_id and b.stage_id is null and b.team_id=st.team_id
           and coalesce(b.group_name,'')=coalesce(st.group_name,'') and b.points=st.points and b.goal_difference=st.goal_difference and b.goals_for=st.goals_for
           order by b.updated_at desc limit 1) asc nulls last,
        st.team_name,st.id)::int position
    from public.standings st where st.tournament_id=p_tournament_id and st.stage_id=p_stage_id
  ) update public.standings s set rank_position=ranked.position from ranked where s.id=ranked.id;$b$);
    if n = v then raise exception 'recalculate_stage_standings_v1: ranking block not found; not patched'; end if;
    execute n;
  end if;
end $$;

-- Recalculate the live competitions that had two disagreeing copies. Ended competitions keep their published tables.
do $$
declare r record;
begin
  for r in select distinct s.tournament_id from public.standings s join public.tournaments t on t.id=s.tournament_id
             where s.stage_id is not null and lower(coalesce(t.status,'')) in ('live','active','ongoing','in_progress','open')
             and exists(select 1 from public.standings b where b.tournament_id=s.tournament_id and b.stage_id is null and b.team_id=s.team_id)
  loop
    begin
      perform private.recalculate_standings_core(r.tournament_id);
    exception when others then raise warning 'recalculate %: %', r.tournament_id, sqlerrm;
    end;
    perform private.recalculate_stage_standings_v1(r.tournament_id, st.stage_id)
      from (select distinct stage_id from public.standings where tournament_id=r.tournament_id and stage_id is not null) st;
  end loop;
end $$;

-- Check: teams whose two copies still disagree on points or position
select s.tournament_id, count(*) disagree
from public.standings a join public.standings s on s.tournament_id=a.tournament_id and s.team_id=a.team_id and s.stage_id is not null
join public.tournaments t on t.id=a.tournament_id
where a.stage_id is null and lower(coalesce(t.status,''))='live' and (a.points, a.rank_position) is distinct from (s.points, s.rank_position)
group by 1 order by 2 desc;
