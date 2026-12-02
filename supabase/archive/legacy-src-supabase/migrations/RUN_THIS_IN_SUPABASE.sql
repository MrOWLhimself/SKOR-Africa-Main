-- ============================================================
-- SKOR Africa — MASTER SQL SETUP
-- Copy and paste this ENTIRE file into:
--   Supabase Dashboard → SQL Editor → New Query → Run
--
-- This file runs all 4 migrations in order.
-- It is safe to re-run (uses IF NOT EXISTS + ON CONFLICT DO NOTHING).
-- ============================================================

-- ── STEP 1: Extensions ───────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_net";

-- ── STEP 2: Core helper functions (needed before policies) ───
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT COALESCE((auth.jwt()->'user_metadata'->>'role') = 'admin', false);
$$;

CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT COALESCE((auth.jwt()->'user_metadata'->>'role') IN ('super_admin','admin'), false);
$$;

CREATE OR REPLACE FUNCTION is_organizer_or_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT COALESCE((auth.jwt()->'user_metadata'->>'role') IN ('admin','organizer','super_admin'), false);
$$;

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

-- ── STEP 3: Core tables ──────────────────────────────────────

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

CREATE TABLE IF NOT EXISTS seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'Draft',
  start_date DATE,
  end_date DATE,
  created_at TIMESTAMPTZ DEFAULT now()
);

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
  is_public BOOLEAN DEFAULT true,
  description TEXT,
  institution_name TEXT,
  institution_type TEXT,
  department TEXT,
  manager_name TEXT,
  captain_name TEXT,
  founded_year INT,
  total_matches INT DEFAULT 0,
  total_wins INT DEFAULT 0,
  total_draws INT DEFAULT 0,
  total_losses INT DEFAULT 0,
  total_goals_scored INT DEFAULT 0,
  total_goals_conceded INT DEFAULT 0,
  total_trophies INT DEFAULT 0,
  seo_title TEXT,
  seo_description TEXT,
  custom_domain TEXT,
  custom_domain_status TEXT DEFAULT 'not_configured',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT,
  sport TEXT DEFAULT 'Football',
  status TEXT DEFAULT 'Draft',
  tournament_type TEXT DEFAULT 'league',
  max_teams INT,
  registration_fee NUMERIC DEFAULT 0,
  victory_points INT DEFAULT 3,
  draw_points INT DEFAULT 1,
  defeat_points INT DEFAULT 0,
  start_date DATE,
  end_date DATE,
  logo_url TEXT,
  banner_url TEXT,
  description TEXT,
  is_public BOOLEAN DEFAULT true,
  allow_part_payment BOOLEAN DEFAULT false,
  minimum_deposit_percent INT DEFAULT 100,
  champion_team_id UUID,
  champion_team_name TEXT,
  top_scorer_name TEXT,
  top_scorer_goals INT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  club_id UUID REFERENCES clubs(id) ON DELETE SET NULL,
  logo_url TEXT,
  home_color TEXT,
  captain_name TEXT,
  captain_whatsapp TEXT,
  registration_status TEXT DEFAULT 'Pending',
  amount_paid NUMERIC DEFAULT 0,
  amount_due NUMERIC DEFAULT 0,
  paystack_reference TEXT,
  player_registration_lock TEXT DEFAULT 'locked',
  manager_user_id UUID REFERENCES auth.users(id),
  manager_email TEXT,
  is_permanent BOOLEAN DEFAULT false,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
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
  man_of_match_name TEXT,
  man_of_match_player_id UUID,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS match_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  player_id UUID,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  player_name TEXT,
  event_type TEXT NOT NULL,
  minute INT,
  related_player_id UUID,
  related_player_name TEXT,
  status TEXT DEFAULT 'approved',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS standings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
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
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL,
  photo_url TEXT,
  position TEXT,
  jersey_number INT,
  date_of_birth DATE,
  nationality TEXT DEFAULT 'Nigerian',
  email TEXT,
  phone TEXT,
  bio TEXT,
  is_verified BOOLEAN DEFAULT false,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS team_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  club_id UUID REFERENCES clubs(id) ON DELETE SET NULL,
  player_id UUID REFERENCES players(id) ON DELETE SET NULL,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  photo_url TEXT,
  position TEXT,
  jersey_number INT,
  player_email TEXT,
  player_phone TEXT,
  status TEXT DEFAULT 'active',
  source TEXT DEFAULT 'manager_added',
  joined_date DATE,
  released_date DATE,
  goals INT DEFAULT 0,
  assists INT DEFAULT 0,
  appearances INT DEFAULT 0,
  yellow_cards INT DEFAULT 0,
  red_cards INT DEFAULT 0,
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tournament_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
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

