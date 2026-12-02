-- v335: official-table imports no longer crash. Safe to re-run.
-- Source syncs (e.g. npfl-source-sync-v2) upsert the official league table with ids like 'stand-<tournament>-<team>'.
-- The standings engine rebuilds overall rows with new ids, so those upserts hit the one-row-per-team rule and the whole
-- sync failed ("duplicate key ... standings_one_team_per_tournament_stage_idx"); the NPFL jobs had been switched off since
-- 1 Nov. Now an insert of such a row updates the team's existing overall row instead.

create or replace function private.standings_merge_sync_insert() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.stage_id is null and new.id like 'stand-%' then
    update public.standings s set team_name = coalesce(new.team_name, s.team_name), played = new.played, won = new.won, drawn = new.drawn, lost = new.lost,
      goals_for = new.goals_for, goals_against = new.goals_against, goal_difference = new.goal_difference, points = new.points, updated_at = now()
     where s.tournament_id = new.tournament_id and s.team_id = new.team_id and s.stage_id is null
       and coalesce(s.group_name, '') = coalesce(new.group_name, '') and s.id <> new.id;
    if found then return null; end if;  -- merged into the existing row; skip this insert
  end if;
  return new;
end $$;

drop trigger if exists trg_00_standings_merge_sync on public.standings;
create trigger trg_00_standings_merge_sync before insert on public.standings
  for each row execute function private.standings_merge_sync_insert();

-- NPFL imports back on (the SofaScore secondary job stays paused, as decided earlier).
select cron.alter_job(jobid, active := true) from cron.job where jobname in ('skor-npfl-source-sync-v2-10m');
