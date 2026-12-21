-- v376 audit fixes.
-- 1. skor_set_competition_format only set the player counts. tournaments.period_duration_minutes
--    defaults to 45 (half-time 15, extra time 15) and private.format_rules_for_tournament lets the
--    tournament value win, so every 3s-9s/futsal competition ran 45-minute halves and the match desk
--    tagged second-half events as first half. The function now also sets the match timing from the
--    format, but only while the timing is still the default or the previous format's timing
--    (an organiser's own timing is kept).
-- 2. SAN SIRO TOURNAMENT (4-a-side, no fixtures yet) gets the 4-a-side timing: 10-minute halves,
--    5-minute half-time, 5-minute extra time. Audit row FORMAT_TIMING_FIX.
-- 3. get_competition_records with no competition/tournament is the platform "Football records"
--    page, but it counted every sport (310 Scrabble games added 229,350 "goals"). It now counts
--    football tournaments only in that case.
-- Reverse: restore both functions from the audit_logs rows (old_value.definition) and set
-- San Siro's timing back from the FORMAT_TIMING_FIX row's old_value.

do $mig$
declare
  v_old text := pg_get_functiondef('public.skor_set_competition_format(text,text,jsonb,text)'::regprocedure);
  v_new text;
  a1 text := 'clean jsonb; k text; f public.football_formats; prev public.football_formats; untouched boolean;';
  b1 text := 'clean jsonb; k text; f public.football_formats; prev public.football_formats; untouched boolean; timing_untouched boolean; v_extra int;';
  a2 text := '  update public.tournaments set football_format_code = p_code, format_overrides = clean,';
  b2 text := '  timing_untouched := f.period_minutes is not null and (
    (coalesce(t.period_duration_minutes, 45) = 45 and coalesce(t.halftime_interval_minutes, 15) = 15)
    or (prev.code is not null and t.period_duration_minutes is not distinct from prev.period_minutes
        and t.halftime_interval_minutes is not distinct from prev.halftime_minutes));
  v_extra := least(15, greatest(5, coalesce(f.period_minutes, 45) / 2));
  update public.tournaments set football_format_code = p_code, format_overrides = clean,
    period_duration_minutes = case when timing_untouched then f.period_minutes else period_duration_minutes end,
    halftime_interval_minutes = case when timing_untouched then coalesce(f.halftime_minutes, halftime_interval_minutes) else halftime_interval_minutes end,
    extra_time_period_minutes = case when timing_untouched then v_extra else extra_time_period_minutes end,
    regulation_periods = case when timing_untouched then coalesce(f.periods, regulation_periods) else regulation_periods end,';
  a3 text := '''min_players_per_team'', t.min_players_per_team, ''max_players_per_team'', t.max_players_per_team),';
  b3 text := '''min_players_per_team'', t.min_players_per_team, ''max_players_per_team'', t.max_players_per_team,
                             ''period_duration_minutes'', t.period_duration_minutes, ''halftime_interval_minutes'', t.halftime_interval_minutes,
                             ''extra_time_period_minutes'', t.extra_time_period_minutes),';
  r_old text := pg_get_functiondef('public.get_competition_records(text,text)'::regprocedure);
  r_new text;
  a4 text := 'where (p_tournament_id is null or t.id=p_tournament_id) and (p_competition_id is null or t.competition_id=p_competition_id)';
  b4 text := 'where (p_tournament_id is null or t.id=p_tournament_id) and (p_competition_id is null or t.competition_id=p_competition_id)
   and (p_tournament_id is not null or p_competition_id is not null or lower(coalesce(t.sport, ''football'')) in (''football'', ''soccer''))';
  s record;
begin
  if strpos(v_old, a1) = 0 then raise exception 'set_format: declare text not found'; end if;
  if strpos(v_old, a2) = 0 then raise exception 'set_format: update text not found'; end if;
  if strpos(v_old, a3) = 0 then raise exception 'set_format: audit text not found'; end if;
  if strpos(r_old, a4) = 0 then raise exception 'records: target text not found'; end if;

  v_new := replace(replace(replace(v_old, a1, b1), a2, b2), a3, b3);
  r_new := replace(r_old, a4, b4);

  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('FORMAT_RPC_FIX', 'function', 'public.skor_set_competition_format',
          'Setting a football format now also sets match timing (halves, half-time, extra time) while it is still the default',
          jsonb_build_object('definition', v_old), jsonb_build_object('definition', v_new));
  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('RECORDS_RPC_FIX', 'function', 'public.get_competition_records',
          'Platform football records counted every sport; now football tournaments only when no competition is given',
          jsonb_build_object('definition', r_old), jsonb_build_object('definition', r_new));

  execute v_new;
  execute r_new;

  select id, competition_id, period_duration_minutes, halftime_interval_minutes, extra_time_period_minutes
    into s from public.tournaments
   where slug = 'san-siro-tournament-ffcc' and football_format_code = '4s';
  if s.id is not null and not exists (select 1 from public.matches m where m.tournament_id = s.id and lower(coalesce(m.status, '')) <> 'scheduled') then
    update public.tournaments
       set period_duration_minutes = 10, halftime_interval_minutes = 5, extra_time_period_minutes = 5
     where id = s.id;
    insert into public.audit_logs(action_type, entity_type, entity_id, tournament_id, competition_id, summary, old_value, new_value)
    values ('FORMAT_TIMING_FIX', 'tournament', s.id, s.id, s.competition_id,
            '4-a-side competition still had 11-a-side timing (45/15/15); set to the 4-a-side format before any match is played',
            jsonb_build_object('period_duration_minutes', s.period_duration_minutes, 'halftime_interval_minutes', s.halftime_interval_minutes, 'extra_time_period_minutes', s.extra_time_period_minutes),
            jsonb_build_object('period_duration_minutes', 10, 'halftime_interval_minutes', 5, 'extra_time_period_minutes', 5));
  end if;
end
$mig$;
