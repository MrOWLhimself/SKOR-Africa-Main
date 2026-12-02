select cron.schedule('skor-telegram-channel-delivery','* * * * *',$job$
 select net.http_post(
  url:='https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/telegram-channel-worker',
  headers:=jsonb_build_object('Content-Type','application/json','X-Worker-Secret',
   (select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key')),
  body:='{}'::jsonb,timeout_milliseconds:=55000);
$job$);
