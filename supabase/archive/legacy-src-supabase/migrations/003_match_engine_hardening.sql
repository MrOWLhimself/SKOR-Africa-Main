-- SKOR Africa Supabase Migration 003: Match Engine Hardening
-- Run after 001_initial_schema.sql and 002_roles_and_permissions.sql.

-- Normalize common status casing from Base44 and Supabase.
ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- Safer unique constraints. UNIQUE(tournament_id, team_id) allows duplicate NULL tournament rows,
-- so we add a separate competition/season/team uniqueness path for future seasons.
CREATE UNIQUE INDEX IF NOT EXISTS standings_unique_tournament_team
  ON standings(tournament_id, team_id)
  WHERE tournament_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS standings_unique_competition_season_team
  ON standings(competition_id, season_id, team_id)
  WHERE tournament_id IS NULL AND competition_id IS NOT NULL AND season_id IS NOT NULL;

-- Helpful read indexes for live views.
CREATE INDEX IF NOT EXISTS idx_matches_competition_status ON matches(competition_id, status);
CREATE INDEX IF NOT EXISTS idx_matches_kickoff ON matches(match_date, match_time);
CREATE INDEX IF NOT EXISTS idx_match_events_created_at ON match_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tournament_players_goals ON tournament_players(tournament_id, goals DESC);
CREATE INDEX IF NOT EXISTS idx_tournament_players_assists ON tournament_players(tournament_id, assists DESC);

-- Realtime support for live scores/events.
ALTER PUBLICATION supabase_realtime ADD TABLE matches;
ALTER PUBLICATION supabase_realtime ADD TABLE match_events;
ALTER PUBLICATION supabase_realtime ADD TABLE standings;
ALTER PUBLICATION supabase_realtime ADD TABLE tournament_players;

-- Basic public read policies. Tighten later when role migration is complete.
DROP POLICY IF EXISTS "public_read_competitions" ON competitions;
CREATE POLICY "public_read_competitions" ON competitions FOR SELECT USING (is_public = true OR auth.uid() = created_by);

DROP POLICY IF EXISTS "public_read_seasons" ON seasons;
CREATE POLICY "public_read_seasons" ON seasons FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_teams" ON teams;
CREATE POLICY "public_read_teams" ON teams FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_matches" ON matches;
CREATE POLICY "public_read_matches" ON matches FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_match_events" ON match_events;
CREATE POLICY "public_read_match_events" ON match_events FOR SELECT USING (status = 'approved');

DROP POLICY IF EXISTS "public_read_standings" ON standings;
CREATE POLICY "public_read_standings" ON standings FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_tournament_players" ON tournament_players;
CREATE POLICY "public_read_tournament_players" ON tournament_players FOR SELECT USING (true);
