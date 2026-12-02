-- Match statistics refresh job: disabled since 2026-09-02 after pg_cron "job startup timeout" failures,
-- leaving 427 queued matches. Backlog processed by hand on 2026-11-11; job restored at a gentler pace.
-- Also repoints 7 match events whose profile_id referenced deleted player profiles (they blocked recalculation).
update public.match_events e set profile_id = case when exists (select 1 from public.player_profiles p where p.id = tp.profile_id) then tp.profile_id else null end
from public.tournament_players tp
where tp.id = e.player_id and e.profile_id is not null and not exists (select 1 from public.player_profiles p where p.id = e.profile_id);
update public.match_events e set profile_id = null
where e.profile_id is not null and not exists (select 1 from public.player_profiles p where p.id = e.profile_id);

do $$ begin
  if exists (select 1 from cron.job where jobname = 'phase8-match-stats-every-minute') then
    perform cron.alter_job(job_id := (select jobid from cron.job where jobname = 'phase8-match-stats-every-minute'),
      schedule := '*/2 * * * *', command := 'select private.process_match_statistics_queue(50)', active := true);
  end if;
end $$;
