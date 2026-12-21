-- Imported match stats rebuild (1xCup 2026 and two other matches).
-- Why: approved match events on these matches never reached player_match_records,
-- so 92 profiles were missing goals. The appearance rule also ignored 'substitution'
-- and shoot-out events, which is the only proof of appearance for imported 1xCup
-- squads (no starters marked). A rebuild without step 1 would remove ~130 genuine appearances.
--
-- UP
-- 1. Appearance rule: a player named in a substitution (coming on or going off) or who
--    took a shoot-out kick was on the pitch. Only widens the rule; nothing else uses it
--    except the record writers (rebuild, core_full_time_publish_v1, core_record_match_event_v1).
-- 2. Back up the affected rows, then rebuild records for every non-WAUG match that has
--    approved events missing from player_match_records.
-- 3. Audit row with before/after counts.
--
-- DOWN (manual):
--   select private.restore_imported_stats_rebuild_20261222();  -- restores records + totals from backup
--   then restore the old appearance rule from audit_logs (action_type='APPEARANCE_RULE_SUBSTITUTIONS', old_value->>'definition').

do $m$
declare
  v_old text := pg_get_functiondef('private.football_appearance_v161(player_match_records)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_old, E'\r\n', E'\n');
  if strpos(v_new, $q$'cross_completed')$q$) = 0 or strpos(v_new, $q$not in('PENALTY_SHOOTOUT','PENALTIES'))));$q$) = 0 then
    raise exception 'football_appearance_v161 does not match the expected text';
  end if;
  v_new := replace(v_new, $q$not in('PENALTY_SHOOTOUT','PENALTIES'))));$q$,
$q$not in('PENALTY_SHOOTOUT','PENALTIES'))
 -- v382: substitutions prove both players were on the pitch; shoot-out takers must be on the pitch at full time.
 or exists(select 1 from public.match_events e where e.match_id=r.match_id and private.event_is_verified(e.status)
   and ((e.event_type in('substitution','sub_on','sub_off','shootout_goal','shootout_miss') and e.player_id in(r.tournament_player_id,r.profile_id))
     or (e.event_type in('substitution','sub_on','sub_off') and e.related_player_id in(r.tournament_player_id,r.profile_id))))));$q$);
  execute v_new;
  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('APPEARANCE_RULE_SUBSTITUTIONS','function','private.football_appearance_v161',
    'Appearance rule now accepts substitution and shoot-out events as proof a player was on the pitch (imported squads have no starters).',
    jsonb_build_object('definition', v_old), jsonb_build_object('definition', v_new));
end $m$;

create table if not exists private.backup_pmr_20261222 as select * from public.player_match_records where false;
create table if not exists private.backup_totals_20261222(kind text, id text, goals int, assists int, yellow_cards int, red_cards int, appearances int, avg_rating numeric);
revoke all on private.backup_pmr_20261222, private.backup_totals_20261222 from public, anon, authenticated;

do $m$
declare
  v_matches text[];
  v_tours text[];
  x text;
  v_before jsonb; v_after jsonb;
begin
  select array_agg(distinct e.match_id) into v_matches
  from public.match_events e
  join public.matches m on m.id = e.match_id
  left join public.tournament_players tp on tp.id = e.player_id
  where m.waug_event_id is null and e.player_id is not null
    and private.event_is_verified(e.status)
    and e.event_type in ('goal','penalty_goal','assist','yellow_card','red_card','own_goal','goalkeeper_save')
    and not exists (select 1 from public.player_match_records r
      where r.record_key = private.player_record_identity(e.match_id, tp.id, coalesce(e.profile_id, tp.profile_id), e.player_id, e.player_name));
  if v_matches is null then raise notice 'nothing to rebuild'; return; end if;
  select array_agg(distinct tournament_id) into v_tours from public.matches where id = any(v_matches);

  insert into private.backup_pmr_20261222 select * from public.player_match_records where match_id = any(v_matches);
  insert into private.backup_totals_20261222
    select 'tp', id, goals, assists, yellow_cards, red_cards, appearances, avg_rating from public.tournament_players where tournament_id = any(v_tours);
  insert into private.backup_totals_20261222
    select 'profile', pp.id, pp.career_goals, pp.career_assists, pp.career_yellow_cards, pp.career_red_cards, pp.career_appearances, pp.average_rating
    from public.player_profiles pp where pp.id::text in (select profile_id::text from public.tournament_players where tournament_id = any(v_tours) and profile_id is not null);

  select jsonb_build_object('records', count(*), 'goals', coalesce(sum(goals),0), 'appearances', count(*) filter (where appearance_confirmed))
    into v_before from public.player_match_records where match_id = any(v_matches);

  foreach x in array v_matches loop
    perform private.rebuild_player_match_records(x);
  end loop;

  select jsonb_build_object('records', count(*), 'goals', coalesce(sum(goals),0), 'appearances', count(*) filter (where appearance_confirmed))
    into v_after from public.player_match_records where match_id = any(v_matches);

  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('IMPORTED_MATCH_STATS_REBUILD','player_match_records','imported-matches-20261222',
    format('Rebuilt player records for %s imported matches whose approved events were missing from player stats. Backup: private.backup_pmr_20261222 / private.backup_totals_20261222.', array_length(v_matches,1)),
    v_before || jsonb_build_object('match_ids', to_jsonb(v_matches)), v_after);
end $m$;

create or replace function private.restore_imported_stats_rebuild_20261222() returns void
language plpgsql security definer set search_path to '' as $f$
declare v_matches text[];
begin
  select array_agg(m) into v_matches from public.audit_logs a, jsonb_array_elements_text(a.old_value->'match_ids') m
   where a.action_type='IMPORTED_MATCH_STATS_REBUILD' and a.entity_id='imported-matches-20261222';
  delete from public.player_match_records where match_id = any(v_matches);
  insert into public.player_match_records select * from private.backup_pmr_20261222;
  update public.tournament_players t set goals=b.goals, assists=b.assists, yellow_cards=b.yellow_cards, red_cards=b.red_cards, appearances=b.appearances, avg_rating=b.avg_rating
    from private.backup_totals_20261222 b where b.kind='tp' and t.id::text=b.id;
  update public.player_profiles p set career_goals=b.goals, career_assists=b.assists, career_yellow_cards=b.yellow_cards, career_red_cards=b.red_cards, career_appearances=b.appearances, average_rating=b.avg_rating, updated_at=now()
    from private.backup_totals_20261222 b where b.kind='profile' and p.id::text=b.id;
end $f$;
revoke all on function private.restore_imported_stats_rebuild_20261222() from public, anon, authenticated;
