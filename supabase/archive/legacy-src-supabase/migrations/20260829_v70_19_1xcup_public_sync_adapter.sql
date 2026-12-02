-- V70.19: activate the dedicated 1xCup public HTML adapter.
update public.competition_sync_sources
set source_type = 'CUSTOM_ADAPTER',
    adapter_key = '1xcup_public_html',
    base_url = 'https://1xcup.ng',
    teams_path = '/teams',
    players_path = '/players',
    fixtures_path = '/fixtures',
    discovery_enabled = true,
    live_sync_enabled = true,
    require_preview_approval = false,
    schedule_minutes = 60,
    status = 'ACTIVE',
    next_sync_at = now(),
    request_config = coalesce(request_config,'{}'::jsonb) || jsonb_build_object(
      'public_only', true,
      'copy_media', false,
      'team_cursor', 0,
      'batch_size', 12,
      'identity_mode', 'external_id_then_same_club_exact_name'
    ),
    updated_at = now()
where slug = '1xcup-public';
