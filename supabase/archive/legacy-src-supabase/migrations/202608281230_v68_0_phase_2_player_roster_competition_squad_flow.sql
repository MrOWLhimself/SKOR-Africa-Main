alter table public.team_players
  add column if not exists requested_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by text,
  add column if not exists review_note text,
  add column if not exists activated_date date;

alter table public.tournament_players
  add column if not exists club_id text,
  add column if not exists team_player_id text,
  add column if not exists competition_id text,
  add column if not exists user_id text,
  add column if not exists status text,
  add column if not exists registration_status text,
  add column if not exists source text;

alter table public.team_registrations
  add column if not exists squad_reviewed_at timestamptz,
  add column if not exists squad_reviewed_by text,
  add column if not exists squad_review_note text;

create unique index if not exists team_players_active_profile_per_club_uq
  on public.team_players (club_id, profile_id)
  where club_id is not null and profile_id is not null
    and coalesce(status, 'active') not in ('released','rejected','declined');

create index if not exists team_players_club_status_requested_idx
  on public.team_players (club_id, status, requested_at desc)
  where club_id is not null;

create index if not exists team_players_user_profile_idx
  on public.team_players (user_id, profile_id)
  where user_id is not null or profile_id is not null;

drop index if exists public.tournament_players_team_profile_uq;
create unique index if not exists tournament_players_tournament_team_profile_uq
  on public.tournament_players (tournament_id, team_id, profile_id)
  where tournament_id is not null and tournament_id <> '' and team_id is not null and profile_id is not null;
create unique index if not exists tournament_players_competition_team_profile_uq
  on public.tournament_players (competition_id, team_id, profile_id)
  where (tournament_id is null or tournament_id = '') and competition_id is not null and competition_id <> '' and team_id is not null and profile_id is not null;

create index if not exists tournament_players_competition_team_idx
  on public.tournament_players (competition_id, team_id)
  where competition_id is not null;

create index if not exists tournament_players_team_player_idx
  on public.tournament_players (team_player_id)
  where team_player_id is not null;

create index if not exists team_registrations_squad_review_idx
  on public.team_registrations (competition_id, squad_submission_status, players_submitted_at)
  where competition_id is not null;

drop policy if exists tournament_players_manager_insert on public.tournament_players;
drop policy if exists tournament_players_manager_update on public.tournament_players;
drop policy if exists tournament_players_manager_delete on public.tournament_players;

create policy tournament_players_manager_insert
on public.tournament_players for insert
to authenticated
with check (private.can_manage_team(team_id) or private.can_manage_tournament(tournament_id));

create policy tournament_players_manager_update
on public.tournament_players for update
to authenticated
using (private.can_manage_team(team_id) or private.can_manage_tournament(tournament_id))
with check (private.can_manage_team(team_id) or private.can_manage_tournament(tournament_id));

create policy tournament_players_manager_delete
on public.tournament_players for delete
to authenticated
using (private.can_manage_team(team_id) or private.can_manage_tournament(tournament_id));
