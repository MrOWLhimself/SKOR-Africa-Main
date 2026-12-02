do $$
begin
  if exists (select 1 from cron.job where jobname='skor-npfl-sofascore-secondary-30m') then
    perform cron.unschedule((select jobid from cron.job where jobname='skor-npfl-sofascore-secondary-30m' limit 1));
  end if;
  perform cron.schedule(
    'skor-npfl-sofascore-secondary-30m',
    '7,37 * * * *',
    $cmd$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name='skor_project_url') || '/functions/v1/npfl-historical-sync-v3',
        headers := jsonb_build_object('Content-Type','application/json'),
        body := jsonb_build_object('action','sofascore_sync'),
        timeout_milliseconds := 25000
      )
    $cmd$
  );
end $$;
