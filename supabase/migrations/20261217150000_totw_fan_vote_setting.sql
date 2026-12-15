-- Automatic Team of the Week respects the organiser's "fan vote" setting
-- (tournaments.matchday_lineup_rules->>'totw_fan_vote', set in Match data).
-- Fan vote on (default): the round opens for 48h of voting, then publishes.
-- Fan vote off: the round is built and published straight away.
-- Down: re-run private.totw_auto_tick from 20261119170000_totw_tick_fix.sql.

create or replace function private.totw_auto_tick()
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare x record; opened int := 0; published int := 0; v_id uuid; v_vote boolean;
begin
  for x in
    select q.tournament_id, q.rn from (
      select m.tournament_id, private.totw_period_no(m) rn, m.status, m.actual_full_time_at, m.updated_at
      from public.matches m join public.tournaments t on t.id = m.tournament_id
      where t.totw_auto and not (lower(coalesce(t.status, '')) in ('ended', 'completed', 'archived') and coalesce(t.updated_at, now()) < now() - interval '2 days') and lower(coalesce(t.sport, 'football')) = 'football' and m.match_date > current_date - 14
    ) q
    group by q.tournament_id, q.rn
    having bool_and(lower(coalesce(q.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned'))
       and bool_or(lower(coalesce(q.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time'))
       and max(coalesce(q.actual_full_time_at, q.updated_at)) < now() - interval '20 minutes'
       and not exists (select 1 from public.totw_rounds r where r.tournament_id = q.tournament_id and r.round_no = q.rn)
  loop
    -- Automatic mode needs enough match records for a real team; organisers can still build thinner rounds by hand.
    if (select count(*) from private.totw_candidates(x.tournament_id, x.rn)) < private.side_size_for_tournament(x.tournament_id) then continue; end if;
    select coalesce((t.matchday_lineup_rules->>'totw_fan_vote')::boolean, true) into v_vote
      from public.tournaments t where t.id = x.tournament_id;
    begin
      if v_vote then
        perform private.totw_generate(x.tournament_id, x.rn, null, 'voting', 48, null);
        opened := opened + 1;
      else
        v_id := private.totw_generate(x.tournament_id, x.rn, null, 'draft', 48, null);
        perform private.totw_publish(v_id);
        published := published + 1;
      end if;
    exception when others then raise warning 'totw auto % round %: %', x.tournament_id, x.rn, sqlerrm;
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
end $function$;
