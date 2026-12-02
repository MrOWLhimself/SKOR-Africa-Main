-- V70.22 1xCup certification pass
-- Live production migration was applied through Supabase on 2026-08-29.
-- This source migration keeps the certification rules with the repository.

-- Event-derived evidence represents a real appearance. The canonical rebuild
-- must not leave a player provisional merely because minutes/starter data is absent.
do $$
declare v_def text;
begin
  v_def := pg_get_functiondef('private.rebuild_player_match_records(text)'::regprocedure);
  if position('player_name,is_starter,appearance_confirmed,evidence_source' in v_def)=0 then
    v_def := replace(v_def,
      'tournament_player_id,profile_id,player_name,is_starter,evidence_source,',
      'tournament_player_id,profile_id,player_name,is_starter,appearance_confirmed,evidence_source,');
    v_def := replace(v_def,
      'coalesce(nullif(e.player_name,''''),tp.display_name,''Unknown player''),false,''match_event'',''reconstructed'',70,',
      'coalesce(nullif(e.player_name,''''),tp.display_name,''Unknown player''),false,true,''match_event'',''reconstructed'',70,');
    execute v_def;
  end if;
end $$;

comment on function private.rebuild_player_match_records(text) is
'Canonical player-match rebuild. Confirmed/approved match events prove the named player entered the match. Lineups and organizer confirmations remain authoritative for starter/minutes details.';

-- Automatic 1xCup sync source state. The dedicated pg_cron job is created in
-- production using Vault secrets and calls competition-import-template every minute.
update public.competition_sync_sources
set live_sync_enabled=true,
    schedule_minutes=1,
    status='ACTIVE',
    health_status='HEALTHY',
    request_config=coalesce(request_config,'{}'::jsonb) || jsonb_build_object(
      'mode','automatic_live',
      'sync_frequency_minutes',1,
      'live_result_sync',true,
      'live_event_sync',true,
      'sync_window','today_and_previous_day',
      'manual_override_protection',true
    ),
    updated_at=now()
where slug='1xcup-public';
