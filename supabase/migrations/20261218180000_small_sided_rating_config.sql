-- Phase 5: one rating configuration per football format.
--
-- * New DRAFT configuration "SKOR Football Rating · Small-sided" (version 31), cloned from the active
--   "SKOR Football Rating v3" (which is not edited). Differences:
--     goals +0.55 (v3 +0.85, cap 3 goals), assists +0.35 (v3 +0.55, same goal:assist ratio),
--     a public rating needs 25% of the match on the pitch (minimum_match_share 0.25),
--     clean sheets count after half the match (small-sided matches are short and rolling),
--     goalkeeper saves and clean sheets stay basic-coverage rules.
-- * rating_configurations.minimum_match_share: when set, the minimum minutes for a public rating is
--   that share of the match length (exact seconds for rolling substitutions). Null = old behaviour.
-- * private.rating_config_for_match: a non-legacy competition whose format has a rating configuration
--   (football_formats.rating_configuration_id) uses it; everything else uses the active configuration.
--   Nothing is mapped by this migration, so every rating stays exactly as it is.
-- * skor_set_format_rating(config, codes[]): super-admin switch that maps formats to a configuration
--   (or back to the default with null), audited. Used only after the before/after report is approved.
--
-- Rollback: restore phase9_compute, recalculate_match_ratings and recalculate_player_match_rating from
--   audit_logs (FORMAT_RATINGS_INSTALLED, old_value); update football_formats set rating_configuration_id = null;
--   delete the version-31 configuration and its rules; drop function public.skor_set_format_rating(uuid,text[]),
--   private.rating_config_for_match(text); alter table rating_configurations drop column minimum_match_share.

alter table public.rating_configurations
  add column if not exists minimum_match_share numeric check (minimum_match_share is null or minimum_match_share between 0 and 1);

do $$
begin
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('FORMAT_RATINGS_INSTALLED', 'system', 'rating_configurations',
    'Rating configuration per football format (small-sided draft created, not active)',
    jsonb_build_object(
      'phase9_compute', pg_get_functiondef('private.phase9_compute(public.player_match_records,public.rating_configurations)'::regprocedure),
      'recalculate_match_ratings', pg_get_functiondef('public.recalculate_match_ratings(text,uuid)'::regprocedure),
      'recalculate_player_match_rating', pg_get_functiondef('public.recalculate_player_match_rating(text,text,uuid)'::regprocedure)),
    '{}'::jsonb);
end $$;

-- Which configuration rates a match.
create or replace function private.rating_config_for_match(p_match text)
returns uuid language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select f.rating_configuration_id from public.matches m
       join public.tournaments t on t.id::text = m.tournament_id::text
       join public.football_formats f on f.code = t.football_format_code
       join public.rating_configurations c on c.id = f.rating_configuration_id and c.status <> 'RETIRED'
      where m.id::text = p_match and not coalesce((t.format_overrides->>'legacy')::boolean, false)),
    (select id from public.rating_configurations where sport = 'football' and active order by version desc limit 1))
$$;

do $$
declare d text; n text; fn text;
begin
  foreach fn in array array['public.recalculate_match_ratings(text,uuid)', 'public.recalculate_player_match_rating(text,text,uuid)'] loop
    d := pg_get_functiondef(fn::regprocedure);
    n := replace(d, 'if cfg is null then select id into cfg from public.rating_configurations where sport=''football'' and active order by version desc limit 1; end if;',
                    'if cfg is null then cfg := private.rating_config_for_match(p_match_id); end if;');
    if n = d then raise exception '% did not match the expected text', fn; end if;
    execute n;
  end loop;
end $$;

