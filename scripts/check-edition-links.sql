-- Read-only production audit. Inspect each result before considering data repairs.
select s.id season_id,s.tournament_id,t.season_id reverse_season_id,
       s.competition_id season_competition,t.competition_id tournament_competition
from public.seasons s left join public.tournaments t on t.id=s.tournament_id
where s.tournament_id is not null and
 (t.id is null or t.season_id is distinct from s.id or t.competition_id is distinct from s.competition_id);

select t.id tournament_id,t.season_id,s.tournament_id reverse_tournament_id
from public.tournaments t left join public.seasons s on s.id=t.season_id
where t.competition_id is not null and
 (s.id is null or s.tournament_id is distinct from t.id or s.competition_id is distinct from t.competition_id);

select c.id competition_id,c.current_season_id,s.competition_id season_competition
from public.competitions c left join public.seasons s on s.id=c.current_season_id
where c.current_season_id is not null and (s.id is null or s.competition_id is distinct from c.id);

select s.id season_id,t.id tournament_id,s.status season_status,t.status tournament_status
from public.seasons s join public.tournaments t on t.id=s.tournament_id
where s.status is distinct from t.status;
