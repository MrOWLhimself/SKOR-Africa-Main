-- Applied live on 2026-11-03 after the fan platform file.
-- 1) Matches without a round number are grouped by week (Monday to Sunday) for fantasy and Team of the Week,
--    instead of by single date (which split cup weeks into rounds of 1-2 matches).
-- 2) Automatic Team of the Week only opens when at least 11 players have match records for the round.
create or replace function private.fantasy_round_no(m public.matches)
returns int language sql immutable set search_path to '' as $function$
  select coalesce(m.round_number, case when m.match_date is not null then 100000 + ((date_trunc('week', m.match_date)::date - date '2000-01-03') / 7) end);
$function$;

create or replace function private.totw_round_label(p_tournament_id text, p_round_no int)
returns text language sql stable security definer set search_path to '' as $function$
  select case when p_round_no < 100000 then coalesce((select min(m.round_name) from public.matches m where m.tournament_id = p_tournament_id and m.round_number = p_round_no), 'Round ' || p_round_no)
              else 'Week of ' || to_char(date '2000-01-03' + (p_round_no - 100000) * 7, 'DD Mon') end;
$function$;

create or replace function private.fantasy_open_round(p_tournament_id text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  with r as (
    select private.fantasy_round_no(m) rn, min(private.match_kickoff_at(m)) deadline, min(m.round_name) round_name,
      bool_and(lower(coalesce(m.status, 'scheduled')) in ('scheduled', 'upcoming', 'not started', 'not_started') and private.match_kickoff_at(m) > now()) all_open
    from public.matches m where m.tournament_id = p_tournament_id and m.match_date is not null
    group by 1
  )
  select jsonb_build_object('round_no', rn, 'deadline', deadline,
    'label', case when rn < 100000 then coalesce(round_name, 'Round ' || rn) else private.totw_round_label(p_tournament_id, rn) end)
  from r where all_open order by rn limit 1;
$function$;

create or replace function private.totw_auto_tick()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare x record; opened int := 0; published int := 0;
begin
  for x in
    select m.tournament_id, private.fantasy_round_no(m) rn from public.matches m join public.tournaments t on t.id = m.tournament_id
    where t.totw_auto and lower(coalesce(t.sport, 'football')) = 'football' and m.match_date > current_date - 14
    group by 1, 2
    having bool_and(lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned'))
       and bool_or(lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time'))
       and max(coalesce(m.actual_full_time_at, m.updated_at)) < now() - interval '20 minutes'
       and not exists (select 1 from public.totw_rounds r where r.tournament_id = m.tournament_id and r.round_no = private.fantasy_round_no(m))
  loop
    if (select count(*) from private.totw_candidates(x.tournament_id, x.rn)) < 11 then continue; end if;
    begin perform private.totw_generate(x.tournament_id, x.rn, null, 'voting', 48, null); opened := opened + 1;
    exception when others then null; end;
  end loop;
  for x in select r.id from public.totw_rounds r join public.tournaments t on t.id = r.tournament_id
           where r.status = 'voting' and r.voting_closes_at <= now() and t.totw_auto loop
    begin perform private.totw_publish(x.id); published := published + 1;
    exception when others then null; end;
  end loop;
  return jsonb_build_object('opened', opened, 'published', published);
end $function$;