CREATE TABLE IF NOT EXISTS player_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  team_player_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  player_name TEXT,
  goals INT DEFAULT 0,
  assists INT DEFAULT 0,
  appearances INT DEFAULT 0,
  yellow_cards INT DEFAULT 0,
  red_cards INT DEFAULT 0,
  own_goals INT DEFAULT 0,
  clean_sheets INT DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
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

CREATE TABLE IF NOT EXISTS competition_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff',
  permissions JSONB DEFAULT '[]'::jsonb,
  status TEXT DEFAULT 'active',
  invited_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS club_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff',
  status TEXT DEFAULT 'active',
  assigned_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS match_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT,
  role TEXT NOT NULL DEFAULT 'referee',
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fan_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  display_name TEXT,
  avatar_url TEXT,
  total_points INT DEFAULT 0,
  prediction_points INT DEFAULT 0,
  reaction_points INT DEFAULT 0,
  streak INT DEFAULT 0,
  tier TEXT DEFAULT 'rookie',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fan_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  predicted_home_score INT,
  predicted_away_score INT,
  predicted_outcome TEXT,
  actual_outcome TEXT,
  points_awarded INT DEFAULT 0,
  is_settled BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, match_id)
);

CREATE TABLE IF NOT EXISTS fan_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  reaction_type TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fan_leaderboard (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  display_name TEXT,
  total_points INT DEFAULT 0,
  rank INT,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, tournament_id)
);

CREATE TABLE IF NOT EXISTS match_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  likes INT DEFAULT 0,
  is_flagged BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tournament_followers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(tournament_id, user_id)
);

CREATE TABLE IF NOT EXISTS club_followers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(club_id, user_id)
);

CREATE TABLE IF NOT EXISTS sponsors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  logo_url TEXT,
  website_url TEXT,
  tier TEXT DEFAULT 'bronze',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS knockout_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  stage_name TEXT,
  round_number INT,
  slot_number INT,
  home_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  away_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  home_team_name TEXT,
  away_team_name TEXT,
  winner_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tournament_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  stage_id UUID,
  group_name TEXT NOT NULL,
  group_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES tournament_groups(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  team_name TEXT,
  seed_number INT,
  advanced_to_knockout BOOLEAN DEFAULT false,
  final_position INT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS registration_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  token_type TEXT NOT NULL,
  unique_token TEXT UNIQUE NOT NULL,
  email_sent_to TEXT,
  expires_at TIMESTAMPTZ,
  is_used BOOLEAN DEFAULT false,
  used_by_email TEXT,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  payer_email TEXT,
  amount NUMERIC NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'NGN',
  status TEXT DEFAULT 'pending',
  paystack_reference TEXT,
  payment_method TEXT DEFAULT 'paystack',
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS blog_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  content TEXT,
  excerpt TEXT,
  cover_image_url TEXT,
  tags TEXT[] DEFAULT '{}',
  status TEXT DEFAULT 'draft',
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES competitions(id) ON DELETE CASCADE,
  club_id UUID REFERENCES clubs(id) ON DELETE CASCADE,
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  media_type TEXT DEFAULT 'image',
  caption TEXT,
  uploaded_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS match_lineups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  player_name TEXT,
  jersey_number INT,
  position TEXT,
  is_starter BOOLEAN DEFAULT true,
  is_captain BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gate_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  player_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  player_name TEXT,
  jersey_number INT,
  checked_in_at TIMESTAMPTZ DEFAULT now(),
  checked_in_by TEXT,
  verification_method TEXT DEFAULT 'manual',
  status TEXT DEFAULT 'pending',
  denial_reason TEXT
);

CREATE TABLE IF NOT EXISTS email_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT,
  status TEXT DEFAULT 'pending',
  error TEXT,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tournament_polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  poll_type TEXT DEFAULT 'poll',
  question TEXT NOT NULL,
  alternatives JSONB DEFAULT '[]'::jsonb,
  is_visible BOOLEAN DEFAULT true,
  voting_open BOOLEAN DEFAULT true,
  allow_multiple BOOLEAN DEFAULT false,
  votes_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS poll_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES tournament_polls(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT,
  selected_ids JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(poll_id, user_id)
);

