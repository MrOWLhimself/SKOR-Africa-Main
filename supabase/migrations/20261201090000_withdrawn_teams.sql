-- v334: withdrawn teams sit at the bottom of the table. Safe to re-run.
-- A team whose registration_status is Withdrawn / Disqualified / Expelled keeps its results (when the organiser decides
-- they stand) but ranks below every team still in the competition, and shows "(withdrawn)" after its name in the table.
-- SKOR Africa Xmas Cup: Awatown and Greater Tomorrow FC marked Withdrawn (official notice, 1 Dec 2026).

do $$
declare v text; n text;
begin
  v := replace(pg_get_functiondef('private.recalculate_standings_core_base(text,text)'::regprocedure), chr(13), '');
  if position('v334 withdrawn last' in v) = 0 then
    n := replace(v, $a$        order by b.final_points desc,b.gd desc,b.gf desc,$a$,
      $b$        order by (select lower(coalesce(wt.registration_status,'')) in ('withdrawn','disqualified','expelled') from public.teams wt where wt.id=b.team_id) asc nulls first, /* v334 withdrawn last */ b.final_points desc,b.gd desc,b.gf desc,$b$);
    n := replace(n, $a$  select p_tournament_id,t.season_id,t.competition_id,team_id,team_name,group_name,$a$,
      $b$  select p_tournament_id,t.season_id,t.competition_id,team_id,team_name||case when (select lower(coalesce(wt.registration_status,'')) in ('withdrawn','disqualified','expelled') from public.teams wt where wt.id=ranked.team_id) then ' (withdrawn)' else '' end,group_name,$b$);
    if position('v334 withdrawn last' in n) = 0 or position(''' (withdrawn)''' in n) = 0 then raise exception 'recalculate_standings_core_base: parts not found; not patched'; end if;
    execute n;
  end if;

  v := replace(pg_get_functiondef('private.recalculate_stage_standings_v1(text,text)'::regprocedure), chr(13), '');
  if position('v334 withdrawn last' in v) = 0 then
    n := replace(v, $a$    coalesce(team.name,participant.team_name,participant.team_id),p_stage_id,$a$,
      $b$    coalesce(team.name,participant.team_name,participant.team_id)||case when lower(coalesce(team.registration_status,'')) in ('withdrawn','disqualified','expelled') then ' (withdrawn)' else '' end,p_stage_id,$b$);
    n := replace(n, $a$      order by st.points desc,st.goal_difference desc,st.goals_for desc,$a$,
      $b$      order by (select lower(coalesce(wt.registration_status,'')) in ('withdrawn','disqualified','expelled') from public.teams wt where wt.id=st.team_id) asc nulls first, /* v334 withdrawn last */ st.points desc,st.goal_difference desc,st.goals_for desc,$b$);
    if position('v334 withdrawn last' in n) = 0 or position(''' (withdrawn)''' in n) = 0 then raise exception 'recalculate_stage_standings_v1: parts not found; not patched'; end if;
    execute n;
  end if;
end $$;

update public.teams set registration_status = 'Withdrawn'
 where tournament_id = '4707b951-a18a-45e8-ae9b-f9f4dfe9d10b' and (name ilike 'Awatown%' or name ilike 'Greater Tomorrow%');

select private.recalculate_standings_core('4707b951-a18a-45e8-ae9b-f9f4dfe9d10b', 'v334_withdrawn_teams');
select private.recalculate_stage_standings_v1('4707b951-a18a-45e8-ae9b-f9f4dfe9d10b', s.stage_id)
  from (select distinct stage_id from public.standings where tournament_id = '4707b951-a18a-45e8-ae9b-f9f4dfe9d10b' and stage_id is not null) s;

-- Check
select rank_position, team_name, points from public.standings where tournament_id = '4707b951-a18a-45e8-ae9b-f9f4dfe9d10b' and stage_id is null order by rank_position;
