-- skor-npfl-sync-10m (npfl-sync-v1) also pulls from SofaScore (api.sofascore.com / www.sofascore.com).
-- It reported HTTP 200 because it swallows per-request failures, but it has written no SofaScore data
-- since 2026-08-28. NPFL matches are being updated by other means. Stopped at the owner's request.
-- Paused, not deleted. To resume: select cron.alter_job(<jobid>, active := true);
select cron.alter_job(job_id := j.jobid, active := false)
from cron.job j
where j.jobname = 'skor-npfl-sync-10m';
