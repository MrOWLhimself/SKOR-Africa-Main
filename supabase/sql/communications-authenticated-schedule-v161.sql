-- The existing schedule is retained; its request now carries the protected worker key.
do $$ declare j bigint; begin
 select jobid into j from cron.job where jobname='skor-communications-processor';
 if j is null then raise exception 'Communications schedule not found';end if;
 perform cron.alter_job(j,command:=$cmd$select net.http_post(url:='https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/communications-engine?action=cron',headers:=jsonb_build_object('Content-Type','application/json','X-Worker-Secret',(select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key')),body:='{}'::jsonb);$cmd$);
end $$;
