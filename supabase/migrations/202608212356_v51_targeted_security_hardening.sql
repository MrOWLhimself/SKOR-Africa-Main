-- V51 targeted production security hardening
alter view if exists public.game_medal_table set (security_invoker = true);
alter view if exists public.game_registration_summary set (security_invoker = true);
alter view if exists public.game_schedule_clashes set (security_invoker = true);

do $$
declare r record;
begin
  for r in
    select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname = any(array[
      'add_sport_engine_group_member','advance_game_event_winner','apply_gatig_official_data_batch',
      'approve_gatig_official_data_batch','attach_sport_engine','confirm_game_event_result',
      'create_competition_sponsor_report_snapshot','create_gatig_official_data_batch','create_sport_engine_event',
      'create_sport_engine_group','finalize_competition_wizard','finalize_game_event_auto','finalize_sport_engine_event',
      'finalize_taekwondo_bout','generate_competition_master_report_snapshot','generate_competition_report_snapshot',
      'generate_game_backup_snapshot','generate_game_report_snapshot','generate_sport_engine_draw','issue_game_accreditation',
      'rank_athletics_round','rebuild_sport_rankings','recalculate_game_group_standings','recalculate_sport_engine_group',
      'recalculate_tournament_standings_db','record_game_event_unit','record_sport_engine_unit','referee_update_match_status',
      'review_game_school_registration','run_game_readiness_simulation','run_gatig_operational_simulation',
      'set_game_event_operational_status','settle_game_predictions','stage_sport_engine_score','upsert_chess_board_result',
      'upsert_sport_engine_chess_board','validate_gatig_official_data_batch'
    ])
  loop
    execute format('revoke execute on function %I.%I(%s) from anon',r.schema_name,r.proname,r.args);
  end loop;
end $$;
