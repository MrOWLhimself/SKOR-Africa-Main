-- ============================================================
-- SKOR Africa — Supabase Migration 001: Initial Schema
-- Phase 3 (RLS) + Phase 4 setup
-- Run this in your Supabase SQL Editor or via `supabase db push`
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_net";  -- needed for HTTP calls in triggers

-- ── PROFILES ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  photo_url TEXT,
  position TEXT,
  date_of_birth DATE,
  nationality TEXT DEFAULT 'Nigerian',
  bio TEXT,
  is_verified BOOLEAN DEFAULT false,
  career_goals INT DEFAULT 0,
  career_assists INT DEFAULT 0,
  career_appearances INT DEFAULT 0,
  career_yellow_cards INT DEFAULT 0,
  career_red_cards INT DEFAULT 0,
  current_team TEXT,
  current_club_id UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ── ORGANIZATIONS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  type TEXT DEFAULT 'other',
  description TEXT,
  logo_url TEXT,
  city TEXT,
  state TEXT,
  country TEXT DEFAULT 'Nigeria',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── COMPETITIONS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS competitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  sport TEXT NOT NULL DEFAULT 'Football',
  description TEXT,
  logo_url TEXT,
  banner_url TEXT,
  accent_color TEXT DEFAULT '#BFFE00',
  is_public BOOLEAN DEFAULT true,
  status TEXT DEFAULT 'Draft',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ── SEASONS ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'Draft',
  start_date DATE,
  end_date DATE,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── CLUBS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS clubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  logo_url TEXT,
  city TEXT,
  state TEXT,
  home_ground TEXT,
  owner_user_id UUID REFERENCES auth.users(id),
  manager_email TEXT,
  claim_status TEXT DEFAULT 'unclaimed',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── TEAMS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  tournament_id UUID,  -- legacy Base44 reference
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  club_id UUID REFERENCES clubs(id) ON DELETE SET NULL,
  logo_url TEXT,
  registration_status TEXT DEFAULT 'Pending',
  amount_paid NUMERIC DEFAULT 0,
  amount_due NUMERIC DEFAULT 0,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── MATCHES ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID,  -- legacy
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  stage_id UUID,
  home_team_id UUID REFERENCES teams(id) ON DELETE RESTRICT,
  away_team_id UUID REFERENCES teams(id) ON DELETE RESTRICT,
  home_team_name TEXT,
  away_team_name TEXT,
  home_score INT DEFAULT 0,
  away_score INT DEFAULT 0,
  status TEXT DEFAULT 'Scheduled',
  match_date DATE,
  match_time TEXT,
  venue TEXT,
  livestream_link TEXT,
  round_number INT,
  round_name TEXT,
  locked BOOLEAN DEFAULT false,
  referee_name TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ── MATCH EVENTS (source of truth for all player stats) ──────
CREATE TABLE IF NOT EXISTS match_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  tournament_id UUID,
  season_id UUID,
  competition_id UUID,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  player_id UUID,           -- legacy TournamentPlayer.id
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  player_name TEXT,
  event_type TEXT NOT NULL,  -- goal|penalty_goal|own_goal|yellow_card|red_card|assist|sub_on|sub_off|foul
  minute INT,
  related_player_id UUID,    -- assist giver / sub partner
  related_player_name TEXT,
  status TEXT DEFAULT 'approved',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── STANDINGS (server-calculated — never manually edited) ────
CREATE TABLE IF NOT EXISTS standings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID,
  season_id UUID REFERENCES seasons(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES competitions(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  team_name TEXT,
  played INT DEFAULT 0,
  won INT DEFAULT 0,
  drawn INT DEFAULT 0,
  lost INT DEFAULT 0,
  goals_for INT DEFAULT 0,
  goals_against INT DEFAULT 0,
  goal_difference INT DEFAULT 0,
  points INT DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(tournament_id, team_id)
);

-- ── TOURNAMENT PLAYERS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS tournament_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID,
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  jersey_number INT,
  position TEXT,
  goals INT DEFAULT 0,
  assists INT DEFAULT 0,
  yellow_cards INT DEFAULT 0,
  red_cards INT DEFAULT 0,
  own_goals INT DEFAULT 0,
  appearances INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── AUDIT LOGS ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  tournament_id UUID,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  performed_by_role TEXT,
  old_value JSONB,
  new_value JSONB,
  summary TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── INDEXES ──────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);
