-- Phase 5 follow-up, found in the before/after test: the 25%-of-match minimum must only use minutes
-- we can trust. Records built from match events alone (no lineup; evidence_source 'match_event') carry
-- estimated minutes, so they keep the v3 rule. The match length is the time the match actually ran
-- (football_elapsed_minutes_v161), falling back to the competition's configured length.
-- Only affects configurations with minimum_match_share set (the small-sided draft); v3 is unchanged.
--
-- Rollback: re-run the phase9_compute patch from 20261218180000 against the FORMAT_RATINGS_INSTALLED
--   old_value, or restore this function from audit_logs (MATCH_SHARE_RELIABLE, old_value).

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('private.phase9_compute(public.player_match_records,public.rating_configurations)'::regprocedure);
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('MATCH_SHARE_RELIABLE', 'system', 'phase9_compute', 'Match-share minimum uses reliable minutes only', jsonb_build_object('phase9_compute', d), '{}'::jsonb);
  n := replace(d, '  if c.minimum_match_share is not null then
    select * into m from public.matches where id = s.match_id;
    select nullif(coalesce(t.period_duration_minutes, 0) * coalesce(t.regulation_periods, 2), 0) into match_len
      from public.tournaments t where t.id::text = s.tournament_id::text;
    match_len := coalesce(match_len, private.football_elapsed_minutes_v161(m), 90);
    min_mins := greatest(1, ceil(c.minimum_match_share * match_len));
  end if;',
'  -- Share rules only where time on the pitch is known: rolling-sub seconds, or a lineup-based record.
  if c.minimum_match_share is not null and (s.seconds_played is not null or s.evidence_source is distinct from ''match_event'') then
    select * into m from public.matches where id = s.match_id;
    match_len := nullif(private.football_elapsed_minutes_v161(m), 0);
    if match_len is null then
      select nullif(coalesce(t.period_duration_minutes, 0) * coalesce(t.regulation_periods, 2), 0) into match_len
        from public.tournaments t where t.id::text = s.tournament_id::text;
    end if;
    match_len := coalesce(match_len, 90);
    min_mins := greatest(1, ceil(c.minimum_match_share * match_len));
  end if;');
  n := replace(n, '    full_match := case when c.minimum_match_share is not null then played >= match_len / 2.0',
                  '    full_match := case when c.minimum_match_share is not null and match_len is not null then played >= match_len / 2.0');
  n := replace(n, '(case when c.minimum_match_share is not null then played else coalesce(s.minutes_played, 0) end)',
                  '(case when match_len is not null then played else coalesce(s.minutes_played, 0) end)');
  if position('s.evidence_source is distinct from ''match_event''' in n) = 0 or position('c.minimum_match_share is not null and match_len is not null' in n) = 0
     or position('(case when match_len is not null then played' in n) = 0 then
    raise exception 'phase9_compute did not match the expected text';
  end if;
  execute n;
end $$;
