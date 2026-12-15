-- Phase 4: stats are tagged with their football format.
--
-- A stat's format is its competition's football_format_code. A format cannot change after a match has
-- kicked off (trg_tournament_format_sync), so reading it from the competition is stable; no stored copy
-- is needed and the 5,500+ player_match_records rows are not rewritten.
--
-- * athlete_profile (player page): every match and career row carries 'format'; matches carry seconds
--   and spells; new 'by_format' summary (apps, goals, assists, minutes, rolling) per format, so the page
--   never mixes goals-per-game across formats.
-- * Leaderboards that span competitions take an optional p_format filter:
--   skor_player_analysis_scores, get_motm_leaderboard, public_network_leaderboard,
--   public_institution_leaderboards. Without p_format they behave exactly as before.
--
-- Rollback: restore each function from audit_logs (STATS_BY_FORMAT_INSTALLED, old_value) after
--   dropping the new signatures (each gained a trailing "p_format text"), then drop
--   private.tournament_is_rolling(text).

create or replace function private.tournament_is_rolling(p_tournament text)
returns boolean language sql stable set search_path to '' as $$
  select coalesce(coalesce(t.format_overrides->>'sub_mode', f.sub_mode) = 'rolling'
                  and not coalesce((t.format_overrides->>'legacy')::boolean, false), false)
  from public.tournaments t left join public.football_formats f on f.code = t.football_format_code
  where t.id::text = p_tournament
$$;

do $$
begin
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('STATS_BY_FORMAT_INSTALLED', 'system', 'player_match_records',
    'Player page and cross-competition leaderboards read the football format',
    jsonb_build_object(
      'athlete_profile', pg_get_functiondef('public.athlete_profile(text)'::regprocedure),
      'skor_player_analysis_scores', pg_get_functiondef('public.skor_player_analysis_scores(text,text)'::regprocedure),
      'get_motm_leaderboard', pg_get_functiondef('public.get_motm_leaderboard(text,text,integer)'::regprocedure),
      'public_network_leaderboard', pg_get_functiondef('public.public_network_leaderboard(text,text,integer)'::regprocedure),
      'public_institution_leaderboards', pg_get_functiondef('public.public_institution_leaderboards(text,text,text,text,integer)'::regprocedure)),
    '{}'::jsonb);
end $$;

-- Player page: format on every row plus a by-format summary.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.athlete_profile(text)'::regprocedure);
  n := replace(d, 't.name tournament_name, t.slug tournament_slug, t.start_date,',
                  't.name tournament_name, t.slug tournament_slug, t.start_date, t.football_format_code fmt_code,');
  n := replace(n, '''tournament_slug'', tournament_slug) order by match_date desc nulls last',
                  '''tournament_slug'', tournament_slug, ''format'', fmt_code, ''secs'', seconds_played, ''spells'', stint_count) order by match_date desc nulls last');
  n := replace(n, '''year'', extract(year from coalesce(min(start_date), min(match_date)))::int) c',
                  '''year'', extract(year from coalesce(min(start_date), min(match_date)))::int, ''format'', max(fmt_code)) c');
  n := replace(n, E'    ''teams'', coalesce(',
    E'    ''by_format'', coalesce((select jsonb_agg(b order by (b->>''apps'')::int desc) from (\n'
    || E'        select jsonb_build_object(''code'', rec.fmt_code, ''name'', coalesce(max(ff.name), ''Other''), ''rolling'', bool_or(private.tournament_is_rolling(rec.tournament_id)),\n'
    || E'          ''apps'', count(distinct match_id), ''g'', coalesce(sum(goals), 0), ''a'', coalesce(sum(assists), 0),\n'
    || E'          ''mins'', round(coalesce(sum(coalesce(seconds_played / 60.0, minutes_played)), 0)),\n'
    || E'          ''timed'', count(*) filter (where seconds_played is not null or minutes_played is not null),\n'
    || E'          ''cs'', count(*) filter (where coalesce(clean_sheet, false)), ''saves'', coalesce(sum(goalkeeper_saves), 0)) b\n'
    || E'        from rec left join public.football_formats ff on ff.code = rec.fmt_code group by rec.fmt_code) q), ''[]''::jsonb),\n'
    || E'    ''teams'', coalesce(');
  if position('fmt_code,' in n) = 0 or position('''secs''' in n) = 0 or position('''format'', max(fmt_code)' in n) = 0 or position('''by_format''' in n) = 0 then
    raise exception 'athlete_profile did not match the expected text';
  end if;
  execute n;
end $$;

-- Cross-competition leaderboards: optional p_format filter (default: all formats, as before).
do $$
declare d text; n text; f text;
  specs text[][] := array[
    array['public.get_motm_leaderboard(text,text,integer)',
          'p_limit integer DEFAULT 100)',
          'and (p_competition_id is null or m.competition_id=p_competition_id)',
          'and (p_competition_id is null or m.competition_id=p_competition_id)' || E'\n   and (p_format is null or exists (select 1 from public.tournaments ft where ft.id::text = m.tournament_id::text and ft.football_format_code = p_format))',
          'public'],
    array['public.skor_player_analysis_scores(text,text)',
          'p_tournament_id text DEFAULT NULL::text)',
          'and (p_tournament_id is null or t.tournament_id = p_tournament_id))',
          'and (p_tournament_id is null or t.tournament_id = p_tournament_id)' || E'\n                  and (p_format is null or exists (select 1 from public.tournaments ft where ft.id::text = t.tournament_id::text and ft.football_format_code = p_format)))',
          'public'],
    array['public.public_network_leaderboard(text,text,integer)',
          'p_limit integer DEFAULT 50)',
          'pmr.appearance_confirmed=true',
          'pmr.appearance_confirmed=true and (p_format is null or exists (select 1 from public.tournaments ft where ft.id::text = pmr.tournament_id::text and ft.football_format_code = p_format))',
          'roles'],
    array['public.public_institution_leaderboards(text,text,text,text,integer)',
          'p_limit integer DEFAULT 20)',
          'where p_scope_type=''institution'' or (p_scope_type in (''faculty'',''department'',''sug'') and u.unit_type=p_scope_type and u.id::text=p_scope_id)',
          'where (p_scope_type=''institution'' or (p_scope_type in (''faculty'',''department'',''sug'') and u.unit_type=p_scope_type and u.id::text=p_scope_id))' || E'\n   and (p_format is null or exists (select 1 from public.tournaments ft where ft.id::text = tp.tournament_id::text and ft.football_format_code = p_format))',
          'roles']];
  i int;
begin
  for i in 1 .. array_length(specs, 1) loop
    d := pg_get_functiondef(specs[i][1]::regprocedure);
    n := replace(d, specs[i][2], replace(specs[i][2], ')', ', p_format text DEFAULT NULL::text)'));
    n := replace(n, specs[i][3], specs[i][4]);
    if n = d or position('p_format is null' in n) = 0 or position('p_format text DEFAULT' in n) = 0 then
      raise exception '% did not match the expected text', specs[i][1];
    end if;
    execute 'drop function ' || specs[i][1];
    execute n;
    f := regexp_replace(specs[i][1], '\)$', ',text)');
    if specs[i][5] = 'public' then
      execute 'grant execute on function ' || f || ' to public, anon, authenticated, service_role';
    else
      execute 'revoke all on function ' || f || ' from public';
      execute 'grant execute on function ' || f || ' to anon, authenticated, service_role';
    end if;
  end loop;
end $$;
