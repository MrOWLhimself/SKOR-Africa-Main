-- Keep unrecoverable historical rows, but remove them from active public reads.
-- Every moved row remains recoverable in the private schema.
create table if not exists private.orphan_match_events_archive
as select e.*, now()::timestamptz archived_at, ''::text archive_reason
from public.match_events e where false;

create table if not exists private.orphan_standings_archive
as select s.*, now()::timestamptz archived_at, ''::text archive_reason
from public.standings s where false;

create table if not exists private.orphan_tournament_players_archive
as select p.*, now()::timestamptz archived_at, ''::text archive_reason
from public.tournament_players p where false;

revoke all on private.orphan_match_events_archive from public, anon, authenticated;
revoke all on private.orphan_standings_archive from public, anon, authenticated;
revoke all on private.orphan_tournament_players_archive from public, anon, authenticated;

insert into private.orphan_match_events_archive
select e.*, now(), 'Referenced match no longer exists'
from public.match_events e
where not exists (select 1 from public.matches m where m.id = e.match_id);

-- These rows reference deleted parents, so recalculation triggers cannot enqueue
-- them. Disable only user triggers for the exact quarantine deletes.
alter table public.match_events disable trigger user;
delete from public.match_events e
where not exists (select 1 from public.matches m where m.id = e.match_id);
alter table public.match_events enable trigger user;

insert into private.orphan_standings_archive
select s.*, now(), 'Referenced tournament no longer exists'
from public.standings s
where not exists (select 1 from public.tournaments t where t.id = s.tournament_id);

alter table public.standings disable trigger user;
delete from public.standings s
where not exists (select 1 from public.tournaments t where t.id = s.tournament_id);
alter table public.standings enable trigger user;

insert into private.orphan_tournament_players_archive
select p.*, now(), 'Referenced tournament no longer exists'
from public.tournament_players p
where not exists (select 1 from public.tournaments t where t.id = p.tournament_id);

alter table public.tournament_players disable trigger user;
delete from public.tournament_players p
where not exists (select 1 from public.tournaments t where t.id = p.tournament_id);
alter table public.tournament_players enable trigger user;

-- Preserve valid-tournament players whose deleted team cannot be identified by
-- placing them in one clearly marked recovery roster for organizer review.
with affected_tournaments as (
  select distinct p.tournament_id
  from public.tournament_players p
  join public.tournaments tournament on tournament.id = p.tournament_id
  left join public.teams team on team.id = p.team_id
  where team.id is null
)
insert into public.teams (name, tournament_id, season_id, competition_id, registration_status)
select 'Unassigned roster (recovered)', tournament.id, tournament.season_id,
       tournament.competition_id, 'Pending'
from affected_tournaments affected
join public.tournaments tournament on tournament.id = affected.tournament_id
where not exists (
  select 1 from public.teams existing
  where existing.tournament_id = tournament.id
    and existing.name = 'Unassigned roster (recovered)'
);

update public.tournament_players player
set team_id = recovery_team.id
from public.teams recovery_team
where recovery_team.tournament_id = player.tournament_id
  and recovery_team.name = 'Unassigned roster (recovered)'
  and not exists (select 1 from public.teams current_team where current_team.id = player.team_id);
