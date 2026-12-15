-- San Siro (ffcc) lost its tournament team limit when it was restored after a delete.
-- tournaments.max_teams came back NULL while its season still says 16, and the
-- registration page read 0 >= NULL as "full", blocking every team registration.
-- Restore the limit from the tournament's own season. Only touches this one row,
-- and only while it is still NULL.
--
-- Rollback:
--   update public.tournaments set max_teams = null
--    where id = '850b144d-3e9a-4435-abb6-fe176a1fa51c';
--   delete from public.audit_logs where action_type = 'TOURNAMENT_TEAM_LIMIT_RESTORED'
--    and tournament_id = '850b144d-3e9a-4435-abb6-fe176a1fa51c';

with fixed as (
  update public.tournaments t
     set max_teams = s.max_teams
    from public.seasons s
   where t.id = '850b144d-3e9a-4435-abb6-fe176a1fa51c'
     and s.id = t.season_id
     and t.max_teams is null
     and s.max_teams is not null
  returning t.id, t.competition_id, t.max_teams
)
insert into public.audit_logs (action_type, entity_type, entity_id, tournament_id, competition_id,
                               performed_by_role, old_value, new_value, summary)
select 'TOURNAMENT_TEAM_LIMIT_RESTORED', 'tournament', f.id, f.id, f.competition_id,
       'system_migration', jsonb_build_object('max_teams', null), jsonb_build_object('max_teams', f.max_teams),
       'Restored team limit from season after competition restore; NULL limit made the registration page show the tournament as full.'
  from fixed f;
