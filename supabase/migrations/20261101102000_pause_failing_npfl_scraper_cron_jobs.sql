-- npfl-sofascore-full-sync-10m: failed on every run since 2026-09-19 (SofaScore returns a 403 bot
--   challenge to Supabase servers; error "next_data_missing"); it never recorded a sync run.
-- skor-npfl-source-sync-v2-10m: npfl.com.ng scraper; its sync source has been in ERROR since 2026-08-28.
-- Paused, not deleted. To resume: select cron.alter_job(<jobid>, active := true);
select cron.alter_job(job_id := j.jobid, active := false)
from cron.job j
where j.jobname in ('npfl-sofascore-full-sync-10m', 'skor-npfl-source-sync-v2-10m');
