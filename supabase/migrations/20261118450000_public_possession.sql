-- v297: possession on the public match page. Fans get the percentages (total and per half) worked out on the
-- server from the Match Desk possession spells; the raw spells and who tapped them stay private.

create or replace function public.skor_match_possession_public(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with m as (
    select x.id, x.home_team_id, x.away_team_id, x.status,
      greatest(0, coalesce(x.match_clock_second, 0) + case when x.match_clock_running and x.match_clock_anchor_at is not null
        then floor(extract(epoch from (now() - x.match_clock_anchor_at)))::int else 0 end) as clock_now
    from public.matches x
    where x.id = p_match_id and (x.waug_event_id is null or private.waug_match_readable(x.waug_event_id))
  ), s as (
    select sp.team_id, coalesce(sp.period, 'FIRST_HALF') as period,
      greatest(0, coalesce(sp.end_clock_seconds, greatest(m.clock_now, sp.start_clock_seconds)) - sp.start_clock_seconds) as secs,
      sp.end_clock_seconds is null as is_open, sp.started_at
    from public.match_possession_spells sp join m on m.id = sp.match_id
  ), per as (
    select s.period,
      sum(s.secs) filter (where s.team_id = (select home_team_id from m)) as home,
      sum(s.secs) filter (where s.team_id = (select away_team_id from m)) as away
    from s group by s.period
  ), tot as (select coalesce(sum(home), 0) as home, coalesce(sum(away), 0) as away from per)
  select case when not exists (select 1 from m) then null else jsonb_build_object(
    'match_id', p_match_id,
    -- Shown only once both teams have had the ball, so one stray tap never reads as 100%.
    'available', (select home > 0 and away > 0 from tot),
    'home_pct', (select case when home + away > 0 then round(home * 100.0 / (home + away))::int else 50 end from tot),
    'away_pct', (select case when home + away > 0 then 100 - round(home * 100.0 / (home + away))::int else 50 end from tot),
    'home_seconds', (select home from tot), 'away_seconds', (select away from tot),
    'periods', coalesce((select jsonb_object_agg(per.period, jsonb_build_object(
        'home_pct', case when coalesce(home, 0) + coalesce(away, 0) > 0 then round(coalesce(home, 0) * 100.0 / (coalesce(home, 0) + coalesce(away, 0)))::int else 50 end,
        'away_pct', case when coalesce(home, 0) + coalesce(away, 0) > 0 then 100 - round(coalesce(home, 0) * 100.0 / (coalesce(home, 0) + coalesce(away, 0)))::int else 50 end,
        'available', coalesce(home, 0) > 0 and coalesce(away, 0) > 0)) from per), '{}'::jsonb),
    'in_possession', case when (select status from m) = 'Live' then (select s.team_id from s where s.is_open order by s.started_at desc limit 1) end)
  end;
$$;

grant execute on function public.skor_match_possession_public(text) to anon, authenticated;
