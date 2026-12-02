-- 1xCup: remove 25 duplicate/stale goal rows in 11 matches so every match's goals equal its final score.
--  * 21 old v3/v32-format copies of goals that also exist in the current (v5) import (same match, type, minute, team).
--  * 4 goals 1xCup has since deleted from its own match pages: 113 event 1499, 129 event 1738, 86 event 1112, 87 event 1122.
-- Assists linked to a removed old goal are re-linked to its current twin (not deleted); 2 assist links already broken by an
-- earlier v3->v32 re-import are repaired first.
-- Runs as one transaction and undoes itself unless all 11 matches then match their score.
do $$
declare ids text[]; mids text[]; bad int;
begin
 -- Repair assist links left pointing at an old "1xcup:v3:" goal id after that goal was re-imported as "1xcup:v32:" (2 assists).
 update public.match_events a set metadata = a.metadata || jsonb_build_object('linked_goal_event_id', replace(a.metadata->>'linked_goal_event_id','1xcup:v3:','1xcup:v32:'))
  where a.event_type='assist' and a.tournament_id='1xcup-2026-tournament' and a.metadata->>'linked_goal_event_id' like '1xcup:v3:%'
    and not exists (select 1 from public.match_events g where g.id=a.metadata->>'linked_goal_event_id')
    and exists (select 1 from public.match_events g where g.id=replace(a.metadata->>'linked_goal_event_id','1xcup:v3:','1xcup:v32:'));
 select array_agg(id) into ids from (
  select o.id from public.match_events o where o.tournament_id='1xcup-2026-tournament' and o.id ~ '^1xcup:v3(2)?:' and o.event_type in ('goal','penalty_goal','own_goal')
   and exists (select 1 from public.match_events n where n.match_id=o.match_id and n.id like '1xcup:v5:%' and n.event_type=o.event_type and n.minute=o.minute and n.team_id is not distinct from o.team_id and private.event_is_verified(n.status))
  union all select id from public.match_events where id in ('1xcup:v5:113:1499','1xcup:v5:129:1738','1xcup:v4:86:1112','1xcup:v4:87:1122')) s;
 if ids is null then raise notice 'already clean'; return; end if;
 if array_length(ids,1)<>25 then raise exception 'unexpected set size % (expected 25), nothing changed', array_length(ids,1); end if;
 select array_agg(distinct match_id) into mids from public.match_events where id = any(ids);
 update public.match_events a set metadata = a.metadata || jsonb_build_object('linked_goal_event_id', (
    select n.id from public.match_events n join public.match_events d on d.id=a.metadata->>'linked_goal_event_id'
    where n.match_id=d.match_id and n.id like '1xcup:v5:%' and n.event_type=d.event_type and n.minute=d.minute and n.team_id is not distinct from d.team_id limit 1))
  where a.event_type='assist' and a.metadata->>'linked_goal_event_id' = any(ids);
 delete from public.match_events where id = any(ids);
 select count(*) into bad from (
  select m.id from public.matches m join public.match_events e on e.match_id=m.id and private.event_is_verified(e.status)
  where m.id = any(mids) group by m.id
  having count(*) filter (where (e.team_id=m.home_team_id and e.event_type in ('goal','penalty_goal')) or (e.team_id=m.away_team_id and e.event_type='own_goal')) <> coalesce(m.home_score,0)
      or count(*) filter (where (e.team_id=m.away_team_id and e.event_type in ('goal','penalty_goal')) or (e.team_id=m.home_team_id and e.event_type='own_goal')) <> coalesce(m.away_score,0)) z;
 if bad>0 then raise exception '% matches still mismatched, nothing changed', bad; end if;
 if exists (select 1 from public.match_events x where x.event_type='assist' and x.tournament_id='1xcup-2026-tournament' and x.metadata->>'linked_goal_event_id' is not null and not exists (select 1 from public.match_events g where g.id=x.metadata->>'linked_goal_event_id')) then raise exception 'assist link would dangle, nothing changed'; end if;
 raise notice 'removed % goal rows in % matches', array_length(ids,1), array_length(mids,1);
end $$;
