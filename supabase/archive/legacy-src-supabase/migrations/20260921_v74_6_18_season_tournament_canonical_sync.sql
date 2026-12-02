-- Production migration already applied on 2026-09-21.
-- Canonical edition participation uses season_clubs. No duplicate participation table.
-- A club may field multiple squads, therefore uniqueness is season_id + team_id.
DROP INDEX IF EXISTS public.season_clubs_one_club_per_season_idx;
DROP INDEX IF EXISTS public.team_registrations_one_club_per_season_idx;
CREATE UNIQUE INDEX IF NOT EXISTS season_clubs_one_team_per_season_idx ON public.season_clubs(season_id,team_id) WHERE team_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS team_registrations_one_team_per_season_idx ON public.team_registrations(season_id,team_id) WHERE season_id IS NOT NULL AND team_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tournaments_one_per_season_idx ON public.tournaments(season_id) WHERE season_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS matches_edition_scope_idx ON public.matches(competition_id,season_id,tournament_id);
