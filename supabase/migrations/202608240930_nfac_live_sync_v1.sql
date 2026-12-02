-- NFAC Super Cup official-feed synchronization, invoked every five minutes.
select vault.create_secret(
  'https://cqnvtzzenifzeojeotcx.supabase.co',
  'skor_project_url',
  'SKOR project URL used by scheduled Edge Functions'
);

select vault.create_secret(
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNxbnZ0enplbmlmemVvamVvdGN4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5NzY4NzMsImV4cCI6MjEwMTU1Mjg3M30.pFm2LbiSY_6C0gMkY3iVxCA_YRTgMsoMQ81hPfziLi0',
  'skor_publishable_key',
  'SKOR publishable key used to authenticate scheduled Edge Functions'
);

select cron.schedule(
  'skor-nfac-live-sync-5m',
  '*/5 * * * *',
  $cron$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'skor_project_url') || '/functions/v1/nfac-live-sync-v1',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'skor_publishable_key')
      ),
      body := jsonb_build_object('scheduled_at', now()),
      timeout_milliseconds := 15000
    ) as request_id;
  $cron$
);
