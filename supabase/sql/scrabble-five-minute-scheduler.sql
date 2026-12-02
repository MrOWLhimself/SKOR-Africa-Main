do $cron$
declare job bigint;
begin
select jobid into job from cron.job where jobname='waug-scrabble-source-sync-5m';
if job is not null then perform cron.unschedule(job);end if;
perform cron.schedule('waug-scrabble-source-sync-5m','*/5 * * * *',$job$
select net.http_post(
url:=(select decrypted_secret from vault.decrypted_secrets where name='skor_project_url')||'/functions/v1/waug-scrabble-sync-v1',
headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='skor_publishable_key'),'x-skor-cron-key',(select decrypted_secret from vault.decrypted_secrets where name='competition_sync_cron_key')),
body:='{}'::jsonb,timeout_milliseconds:=55000);
$job$);
end $cron$;
