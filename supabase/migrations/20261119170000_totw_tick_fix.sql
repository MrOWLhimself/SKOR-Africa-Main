-- v318: automatic Team of the Week never ran. The 10-minute job failed every time since 3 Nov 2026 (2,238 failures,
-- 0 successes) with "subquery uses ungrouped column m.* from outer query", so no Team of the Week was ever created
-- automatically for any competition. The round-finding query is rewritten; nothing else changes. Safe to re-run.

create or replace function private.totw_auto_tick() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare x record; opened int := 0; published int := 0;
begin
  for x in
    select q.tournament_id, q.rn from (
      select m.tournament_id, private.totw_period_no(m) rn, m.status, m.actual_full_time_at, m.updated_at
      from public.matches m join public.tournaments t on t.id = m.tournament_id
      where t.totw_auto and lower(coalesce(t.sport, 'football')) = 'football' and m.match_date > current_date - 14
    ) q
    group by q.tournament_id, q.rn
    having bool_and(lower(coalesce(q.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned'))
       and bool_or(lower(coalesce(q.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time'))
       and max(coalesce(q.actual_full_time_at, q.updated_at)) < now() - interval '20 minutes'
       and not exists (select 1 from public.totw_rounds r where r.tournament_id = q.tournament_id and r.round_no = q.rn)
  loop
    -- Automatic mode needs enough match records for a real team; organisers can still build thinner rounds by hand.
    if (select count(*) from private.totw_candidates(x.tournament_id, x.rn)) < private.side_size_for_tournament(x.tournament_id) then continue; end if;
    begin
      perform private.totw_generate(x.tournament_id, x.rn, null, 'voting', 48, null);
      opened := opened + 1;
    exception when others then raise warning 'totw_generate % round %: %', x.tournament_id, x.rn, sqlerrm;
    end;
  end loop;
  for x in select r.id from public.totw_rounds r join public.tournaments t on t.id = r.tournament_id
    where r.status = 'voting' and r.voting_closes_at <= now() and t.totw_auto
  loop
    begin perform private.totw_publish(x.id); published := published + 1;
    exception when others then raise warning 'totw_publish %: %', x.id, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('opened', opened, 'published', published);
end $$;

-- Run it once now (IHFL Season 6: Matchday 1 and Matchday 2 open for fan voting).
select private.totw_auto_tick() as result;

-- Check: Team of the Week rounds in IHFL Season 6.
select round_no, status, voting_closes_at from public.totw_rounds where tournament_id = 'f83b5470-8da8-4192-a4e1-da641a5fcd87' order by round_no;
