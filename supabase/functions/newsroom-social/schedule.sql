-- Run after SOCIAL_WORKER_SECRET is set on the Edge Function and the identical
-- value has been saved in Supabase Vault as social_worker_secret.
-- This schedules delivery; it does not enable accounts or backfill old stories.
select cron.schedule('newsroom-social-publish', '* * * * *', $cron$
  select net.http_post(
    url := 'https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/newsroom-social',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || decrypted_secret),
    body := '{"action":"process"}'::jsonb,
    timeout_milliseconds := 120000
  ) from vault.decrypted_secrets where name = 'social_worker_secret';
$cron$);
