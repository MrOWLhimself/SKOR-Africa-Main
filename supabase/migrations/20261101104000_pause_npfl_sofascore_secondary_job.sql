-- skor-npfl-sofascore-secondary-30m (npfl-historical-sync-v3): SofaScore blocks Supabase servers with a
-- 403 bot challenge, so this job failed on every run. Stopped at the owner's request (2026-11-01).
-- Paused, not deleted. To resume: select cron.alter_job(<jobid>, active := true);
select cron.alter_job(job_id := j.jobid, active := false)
from cron.job j
where j.jobname = 'skor-npfl-sofascore-secondary-30m';
