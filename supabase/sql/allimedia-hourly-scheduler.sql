-- Preserve the existing job command and switch Allimedia to hourly.
DO $$ DECLARE target bigint; BEGIN
 FOR target IN SELECT jobid FROM cron.job WHERE jobname ILIKE '%allisports%' OR command ILIKE '%waug-allisports-sync%' LOOP
  PERFORM cron.alter_job(target, schedule => '0 * * * *');
 END LOOP;
END $$;
