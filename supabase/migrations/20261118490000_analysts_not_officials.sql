-- v308: Match analysts are not referees. An analyst is given matches to record events on the Match Desk
-- (match_desk_analysts), never a place in the officials crew (match_assignments, used by the referee dashboard,
-- crew panels, referee reports and referee stats).

-- 1. Existing analyst rows in the officials table become Match Desk analyst assignments (skipped when the person
--    already covers that match or competition), and the official rows are revoked (kept for history).
insert into public.match_desk_analysts (user_id, match_id, note)
select distinct u.id, a.match_id, 'Moved from match officials: analyst, not referee'
from public.match_assignments a
join auth.users u on u.id::text = a.user_id or lower(u.email) = lower(a.user_email)
where upper(coalesce(a.role, '')) in ('MATCH_ANALYST', 'ASSISTANT_ANALYST', 'ANALYST')
  and lower(coalesce(a.status, '')) not in ('revoked', 'declined')
  and not exists (select 1 from public.match_desk_analysts d join public.matches m on m.id = a.match_id
    where d.user_id = u.id and (d.match_id = a.match_id or (d.match_id is null and (d.tournament_id is null or d.tournament_id = m.tournament_id))))
on conflict do nothing;

update public.match_assignments set status = 'revoked', revoked_at = now(),
  notes = trim(coalesce(notes, '') || ' [Moved to Match Desk analysts: analysts are not match officials]')
where upper(coalesce(role, '')) in ('MATCH_ANALYST', 'ASSISTANT_ANALYST', 'ANALYST') and lower(coalesce(status, '')) not in ('revoked', 'declined');

-- 2. From now on, an analyst added to the officials table is turned into a Match Desk analyst assignment instead.
create or replace function private.analyst_to_match_desk() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid;
begin
  if upper(coalesce(new.role, '')) not in ('MATCH_ANALYST', 'ASSISTANT_ANALYST', 'ANALYST') then return new; end if;
  select id into v_uid from auth.users where id::text = new.user_id or (new.user_email is not null and lower(email) = lower(new.user_email)) limit 1;
  if v_uid is null then raise exception 'Analysts need a SKOR account. Ask them to sign up, then add them under Match Desk analysts.'; end if;
  insert into public.match_desk_analysts (user_id, match_id, note)
  select v_uid, new.match_id, 'Assigned as match analyst (Match Desk)'
  where not exists (select 1 from public.match_desk_analysts d join public.matches m on m.id = new.match_id
    where d.user_id = v_uid and (d.match_id = new.match_id or (d.match_id is null and (d.tournament_id is null or d.tournament_id = m.tournament_id))));
  return null; -- not stored as a match official
end $$;
drop trigger if exists a_analyst_to_match_desk on public.match_assignments;
create trigger a_analyst_to_match_desk before insert on public.match_assignments for each row execute function private.analyst_to_match_desk();

-- 3. Safety net: the referee dashboard, "my matches", crew and recording checks all ask private.skor_ref_is_mine();
--    an analyst row is never "my refereeing assignment". (Revoked rows already drop out of every referee screen.)
do $d$ declare def text; nd text; begin
  def := pg_get_functiondef('private.skor_ref_is_mine(public.match_assignments)'::regprocedure);
  if position('not_an_analyst' in def) = 0 then
    nd := regexp_replace(def, 'select auth\.uid\(\) is not null and',
      'select auth.uid() is not null and upper(coalesce(a.role, '''')) not in (''MATCH_ANALYST'', ''ASSISTANT_ANALYST'', ''ANALYST'') /* not_an_analyst */ and');
    if nd <> def then execute nd; else raise notice 'skor_ref_is_mine: anchor not found'; end if;
  end if;
end $d$;