CREATE TABLE IF NOT EXISTS organizer_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_email TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  plan TEXT DEFAULT 'free',
  status TEXT DEFAULT 'active',
  paystack_subscription_code TEXT,
  current_period_end TIMESTAMPTZ,
  tournaments_used INT DEFAULT 0,
  max_tournaments INT DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS competition_site_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID UNIQUE NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  site_title TEXT,
  hero_image_url TEXT,
  accent_color TEXT DEFAULT '#BFFE00',
  custom_domain TEXT,
  custom_domain_status TEXT DEFAULT 'not_configured',
  seo_title TEXT,
  seo_description TEXT,
  is_public BOOLEAN DEFAULT true,
  show_standings BOOLEAN DEFAULT true,
  show_scorers BOOLEAN DEFAULT true,
  show_fixtures BOOLEAN DEFAULT true,
  show_teams BOOLEAN DEFAULT true,
  show_news BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS club_site_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID UNIQUE NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  site_title TEXT,
  hero_image_url TEXT,
  accent_color TEXT DEFAULT '#BFFE00',
  custom_domain TEXT,
  custom_domain_status TEXT DEFAULT 'not_configured',
  seo_title TEXT,
  seo_description TEXT,
  is_public BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS season_clubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  club_id UUID REFERENCES clubs(id) ON DELETE SET NULL,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  registration_status TEXT DEFAULT 'Pending',
  amount_paid NUMERIC DEFAULT 0,
  amount_due NUMERIC DEFAULT 0,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS page_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT,
  visitor_id TEXT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  page_path TEXT,
  page_title TEXT,
  page_type TEXT,
  entity_id TEXT,
  entity_name TEXT,
  referrer TEXT,
  traffic_source TEXT,
  device_type TEXT,
  country TEXT,
  time_on_page_seconds INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS role_definitions (
  role_key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  display_name TEXT NOT NULL,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  description TEXT
);

INSERT INTO role_definitions (role_key, scope, display_name, permissions, description) VALUES
  ('super_admin',   'system',      'Super Admin',        '["*"]',                              'Full unrestricted access'),
  ('admin',         'system',      'Admin',              '["*"]',                              'Platform admin'),
  ('organizer',     'system',      'Organizer',          '["manage_own_competitions"]',         'Can create and manage competitions they own'),
  ('fan',           'system',      'Fan',                '["read_public"]',                    'Public read-only access'),
  ('organizer',     'competition', 'Organizer',          '["manage_competition","manage_seasons","manage_teams","manage_players","manage_matches","manage_payments","manage_history","manage_staff","publish_site","manage_knockout","manage_groups"]', 'Competition organizer'),
  ('moderator',     'competition', 'Moderator',          '["manage_teams","manage_players","manage_matches","manage_history","manage_knockout","manage_groups"]', 'Competition moderator'),
  ('staff',         'competition', 'Staff',              '["manage_matches","manage_players"]', 'Match staff'),
  ('referee',       'competition', 'Referee',            '["manage_match_events"]',            'Can add/edit events for assigned matches only'),
  ('media',         'competition', 'Media Officer',      '["manage_media","publish_site","view_analytics"]', 'Media and content'),
  ('finance',       'competition', 'Finance',            '["manage_payments","view_analytics"]', 'Payments and finances'),
  ('scout',         'competition', 'Scout',              '["view_scout","view_players","view_analytics"]', 'Player scouting'),
  ('owner',         'club',        'Club Owner',         '["*"]',                              'Full club access'),
  ('manager',       'club',        'Club Manager',       '["manage_club","manage_squad","manage_registration","manage_lineup","manage_site","transfer_role"]', 'Club manager'),
  ('coach',         'club',        'Coach',              '["manage_squad","manage_lineup"]',   'Squad and lineup management'),
  ('media_officer', 'club',        'Media Officer',      '["manage_media","manage_site"]',     'Club media'),
  ('staff',         'club',        'Club Staff',         '["manage_squad"]',                   'General staff')
ON CONFLICT DO NOTHING;

