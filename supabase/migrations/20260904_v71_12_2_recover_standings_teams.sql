-- Restore team rows that are still represented by valid tournament standings.
-- A fresh team id is used because some historical ids were shared across sports.
with missing as (
  select distinct on (s.tournament_id, lower(btrim(s.team_name)))
    s.tournament_id,
    btrim(s.team_name) as team_name,
    t.season_id,
    t.competition_id
  from public.standings s
  join public.tournaments t on t.id = s.tournament_id
  left join public.teams current_team on current_team.id = s.team_id
  where current_team.id is null
    and nullif(btrim(s.team_name), '') is not null
    and not exists (
      select 1 from public.teams candidate
      where candidate.tournament_id = s.tournament_id
        and lower(btrim(candidate.name)) = lower(btrim(s.team_name))
    )
  order by s.tournament_id, lower(btrim(s.team_name)), s.id
)
insert into public.teams (name, tournament_id, season_id, competition_id, registration_status)
select team_name, tournament_id, season_id, competition_id, 'Confirmed'
from missing;

update public.standings s
set team_id = resolved.id
from public.teams resolved
where resolved.tournament_id = s.tournament_id
  and lower(btrim(resolved.name)) = lower(btrim(s.team_name))
  and not exists (select 1 from public.teams current_team where current_team.id = s.team_id);
