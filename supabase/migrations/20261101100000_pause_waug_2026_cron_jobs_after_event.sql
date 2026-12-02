-- WAUG 2026 ended on 2026-10-12. These jobs kept running every 5-60 minutes and were failing
-- (Scrabble sync: "Non-reciprocal pairing" / "query returned no rows"; AllSports feed: 502).
-- Paused, not deleted. To resume: select cron.alter_job(<jobid>, active := true);
select cron.alter_job(job_id := j.jobid, active := false)
from cron.job j
where j.jobname in ('waug-scrabble-source-sync-5m', 'waug-allisports-feed-5m', 'waug-recordbook-refresh');