-- Minimum share of the match, and "full match" for clean sheets, for configurations that set it.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('private.phase9_compute(public.player_match_records,public.rating_configurations)'::regprocedure);
  n := replace(d, 'eligible boolean; reason text; st jsonb; conceded int; mm int; full_match boolean; raw numeric; known_pos text;',
                  'eligible boolean; reason text; st jsonb; conceded int; mm int; full_match boolean; raw numeric; known_pos text; min_mins numeric; played numeric; match_len numeric;');
  n := replace(n, '  pos := private.phase9_position_group(known_pos);
  st := to_jsonb(s);',
'  pos := private.phase9_position_group(known_pos);
  st := to_jsonb(s);
  -- Rolling substitutions record exact seconds; otherwise match-sheet minutes.
  played := coalesce(s.seconds_played / 60.0, s.minutes_played, 0);
  min_mins := c.minimum_minutes_for_public_rating;
  if c.minimum_match_share is not null then
    select * into m from public.matches where id = s.match_id;
    select nullif(coalesce(t.period_duration_minutes, 0) * coalesce(t.regulation_periods, 2), 0) into match_len
      from public.tournaments t where t.id::text = s.tournament_id::text;
    match_len := coalesce(match_len, private.football_elapsed_minutes_v161(m), 90);
    min_mins := greatest(1, ceil(c.minimum_match_share * match_len));
  end if;');
  n := replace(n, '    full_match := coalesce(s.minutes_played, 0) >= case when mm >= 70 then 60 else greatest(1, mm - 2) end;',
'    full_match := case when c.minimum_match_share is not null then played >= match_len / 2.0
                       else coalesce(s.minutes_played, 0) >= case when mm >= 70 then 60 else greatest(1, mm - 2) end end;');
  n := replace(n, '  eligible := coalesce(s.appearance, false) and coalesce(s.minutes_played, 0) >= c.minimum_minutes_for_public_rating and mode <> ''UNAVAILABLE'';
  reason := case when not coalesce(s.appearance, false) then ''NO_APPEARANCE'' when coalesce(s.minutes_played, 0) < c.minimum_minutes_for_public_rating then ''MINIMUM_MINUTES''',
'  eligible := coalesce(s.appearance, false) and (case when c.minimum_match_share is not null then played else coalesce(s.minutes_played, 0) end) >= min_mins and mode <> ''UNAVAILABLE'';
  reason := case when not coalesce(s.appearance, false) then ''NO_APPEARANCE'' when (case when c.minimum_match_share is not null then played else coalesce(s.minutes_played, 0) end) < min_mins then ''MINIMUM_MINUTES''');
  if position('min_mins := greatest(1, ceil(c.minimum_match_share' in n) = 0 or position('played >= match_len / 2.0' in n) = 0
     or position('>= min_mins and mode' in n) = 0 then
    raise exception 'phase9_compute did not match the expected text';
  end if;
  execute n;
end $$;

-- The small-sided draft (cloned from the active configuration, which is left untouched).
do $$
declare src public.rating_configurations; dst uuid;
begin
  if exists (select 1 from public.rating_configurations where sport = 'football' and version = 31) then return; end if;
  select * into src from public.rating_configurations where sport = 'football' and active order by version desc limit 1;
  if src.id is null then raise exception 'No active football rating configuration to clone'; end if;
  insert into public.rating_configurations (sport, name, description, version, baseline_rating, minimum_rating, maximum_rating, allow_basic_ratings,
    minimum_minutes_for_public_rating, minimum_minutes_for_average_rating, minimum_minutes_for_leaderboard, minimum_appearances_for_leaderboard,
    minimum_pass_attempts_percentage, minimum_duel_attempts_percentage, minimum_shots_faced_save_percentage, active, status,
    fairness_rules, advanced_cap_positive, advanced_cap_negative, minimum_match_share)
  values (src.sport, 'SKOR Football Rating · Small-sided',
    'For 3- to 6-a-side and futsal. Cloned from ' || src.name || ': goals +0.55, assists +0.35, a public rating after 25% of the match, clean sheets after half the match.',
    31, src.baseline_rating, src.minimum_rating, src.maximum_rating, true,
    1, 5, 10, src.minimum_appearances_for_leaderboard,
    src.minimum_pass_attempts_percentage, src.minimum_duel_attempts_percentage, src.minimum_shots_faced_save_percentage, false, 'DRAFT',
    true, src.advanced_cap_positive, src.advanced_cap_negative, 0.25)
  returning id into dst;
  insert into public.rating_rules (rating_configuration_id, stat_code, weight, per_unit, threshold, position_group, required_coverage, cap_positive, cap_negative, enabled, sort_order, label, metadata)
  select dst, stat_code,
    case when stat_code = 'goals' and position_group is null then 0.55 when stat_code = 'assists' and position_group is null then 0.35 else weight end,
    per_unit, threshold, position_group, required_coverage,
    case when stat_code = 'goals' and position_group is null then 1.65 when stat_code = 'assists' and position_group is null then 1.05 else cap_positive end,
    cap_negative, enabled, sort_order,
    case when stat_code = 'clean_sheet_basic' then replace(label, '60+ minutes', 'half the match or more') else label end,
    coalesce(metadata, '{}'::jsonb) || jsonb_build_object('cloned_from', src.id)
  from public.rating_rules where rating_configuration_id = src.id;
  insert into public.rating_configuration_audit (configuration_id, action, after_value)
  values (dst, 'CLONED', jsonb_build_object('from', src.id, 'name', 'SKOR Football Rating · Small-sided', 'changes', 'goals 0.55, assists 0.35, minimum_match_share 0.25'));
end $$;

-- Super-admin switch: rate these formats with this configuration (null = back to the default).
create or replace function public.skor_set_format_rating(p_configuration uuid, p_codes text[])
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c public.rating_configurations; before jsonb;
begin
  if not public.is_super_admin() then raise exception 'Super-admin permission required' using errcode = '42501'; end if;
  if p_configuration is not null then
    select * into c from public.rating_configurations where id = p_configuration;
    if c.id is null or c.status = 'RETIRED' or c.sport <> 'football' then raise exception 'Configuration not usable'; end if;
  end if;
  select jsonb_object_agg(code, rating_configuration_id) into before from public.football_formats where code = any(p_codes);
  update public.football_formats set rating_configuration_id = p_configuration where code = any(p_codes);
  insert into public.audit_logs (action_type, entity_type, entity_id, performed_by, performed_by_role, old_value, new_value, summary)
  values ('FORMAT_RATING_SET', 'football_formats', array_to_string(p_codes, ','), auth.uid(), 'super_admin', before,
    jsonb_build_object('rating_configuration_id', p_configuration, 'codes', p_codes),
    'Rating configuration for formats ' || array_to_string(p_codes, ', '));
  return jsonb_build_object('codes', p_codes, 'rating_configuration_id', p_configuration);
end $$;
revoke all on function public.skor_set_format_rating(uuid, text[]) from public, anon;
grant execute on function public.skor_set_format_rating(uuid, text[]) to authenticated;
