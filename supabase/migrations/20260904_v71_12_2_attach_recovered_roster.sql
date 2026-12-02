update public.tournament_players player
set team_id = recovery_team.id
from public.teams recovery_team
where recovery_team.tournament_id = player.tournament_id
  and recovery_team.name = 'Unassigned roster (recovered)'
  and not exists (select 1 from public.teams current_team where current_team.id = player.team_id);