CREATE INDEX IF NOT EXISTS idx_matches_season ON matches(season_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_match_events_match ON match_events(match_id);
CREATE INDEX IF NOT EXISTS idx_match_events_tournament ON match_events(tournament_id);
CREATE INDEX IF NOT EXISTS idx_match_events_player ON match_events(player_id);
CREATE INDEX IF NOT EXISTS idx_match_events_profile ON match_events(profile_id);
CREATE INDEX IF NOT EXISTS idx_standings_tournament ON standings(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_players_tournament ON tournament_players(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_players_team ON tournament_players(team_id);
CREATE INDEX IF NOT EXISTS idx_tournament_players_profile ON tournament_players(profile_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tournament ON audit_logs(tournament_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_match ON audit_logs(match_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action_type);

-- ============================================================
-- ROW LEVEL SECURITY (Phase 3)
-- ============================================================

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE standings ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function: check if current user is admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (auth.jwt()->'user_metadata'->>'role') = 'admin',
    false
  );
$$;

-- Helper function: check if current user is organizer or admin
CREATE OR REPLACE FUNCTION is_organizer_or_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (auth.jwt()->'user_metadata'->>'role') IN ('admin', 'organizer', 'super_admin'),
    false
  );
$$;

-- ── profiles ─────────────────────────────────────────────────
-- Public read; users can update their own; admins can update all
CREATE POLICY "profiles_read"        ON profiles FOR SELECT USING (true);
CREATE POLICY "profiles_own_update"  ON profiles FOR UPDATE USING (auth.uid() = user_id OR is_admin());
CREATE POLICY "profiles_admin_all"   ON profiles FOR ALL USING (is_admin());

-- ── competitions ─────────────────────────────────────────────
-- Public read; organizer/admin write
CREATE POLICY "competitions_read"    ON competitions FOR SELECT USING (is_public = true OR auth.uid() = created_by OR is_admin());
CREATE POLICY "competitions_insert"  ON competitions FOR INSERT WITH CHECK (is_organizer_or_admin());
CREATE POLICY "competitions_update"  ON competitions FOR UPDATE USING (auth.uid() = created_by OR is_admin());
CREATE POLICY "competitions_delete"  ON competitions FOR DELETE USING (auth.uid() = created_by OR is_admin());

-- ── seasons ──────────────────────────────────────────────────
CREATE POLICY "seasons_read"   ON seasons FOR SELECT USING (true);
CREATE POLICY "seasons_write"  ON seasons FOR ALL USING (is_organizer_or_admin());

-- ── clubs ────────────────────────────────────────────────────
CREATE POLICY "clubs_read"    ON clubs FOR SELECT USING (true);
CREATE POLICY "clubs_update"  ON clubs FOR UPDATE USING (auth.uid() = owner_user_id OR is_admin());
CREATE POLICY "clubs_admin"   ON clubs FOR ALL USING (is_admin());

-- ── teams ────────────────────────────────────────────────────
CREATE POLICY "teams_read"    ON teams FOR SELECT USING (true);
CREATE POLICY "teams_insert"  ON teams FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "teams_update"  ON teams FOR UPDATE USING (auth.uid() = created_by OR is_admin());
CREATE POLICY "teams_delete"  ON teams FOR DELETE USING (auth.uid() = created_by OR is_admin());

-- ── matches ──────────────────────────────────────────────────
-- Public read; owner or admin can write; locked matches block direct edits
CREATE POLICY "matches_read"    ON matches FOR SELECT USING (true);
CREATE POLICY "matches_insert"  ON matches FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "matches_update"  ON matches FOR UPDATE USING (
  (auth.uid() = created_by OR is_admin()) AND (locked = false OR is_admin())
);
CREATE POLICY "matches_delete"  ON matches FOR DELETE USING (auth.uid() = created_by OR is_admin());

-- ── match_events ─────────────────────────────────────────────
CREATE POLICY "events_read"    ON match_events FOR SELECT USING (true);
CREATE POLICY "events_insert"  ON match_events FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "events_update"  ON match_events FOR UPDATE USING (auth.uid() = created_by OR is_admin());
CREATE POLICY "events_delete"  ON match_events FOR DELETE USING (auth.uid() = created_by OR is_admin());

-- ── standings (server-only writes) ───────────────────────────
CREATE POLICY "standings_read"          ON standings FOR SELECT USING (true);
-- Only service role can write standings (enforced via edge functions using service key)
CREATE POLICY "standings_service_write" ON standings FOR ALL USING (auth.role() = 'service_role');

-- ── tournament_players ───────────────────────────────────────
CREATE POLICY "tp_read"    ON tournament_players FOR SELECT USING (true);
CREATE POLICY "tp_insert"  ON tournament_players FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tp_update"  ON tournament_players FOR UPDATE USING (auth.uid() IS NOT NULL OR is_admin());
CREATE POLICY "tp_delete"  ON tournament_players FOR DELETE USING (is_admin());

-- ── audit_logs (admin read-only) ─────────────────────────────
CREATE POLICY "audit_admin_read"  ON audit_logs FOR SELECT USING (is_admin());
CREATE POLICY "audit_server_write" ON audit_logs FOR INSERT WITH CHECK (auth.role() = 'service_role' OR is_admin());

-- ============================================================
-- TRIGGERS: Auto-updated timestamps
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER matches_updated_at BEFORE UPDATE ON matches
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER competitions_updated_at BEFORE UPDATE ON competitions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- TRIGGER: Auto-recalculate standings when match completed
-- Requires pg_net extension and SUPABASE_URL/SERVICE_ROLE_KEY app settings
-- ============================================================

CREATE OR REPLACE FUNCTION trigger_recalculate_standings()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  -- Only fire when status transitions to 'Completed'
  IF NEW.status = 'Completed' AND (OLD.status IS NULL OR OLD.status != 'Completed') THEN
    PERFORM net.http_post(
      url     := current_setting('app.supabase_url') || '/functions/v1/recalculate_standings',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('app.service_role_key')
      ),
      body    := jsonb_build_object('tournament_id', NEW.tournament_id)::text
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_match_completed
AFTER UPDATE ON matches
FOR EACH ROW EXECUTE FUNCTION trigger_recalculate_standings();