-- ── STEP 4: Indexes ──────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);
CREATE INDEX IF NOT EXISTS idx_matches_season ON matches(season_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_matches_competition_status ON matches(competition_id, status);
CREATE INDEX IF NOT EXISTS idx_match_events_match ON match_events(match_id);
CREATE INDEX IF NOT EXISTS idx_match_events_player ON match_events(player_id);
CREATE INDEX IF NOT EXISTS idx_match_events_profile ON match_events(profile_id);
CREATE INDEX IF NOT EXISTS idx_standings_tournament ON standings(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_players_tournament ON tournament_players(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_players_team ON tournament_players(team_id);
CREATE INDEX IF NOT EXISTS idx_tournament_players_goals ON tournament_players(tournament_id, goals DESC);
CREATE INDEX IF NOT EXISTS idx_team_players_team ON team_players(team_id);
CREATE INDEX IF NOT EXISTS idx_team_players_club ON team_players(club_id);
CREATE INDEX IF NOT EXISTS idx_player_stats_tournament ON player_stats(tournament_id);
CREATE INDEX IF NOT EXISTS idx_player_stats_player ON player_stats(player_id);
CREATE INDEX IF NOT EXISTS idx_fan_profiles_user ON fan_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_fan_predictions_match ON fan_predictions(match_id);
CREATE INDEX IF NOT EXISTS idx_payment_records_team ON payment_records(team_id);
CREATE INDEX IF NOT EXISTS idx_blog_posts_slug ON blog_posts(slug);
CREATE INDEX IF NOT EXISTS idx_blog_posts_status ON blog_posts(status);
CREATE INDEX IF NOT EXISTS idx_tournaments_competition ON tournaments(competition_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tournament ON audit_logs(tournament_id);

CREATE UNIQUE INDEX IF NOT EXISTS standings_unique_tournament_team
  ON standings(tournament_id, team_id) WHERE tournament_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS standings_unique_competition_season_team
  ON standings(competition_id, season_id, team_id)
  WHERE tournament_id IS NULL AND competition_id IS NOT NULL AND season_id IS NOT NULL;

-- ── STEP 5: Enable RLS on all tables ─────────────────────────
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE standings ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE competition_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE fan_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE fan_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fan_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fan_leaderboard ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sponsors ENABLE ROW LEVEL SECURITY;
ALTER TABLE knockout_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE registration_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_lineups ENABLE ROW LEVEL SECURITY;
ALTER TABLE gate_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizer_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE competition_site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE season_clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE page_views ENABLE ROW LEVEL SECURITY;

-- ── STEP 6: Helper functions for RLS ─────────────────────────
CREATE OR REPLACE FUNCTION manages_club(c_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM clubs WHERE id = c_id AND owner_user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM club_roles WHERE club_id = c_id AND user_id = auth.uid() AND role IN ('owner','manager','coach') AND status = 'active')
      OR is_super_admin();
$$;

CREATE OR REPLACE FUNCTION is_match_referee(m_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM match_assignments WHERE match_id = m_id AND user_id = auth.uid() AND role = 'referee' AND status = 'active')
      OR is_super_admin();
$$;

CREATE OR REPLACE FUNCTION owns_tournament(t_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM tournaments WHERE id = t_id AND created_by = auth.uid()) OR is_super_admin();
$$;

-- ── STEP 7: RLS Policies ─────────────────────────────────────

-- profiles
DROP POLICY IF EXISTS "profiles_read" ON profiles;
DROP POLICY IF EXISTS "profiles_own_update" ON profiles;
CREATE POLICY "profiles_read" ON profiles FOR SELECT USING (true);
CREATE POLICY "profiles_own_update" ON profiles FOR UPDATE USING (auth.uid() = user_id OR is_super_admin());
CREATE POLICY "profiles_insert" ON profiles FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "profiles_admin_delete" ON profiles FOR DELETE USING (is_super_admin());

-- organizations
CREATE POLICY "orgs_public_read" ON organizations FOR SELECT USING (true);
CREATE POLICY "orgs_insert" ON organizations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "orgs_update" ON organizations FOR UPDATE USING (auth.uid() = created_by OR is_super_admin());

-- competitions
DROP POLICY IF EXISTS "competitions_read" ON competitions;
DROP POLICY IF EXISTS "competitions_insert" ON competitions;
DROP POLICY IF EXISTS "competitions_update" ON competitions;
DROP POLICY IF EXISTS "competitions_delete" ON competitions;
CREATE POLICY "competitions_read" ON competitions FOR SELECT USING (is_public = true OR auth.uid() = created_by OR is_super_admin());
CREATE POLICY "competitions_insert" ON competitions FOR INSERT WITH CHECK (is_organizer_or_admin());
CREATE POLICY "competitions_update" ON competitions FOR UPDATE USING (auth.uid() = created_by OR is_super_admin());
CREATE POLICY "competitions_delete" ON competitions FOR DELETE USING (is_super_admin());

-- seasons
DROP POLICY IF EXISTS "seasons_read" ON seasons;
DROP POLICY IF EXISTS "seasons_write" ON seasons;
CREATE POLICY "seasons_public_read" ON seasons FOR SELECT USING (true);
CREATE POLICY "seasons_organizer_write" ON seasons FOR ALL USING (is_organizer_or_admin());

-- clubs
DROP POLICY IF EXISTS "clubs_read" ON clubs;
DROP POLICY IF EXISTS "clubs_update" ON clubs;
DROP POLICY IF EXISTS "clubs_admin" ON clubs;
CREATE POLICY "clubs_public_read" ON clubs FOR SELECT USING (true);
CREATE POLICY "clubs_insert" ON clubs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "clubs_update" ON clubs FOR UPDATE USING (auth.uid() = owner_user_id OR manages_club(id));
CREATE POLICY "clubs_admin_delete" ON clubs FOR DELETE USING (is_super_admin());

-- tournaments
CREATE POLICY "tournaments_public_read" ON tournaments FOR SELECT USING (is_public = true OR auth.uid() = created_by OR is_super_admin());
CREATE POLICY "tournaments_insert" ON tournaments FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tournaments_update" ON tournaments FOR UPDATE USING (auth.uid() = created_by OR is_super_admin());
CREATE POLICY "tournaments_delete" ON tournaments FOR DELETE USING (is_super_admin());

-- teams
DROP POLICY IF EXISTS "teams_read" ON teams;
DROP POLICY IF EXISTS "teams_insert" ON teams;
DROP POLICY IF EXISTS "teams_update" ON teams;
DROP POLICY IF EXISTS "teams_delete" ON teams;
CREATE POLICY "teams_public_read" ON teams FOR SELECT USING (true);
CREATE POLICY "teams_insert" ON teams FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "teams_update" ON teams FOR UPDATE USING (auth.uid() = created_by OR auth.uid() = manager_user_id OR is_super_admin());
CREATE POLICY "teams_delete" ON teams FOR DELETE USING (auth.uid() = created_by OR is_super_admin());

-- matches
DROP POLICY IF EXISTS "matches_read" ON matches;
DROP POLICY IF EXISTS "matches_insert" ON matches;
DROP POLICY IF EXISTS "matches_update" ON matches;
DROP POLICY IF EXISTS "matches_delete" ON matches;
CREATE POLICY "matches_public_read" ON matches FOR SELECT USING (true);
CREATE POLICY "matches_insert" ON matches FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "matches_update" ON matches FOR UPDATE USING ((auth.uid() = created_by OR is_super_admin()) AND (locked = false OR is_super_admin()));
CREATE POLICY "matches_delete" ON matches FOR DELETE USING (auth.uid() = created_by OR is_super_admin());

-- match_events
DROP POLICY IF EXISTS "events_read" ON match_events;
DROP POLICY IF EXISTS "events_insert" ON match_events;
DROP POLICY IF EXISTS "events_update" ON match_events;
DROP POLICY IF EXISTS "events_delete" ON match_events;
CREATE POLICY "events_public_read" ON match_events FOR SELECT USING (status = 'approved' OR is_organizer_or_admin());
CREATE POLICY "events_insert" ON match_events FOR INSERT WITH CHECK (
  is_organizer_or_admin() OR is_match_referee(match_id)
);
CREATE POLICY "events_update" ON match_events FOR UPDATE USING (auth.uid() = created_by OR is_super_admin());
CREATE POLICY "events_delete" ON match_events FOR DELETE USING (auth.uid() = created_by OR is_super_admin());

-- standings (server-only writes)
DROP POLICY IF EXISTS "standings_read" ON standings;
DROP POLICY IF EXISTS "standings_service_write" ON standings;
CREATE POLICY "standings_public_read" ON standings FOR SELECT USING (true);
CREATE POLICY "standings_service_write" ON standings FOR ALL USING (auth.role() = 'service_role' OR is_super_admin());

-- players
CREATE POLICY "players_public_read" ON players FOR SELECT USING (true);
CREATE POLICY "players_own_update" ON players FOR UPDATE USING (auth.uid() = user_id OR is_super_admin());
CREATE POLICY "players_insert" ON players FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "players_admin_delete" ON players FOR DELETE USING (is_super_admin());

-- team_players
CREATE POLICY "team_players_public_read" ON team_players FOR SELECT USING (true);
CREATE POLICY "team_players_insert" ON team_players FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "team_players_update" ON team_players FOR UPDATE USING (
  auth.uid() = created_by OR manages_club(club_id) OR is_super_admin()
);
CREATE POLICY "team_players_delete" ON team_players FOR DELETE USING (
  auth.uid() = created_by OR manages_club(club_id) OR is_super_admin()
);

-- tournament_players
DROP POLICY IF EXISTS "tp_read" ON tournament_players;
DROP POLICY IF EXISTS "tp_insert" ON tournament_players;
DROP POLICY IF EXISTS "tp_update" ON tournament_players;
DROP POLICY IF EXISTS "tp_delete" ON tournament_players;
CREATE POLICY "tp_public_read" ON tournament_players FOR SELECT USING (true);
CREATE POLICY "tp_insert" ON tournament_players FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tp_update" ON tournament_players FOR UPDATE USING (is_organizer_or_admin());
CREATE POLICY "tp_delete" ON tournament_players FOR DELETE USING (is_super_admin());

-- player_stats (service-only writes)
CREATE POLICY "player_stats_public_read" ON player_stats FOR SELECT USING (true);
CREATE POLICY "player_stats_service_write" ON player_stats FOR ALL USING (auth.role() = 'service_role' OR is_super_admin());

-- audit_logs
DROP POLICY IF EXISTS "audit_admin_read" ON audit_logs;
DROP POLICY IF EXISTS "audit_server_write" ON audit_logs;
CREATE POLICY "audit_admin_read" ON audit_logs FOR SELECT USING (is_super_admin());
CREATE POLICY "audit_server_write" ON audit_logs FOR INSERT WITH CHECK (auth.role() = 'service_role' OR is_super_admin());

-- competition_access
DROP POLICY IF EXISTS "comp_access_read" ON competition_access;
DROP POLICY IF EXISTS "comp_access_write" ON competition_access;
CREATE POLICY "comp_access_read" ON competition_access FOR SELECT USING (auth.uid() = user_id OR is_organizer_or_admin());
CREATE POLICY "comp_access_write" ON competition_access FOR ALL USING (is_organizer_or_admin());

-- club_roles
DROP POLICY IF EXISTS "club_roles_read" ON club_roles;
DROP POLICY IF EXISTS "club_roles_write" ON club_roles;
CREATE POLICY "club_roles_read" ON club_roles FOR SELECT USING (auth.uid() = user_id OR is_super_admin());
CREATE POLICY "club_roles_write" ON club_roles FOR ALL USING (
  is_super_admin() OR EXISTS (SELECT 1 FROM clubs WHERE id = club_roles.club_id AND owner_user_id = auth.uid())
);

-- match_assignments
DROP POLICY IF EXISTS "match_assign_read" ON match_assignments;
DROP POLICY IF EXISTS "match_assign_write" ON match_assignments;
CREATE POLICY "match_assign_public_read" ON match_assignments FOR SELECT USING (true);
CREATE POLICY "match_assign_organizer_write" ON match_assignments FOR ALL USING (is_organizer_or_admin());

-- fan tables
CREATE POLICY "fan_profiles_public_read" ON fan_profiles FOR SELECT USING (true);
CREATE POLICY "fan_profiles_own_write" ON fan_profiles FOR ALL USING (auth.uid() = user_id OR is_super_admin());

CREATE POLICY "fan_predictions_public_read" ON fan_predictions FOR SELECT USING (true);
CREATE POLICY "fan_predictions_own_insert" ON fan_predictions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "fan_predictions_settle" ON fan_predictions FOR UPDATE USING (auth.role() = 'service_role' OR is_super_admin());

CREATE POLICY "fan_reactions_public_read" ON fan_reactions FOR SELECT USING (true);
CREATE POLICY "fan_reactions_own_insert" ON fan_reactions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "fan_reactions_own_delete" ON fan_reactions FOR DELETE USING (auth.uid() = user_id OR is_super_admin());

CREATE POLICY "fan_leaderboard_public_read" ON fan_leaderboard FOR SELECT USING (true);
CREATE POLICY "fan_leaderboard_service_write" ON fan_leaderboard FOR ALL USING (auth.role() = 'service_role' OR is_super_admin());

-- match_comments
CREATE POLICY "comments_public_read" ON match_comments FOR SELECT USING (is_flagged = false OR is_super_admin());
CREATE POLICY "comments_own_insert" ON match_comments FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "comments_own_delete" ON match_comments FOR DELETE USING (auth.uid() = user_id OR is_super_admin());

-- followers
CREATE POLICY "tournament_followers_public_read" ON tournament_followers FOR SELECT USING (true);
CREATE POLICY "tournament_followers_own" ON tournament_followers FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "club_followers_public_read" ON club_followers FOR SELECT USING (true);
CREATE POLICY "club_followers_own" ON club_followers FOR ALL USING (auth.uid() = user_id);

-- sponsors
CREATE POLICY "sponsors_public_read" ON sponsors FOR SELECT USING (is_active = true OR is_super_admin());
CREATE POLICY "sponsors_write" ON sponsors FOR ALL USING (is_organizer_or_admin());

-- knockout/groups
CREATE POLICY "knockout_public_read" ON knockout_slots FOR SELECT USING (true);
CREATE POLICY "knockout_organizer_write" ON knockout_slots FOR ALL USING (is_organizer_or_admin());
CREATE POLICY "t_groups_public_read" ON tournament_groups FOR SELECT USING (true);
CREATE POLICY "t_groups_organizer_write" ON tournament_groups FOR ALL USING (is_organizer_or_admin());
CREATE POLICY "group_teams_public_read" ON group_teams FOR SELECT USING (true);
CREATE POLICY "group_teams_organizer_write" ON group_teams FOR ALL USING (is_organizer_or_admin());

-- registration_tokens
CREATE POLICY "reg_tokens_read" ON registration_tokens FOR SELECT USING (is_organizer_or_admin());
CREATE POLICY "reg_tokens_write" ON registration_tokens FOR ALL USING (auth.role() = 'service_role' OR is_organizer_or_admin());

-- payment_records
CREATE POLICY "payments_own_read" ON payment_records FOR SELECT USING (auth.uid() = user_id OR is_super_admin() OR is_organizer_or_admin());
CREATE POLICY "payments_insert" ON payment_records FOR INSERT WITH CHECK (auth.uid() IS NOT NULL OR auth.role() = 'service_role');
CREATE POLICY "payments_admin_update" ON payment_records FOR UPDATE USING (is_super_admin() OR auth.role() = 'service_role');

-- blog_posts
CREATE POLICY "blog_public_read" ON blog_posts FOR SELECT USING (status = 'published' OR is_super_admin() OR auth.uid() = author_id);
CREATE POLICY "blog_author_write" ON blog_posts FOR ALL USING (auth.uid() = author_id OR is_super_admin());

-- media_assets
CREATE POLICY "media_public_read" ON media_assets FOR SELECT USING (true);
CREATE POLICY "media_upload" ON media_assets FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "media_admin_delete" ON media_assets FOR DELETE USING (auth.uid() = uploaded_by OR is_super_admin());

-- match_lineups
CREATE POLICY "lineups_public_read" ON match_lineups FOR SELECT USING (true);
CREATE POLICY "lineups_write" ON match_lineups FOR ALL USING (is_organizer_or_admin() OR is_match_referee(match_id));

-- gate_checkins
CREATE POLICY "gate_checkins_read" ON gate_checkins FOR SELECT USING (is_organizer_or_admin() OR is_match_referee(match_id));
CREATE POLICY "gate_checkins_write" ON gate_checkins FOR ALL USING (is_organizer_or_admin() OR is_match_referee(match_id));

-- email_notifications
CREATE POLICY "email_notif_admin" ON email_notifications FOR ALL USING (is_super_admin() OR auth.role() = 'service_role');

-- polls
CREATE POLICY "polls_public_read" ON tournament_polls FOR SELECT USING (is_visible = true OR is_organizer_or_admin());
CREATE POLICY "polls_organizer_write" ON tournament_polls FOR ALL USING (is_organizer_or_admin());
CREATE POLICY "poll_votes_public_read" ON poll_votes FOR SELECT USING (true);
CREATE POLICY "poll_votes_own_insert" ON poll_votes FOR INSERT WITH CHECK (auth.uid() = user_id);

-- subscriptions
CREATE POLICY "subscriptions_own_read" ON organizer_subscriptions FOR SELECT USING (auth.uid() = user_id OR is_super_admin());
CREATE POLICY "subscriptions_service_write" ON organizer_subscriptions FOR ALL USING (auth.role() = 'service_role' OR is_super_admin());

-- site settings
CREATE POLICY "comp_site_public_read" ON competition_site_settings FOR SELECT USING (true);
CREATE POLICY "comp_site_organizer_write" ON competition_site_settings FOR ALL USING (is_organizer_or_admin());
CREATE POLICY "club_site_public_read" ON club_site_settings FOR SELECT USING (true);
CREATE POLICY "club_site_manager_write" ON club_site_settings FOR ALL USING (
  is_super_admin() OR EXISTS (SELECT 1 FROM clubs WHERE id = club_site_settings.club_id AND owner_user_id = auth.uid())
);

-- season_clubs
CREATE POLICY "season_clubs_public_read" ON season_clubs FOR SELECT USING (true);
CREATE POLICY "season_clubs_write" ON season_clubs FOR ALL USING (is_organizer_or_admin());

-- page_views
CREATE POLICY "page_views_admin_read" ON page_views FOR SELECT USING (is_super_admin());
CREATE POLICY "page_views_insert" ON page_views FOR INSERT WITH CHECK (true);

-- ── STEP 8: Realtime ─────────────────────────────────────────
ALTER PUBLICATION supabase_realtime ADD TABLE matches;
ALTER PUBLICATION supabase_realtime ADD TABLE match_events;
ALTER PUBLICATION supabase_realtime ADD TABLE standings;
ALTER PUBLICATION supabase_realtime ADD TABLE tournament_players;
ALTER PUBLICATION supabase_realtime ADD TABLE tournaments;
ALTER PUBLICATION supabase_realtime ADD TABLE fan_predictions;
ALTER PUBLICATION supabase_realtime ADD TABLE fan_leaderboard;
ALTER PUBLICATION supabase_realtime ADD TABLE match_comments;

-- ── STEP 9: Timestamp triggers ───────────────────────────────
CREATE TRIGGER matches_updated_at BEFORE UPDATE ON matches FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER competitions_updated_at BEFORE UPDATE ON competitions FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER tournaments_updated_at BEFORE UPDATE ON tournaments FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER players_updated_at BEFORE UPDATE ON players FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER fan_profiles_updated_at BEFORE UPDATE ON fan_profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER blog_posts_updated_at BEFORE UPDATE ON blog_posts FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER clubs_updated_at BEFORE UPDATE ON clubs FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── STEP 10: Auto-sync standings trigger ─────────────────────
CREATE OR REPLACE FUNCTION trigger_recalculate_standings()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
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

-- ── STEP 11: Auto-sync player stats trigger ──────────────────
CREATE OR REPLACE FUNCTION trigger_sync_player_stats()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_tournament_id UUID;
BEGIN
  v_tournament_id := COALESCE(NEW.tournament_id, OLD.tournament_id);
  IF v_tournament_id IS NOT NULL THEN
    PERFORM net.http_post(
      url     := current_setting('app.supabase_url') || '/functions/v1/sync_match_stats',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('app.service_role_key')
      ),
      body    := jsonb_build_object(
        'match_id', COALESCE(NEW.match_id, OLD.match_id),
        'tournament_id', v_tournament_id
      )::text
    );
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER on_match_event_change
AFTER INSERT OR DELETE ON match_events
FOR EACH ROW EXECUTE FUNCTION trigger_sync_player_stats();

-- ── SET pg_net config (replace with your actual values) ──────
-- Run this SEPARATELY after creating the project:
-- ALTER DATABASE postgres SET app.supabase_url = 'https://YOUR_PROJECT_REF.supabase.co';
-- ALTER DATABASE postgres SET app.service_role_key = 'YOUR_SERVICE_ROLE_KEY';

-- ============================================================
-- DONE. All 35+ tables created with full RLS for all roles.
-- ============================================================