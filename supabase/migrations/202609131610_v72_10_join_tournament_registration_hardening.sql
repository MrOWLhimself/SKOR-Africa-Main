alter table public.teams
  add column if not exists coach_name text,
  add column if not exists registration_source text not null default 'internal';

create unique index if not exists teams_public_join_one_manager_per_tournament_uidx
  on public.teams (tournament_id, manager_user_id)
  where registration_source = 'public_join'
    and tournament_id is not null
    and manager_user_id is not null;
