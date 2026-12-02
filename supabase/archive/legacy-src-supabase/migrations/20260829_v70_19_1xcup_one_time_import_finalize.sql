do $$
begin
  if exists (select 1 from cron.job where jobname='skor-1xcup-public-sync-20m') then
    perform cron.unschedule((select jobid from cron.job where jobname='skor-1xcup-public-sync-20m' limit 1));
  end if;

  update public.competition_sync_sources
  set live_sync_enabled = false,
      next_sync_at = null,
      status = 'ACTIVE',
      health_status = 'HEALTHY',
      last_error = null,
      request_config = coalesce(request_config,'{}'::jsonb) || jsonb_build_object(
        'mode', 'manual_resumable',
        'batch_size', 3,
        'max_pages', 10,
        'team_cursor', 0,
        'one_time_import_complete', true,
        'last_verified_mapped_teams', 100
      ),
      updated_at = now()
  where slug = '1xcup-public';
end $$;
