-- SKOR Africa v71.12.2: canonical competition, season and standing links.

update public.tournaments set status = 'Live' where status in ('Active', 'Ongoing');
update public.tournaments set status = 'Ended' where status = 'Completed';

insert into public.seasons (
  id, competition_id, tournament_id, organization_id, name, status,
  start_date, end_date, year, tournament_type, created_by
)
select
  'season-' || gen_random_uuid()::text,
  t.competition_id,
  t.id,
  t.organization_id,
  t.name,
  case when t.status = 'Ended' then 'Completed' else 'Active' end,
  t.start_date,
  t.end_date,
  coalesce(nullif(substring(t.name from '(20[0-9]{2})'), '')::integer, extract(year from coalesce(t.start_date, current_date))::integer),
  t.tournament_type,
  t.created_by
from public.tournaments t
where t.season_id is null
  and t.competition_id is not null
  and not exists (select 1 from public.seasons s where s.tournament_id = t.id);

update public.tournaments t
   set season_id = s.id
  from public.seasons s
 where t.season_id is null
   and s.tournament_id = t.id;

update public.teams x
   set season_id = t.season_id,
       competition_id = coalesce(x.competition_id, t.competition_id)
  from public.tournaments t
 where x.tournament_id = t.id
   and (x.season_id is distinct from t.season_id or x.competition_id is null);

update public.matches m
   set season_id = t.season_id,
       competition_id = coalesce(m.competition_id, t.competition_id)
  from public.tournaments t
 where m.tournament_id = t.id
   and (m.season_id is distinct from t.season_id or m.competition_id is null);

update public.tournament_players p
   set season_id = t.season_id,
       competition_id = coalesce(p.competition_id, t.competition_id)
  from public.tournaments t
 where p.tournament_id = t.id
   and (p.season_id is distinct from t.season_id or p.competition_id is null);

insert into public.standings (
  id, tournament_id, season_id, competition_id, team_id, team_name,
  played, won, drawn, lost, goals_for, goals_against, goal_difference, points
)
select
  gen_random_uuid()::text,
  t.id,
  t.season_id,
  t.competition_id,
  tm.id,
  tm.name,
  0, 0, 0, 0, 0, 0, 0, 0
from public.tournaments t
join public.teams tm on tm.tournament_id = t.id
where t.slug = 'tcc-league-2026-27'
  and not exists (
    select 1 from public.standings s
    where s.tournament_id = t.id and s.team_id = tm.id
  );

create or replace function private.sync_competition_status_from_tournaments(p_competition_id text)
returns void
language plpgsql
security invoker
set search_path = public, private
as $$
begin
  update public.competitions c
     set status = case
       when exists (select 1 from public.tournaments t where t.competition_id = p_competition_id and t.status in ('Draft', 'Open', 'Live')) then 'Active'
       when exists (select 1 from public.tournaments t where t.competition_id = p_competition_id) then 'Completed'
       else c.status
     end,
     updated_at = now()
   where c.id = p_competition_id;
end;
$$;

create or replace function private.tg_sync_competition_status_from_tournaments()
returns trigger
language plpgsql
security invoker
set search_path = public, private
as $$
begin
  if tg_op = 'DELETE' then
    perform private.sync_competition_status_from_tournaments(old.competition_id);
    return old;
  end if;

  perform private.sync_competition_status_from_tournaments(new.competition_id);
  if tg_op = 'UPDATE' and old.competition_id is distinct from new.competition_id then
    perform private.sync_competition_status_from_tournaments(old.competition_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_competition_status_from_tournaments on public.tournaments;
create trigger trg_sync_competition_status_from_tournaments
after insert or delete or update of status, competition_id on public.tournaments
for each row execute function private.tg_sync_competition_status_from_tournaments();

do $$
declare r record;
begin
  for r in select id from public.competitions loop
    perform private.sync_competition_status_from_tournaments(r.id);
  end loop;
end;
$$;

create unique index if not exists seasons_one_per_tournament_idx
  on public.seasons (tournament_id) where tournament_id is not null;

create unique index if not exists standings_one_team_per_tournament_stage_idx
  on public.standings (tournament_id, team_id, coalesce(stage_id, ''), coalesce(group_name, ''));
