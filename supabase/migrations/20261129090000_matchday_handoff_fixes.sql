-- v326: matchday fixes from the developer handoff (items 3-6). Safe to re-run.
--
-- 1. Player corrections blocked by the bracket (handoff 3). Any change that touches a match or the table re-checks
--    the knockout bracket; if a league position had shifted and that team's knockout match had already started, the
--    check raised "A knockout match has started..." and cancelled the whole correction (IHFL, Hamzat/Victor). A
--    knockout match that has started now simply keeps its teams; the correction goes through.
-- 2. Second-yellow dismissals counted as straight reds in player stats (handoff 4). player_match_records.second_yellows
--    was never filled (13 of 13 dismissals had 0), so every stats screen showed a straight red. It is now filled
--    from the match events whenever a record is saved, and the 13 are backfilled.
-- 3. Goalkeeper rule (handoff 6). "Select at least one goalkeeper in the starting lineup" also accepted a goalkeeper on
--    the bench (XMAS Cup, Funtwins). Only a starting goalkeeper counts now.
-- 4. Lineup errors are plain sentences (handoff 5), not ["..."] lists.
-- 5. Organiser override (handoff 5): review_lineup accepts REOPEN with a reason for an approved, locked or started
--    lineup. The club (or the organiser, entering the physical team sheet) can then correct starters, captains and
--    numbers and submit again. Logged in match_lineup_audit as REOPEN_OVERRIDE.

do $$
declare v text; n text;
begin
  -- 1. bracket: keep the teams of a started knockout match
  v := pg_get_functiondef('private.refresh_bracket_qualifiers_v190(text)'::regprocedure);
  if position('kept for started match' in v) = 0 then
    n := replace(v, $a$raise exception 'A knockout match has started. Resolve it before changing its group qualifier';$a$,
      $b$raise notice 'bracket qualifier kept for started match %', k.match_id; continue;$b$);
    if n = v then raise exception 'refresh_bracket_qualifiers_v190: started-match check not found; not patched'; end if;
    execute n;
  end if;

  -- 3. goalkeeper must be among the starters
  v := pg_get_functiondef('private.phase3_validate_players(text,text,jsonb)'::regprocedure);
  if position('is_goalkeeper'')::boolean, false) and coalesce((x ->> ''is_starting' in v) = 0 then
    n := replace(v, $a$count(*) filter (where coalesce((x ->> 'is_goalkeeper')::boolean, false))$a$,
      $b$count(*) filter (where coalesce((x ->> 'is_goalkeeper')::boolean, false) and coalesce((x ->> 'is_starting')::boolean, false))$b$);
    if n = v then raise exception 'phase3_validate_players: goalkeeper count not found; not patched'; end if;
    execute n;
  end if;

  -- 4. readable lineup errors
  v := pg_get_functiondef('public.submit_lineup(text,text,jsonb,integer)'::regprocedure);
  if position('jsonb_array_elements_text(v_validation' in v) = 0 then
    n := replace(v, $a$raise exception '%',(v_validation->'errors')::text;$a$,
      $b$raise exception '%',(select string_agg(e, ' ') from jsonb_array_elements_text(v_validation->'errors') e);$b$);
    if n = v then raise exception 'submit_lineup: error line not found; not patched'; end if;
    execute n;
  end if;

  -- 5. organiser REOPEN override
  v := pg_get_functiondef('public.review_lineup(uuid,text,text)'::regprocedure);
  if position('REOPEN' in v) = 0 then
    n := replace(v, $a$if a not in ('APPROVE','APPROVE_AND_LOCK','REQUEST_CHANGES','REJECT','LOCK') then raise exception 'Unsupported review action'; end if;$a$,
      $b$if a not in ('APPROVE','APPROVE_AND_LOCK','REQUEST_CHANGES','REJECT','LOCK','REOPEN') then raise exception 'Unsupported review action'; end if;
  if a='REOPEN' and upper(s.status) not in ('SUBMITTED','UNDER_REVIEW','APPROVED','LOCKED','MATCH_STARTED') then raise exception 'Only a submitted, approved, locked or started lineup can be reopened'; end if;
  if a='REOPEN' and coalesce(length(trim(p_note)),0) < 3 then raise exception 'Enter the reason for reopening this lineup'; end if;$b$);
    n := replace(n, $a$when 'REJECT' then 'REJECTED'$a$, $b$when 'REJECT' then 'REJECTED'
    when 'REOPEN' then 'CHANGES_REQUESTED'$b$);
    n := replace(n, $a$change_request_notes=case when a='REQUEST_CHANGES' then p_note else null end,$a$,
      $b$change_request_notes=case when a='REQUEST_CHANGES' then p_note when a='REOPEN' then 'Reopened by the organiser: '||p_note else null end,$b$);
    n := replace(n, $a$values(s.id,s.match_id,s.team_id,a,auth.uid(),s.current_version,jsonb_build_object('note',p_note));$a$,
      $b$values(s.id,s.match_id,s.team_id,case when a='REOPEN' then 'REOPEN_OVERRIDE' else a end,auth.uid(),s.current_version,jsonb_build_object('note',p_note,'previous_status',s.status));$b$);
    if position('REOPEN_OVERRIDE' in n) = 0 or position('''Reopened by the organiser' in n) = 0 then raise exception 'review_lineup: parts not found; not patched'; end if;
    execute n;
  end if;
end $$;

-- 2. second yellows in player match records
create or replace function private.pmr_fill_second_yellows() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  new.second_yellows := (select count(*) from public.match_events e
    where e.match_id = new.match_id
      and (e.player_id::text = new.tournament_player_id::text or (new.profile_id is not null and e.profile_id::text = new.profile_id::text))
      and lower(e.event_type) in ('second_yellow_red', 'second_yellow')
      and lower(coalesce(e.status, 'approved')) not in ('deleted', 'cancelled', 'void', 'rejected'));
  return new;
exception when others then
  return new; -- never block a stats rebuild
end $$;
drop trigger if exists trg_pmr_fill_second_yellows on public.player_match_records;
create trigger trg_pmr_fill_second_yellows before insert or update on public.player_match_records
  for each row execute function private.pmr_fill_second_yellows();

update public.player_match_records pm set second_yellows = x.n
from (select pm2.id, (select count(*) from public.match_events e where e.match_id = pm2.match_id
        and (e.player_id::text = pm2.tournament_player_id::text or (pm2.profile_id is not null and e.profile_id::text = pm2.profile_id::text))
        and lower(e.event_type) in ('second_yellow_red', 'second_yellow')
        and lower(coalesce(e.status, 'approved')) not in ('deleted', 'cancelled', 'void', 'rejected')) n
      from public.player_match_records pm2) x
where x.id = pm.id and x.n > 0 and coalesce(pm.second_yellows, 0) <> x.n;

-- Check
select position('kept for started match' in pg_get_functiondef('private.refresh_bracket_qualifiers_v190(text)'::regprocedure)) > 0 as bracket_keeps_started,
  position('REOPEN_OVERRIDE' in pg_get_functiondef('public.review_lineup(uuid,text,text)'::regprocedure)) > 0 as lineup_reopen,
  (select count(*) from public.player_match_records where second_yellows > 0) as second_yellow_records;
