-- 1xCup 2026 finished on 2026-10-31 and the final crawl ran on 2026-11-01.
-- Re-saving already-recorded events is not idempotent under football_event_rules_v161
-- (substitutions re-validate against an already-updated lineup; re-saved yellow cards become
-- second_yellow_red), so the recurring syncs are paused. To resume: select cron.alter_job(<jobid>, active := true);
select cron.alter_job(job_id := j.jobid, active := false)
from cron.job j
where j.jobname in ('skor-1xcup-live-sync-1m','skor-1xcup-lineup-sync','skor-1xcup-stats-sync-5m','skor-1xcup-player-season-sync','skor-1xcup-player-photo-crawl-1m');
