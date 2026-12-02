-- ============================================================
-- SKOR Africa — Migration 004: Complete Schema
-- Run AFTER 001, 002, 003
-- Paste this entire file into Supabase SQL Editor → Run
-- ============================================================

-- ── TOURNAMENTS (legacy + competition-linked) ─────────────────
CREATE TABLE IF NOT EXISTS tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  season_id UUID REFERENCES seasons(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT,
  sport TEXT DEFAULT 'Football',
  status TEXT DEFAULT 'Draft',         -- Draft|Open|Live|Ended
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

-- ── PLAYERS (permanent player profiles / squad members) ────────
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

-- ── TEAM PLAYERS (squad members linking players to teams) ──────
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
  status TEXT DEFAULT 'active',    -- active|injured|suspended|released|transferred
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

-- ── PLAYER STATS (per tournament/season aggregates) ────────────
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
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(player_id, tournament_id)
);

-- ── FAN PROFILES & LEADERBOARD ────────────────────────────────
CREATE TABLE IF NOT EXISTS fan_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  avatar_url TEXT,
  total_points INT DEFAULT 0,
  prediction_points INT DEFAULT 0,
  reaction_points INT DEFAULT 0,
  streak INT DEFAULT 0,
  tier TEXT DEFAULT 'rookie',   -- rookie|amateur|semi_pro|pro|legend|prophet
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id)
);

CREATE TABLE IF NOT EXISTS fan_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  predicted_home_score INT,
  predicted_away_score INT,
  predicted_outcome TEXT,   -- home|draw|away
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
  reaction_type TEXT NOT NULL,  -- fire|heart|clap|shocked|sad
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

-- ── MATCH COMMENTS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS match_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  likes INT DEFAULT 0,
  is_flagged BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── TOURNAMENT FOLLOWERS ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS tournament_followers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(tournament_id, user_id)
);

-- ── CLUB FOLLOWERS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS club_followers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(club_id, user_id)
);

-- ── SPONSORS ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sponsors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  logo_url TEXT,
  website_url TEXT,
  tier TEXT DEFAULT 'bronze',    -- title|platinum|gold|silver|bronze
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── KNOCKOUT SLOTS ────────────────────────────────────────────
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

-- ── TOURNAMENT GROUPS ─────────────────────────────────────────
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

-- ── REGISTRATION TOKENS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS registration_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  token_type TEXT NOT NULL,     -- organizer|captain|player
  unique_token TEXT UNIQUE NOT NULL,
  email_sent_to TEXT,
  expires_at TIMESTAMPTZ,
  is_used BOOLEAN DEFAULT false,
  used_by_email TEXT,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── PAYMENT RECORDS ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  payer_email TEXT,
  amount NUMERIC NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'NGN',
  status TEXT DEFAULT 'pending',    -- pending|success|failed|refunded
  paystack_reference TEXT,
  payment_method TEXT DEFAULT 'paystack',
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── BLOG POSTS ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS blog_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  content TEXT,
  excerpt TEXT,
  cover_image_url TEXT,
  tags TEXT[] DEFAULT '{}',
  status TEXT DEFAULT 'draft',    -- draft|published|archived
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ── MEDIA ASSETS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES competitions(id) ON DELETE CASCADE,
  club_id UUID REFERENCES clubs(id) ON DELETE CASCADE,
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  media_type TEXT DEFAULT 'image',    -- image|video|document
  caption TEXT,
  uploaded_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── MATCH SQUAD / LINEUP ──────────────────────────────────────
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

-- ── GATE CHECK-IN ─────────────────────────────────────────────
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
  status TEXT DEFAULT 'pending',    -- approved|denied|pending
  denial_reason TEXT
);

-- ── EMAIL NOTIFICATIONS LOG ───────────────────────────────────
CREATE TABLE IF NOT EXISTS email_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT,
  status TEXT DEFAULT 'pending',    -- pending|sent|failed
  error TEXT,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── POLL / VOTING ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tournament_polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  poll_type TEXT DEFAULT 'poll',     -- poll|voting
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

-- ── ORGANIZER SUBSCRIPTIONS ───────────────────────────────────
CREATE TABLE IF NOT EXISTS organizer_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_email TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  plan TEXT DEFAULT 'free',    -- free|starter|pro|elite
  status TEXT DEFAULT 'active',
  paystack_subscription_code TEXT,
  current_period_end TIMESTAMPTZ,
  tournaments_used INT DEFAULT 0,
  max_tournaments INT DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ── COMPETITION SITE SETTINGS ─────────────────────────────────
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

-- ── CLUB SITE SETTINGS ────────────────────────────────────────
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

-- ── SEASON CLUBS (team registrations per season) ──────────────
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

-- ── ANALYTICS / PAGE VIEWS ────────────────────────────────────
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

-- ============================================================
-- INDEXES FOR NEW TABLES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_team_players_team ON team_players(team_id);
CREATE INDEX IF NOT EXISTS idx_team_players_club ON team_players(club_id);
CREATE INDEX IF NOT EXISTS idx_team_players_player ON team_players(player_id);
CREATE INDEX IF NOT EXISTS idx_player_stats_tournament ON player_stats(tournament_id);
CREATE INDEX IF NOT EXISTS idx_player_stats_player ON player_stats(player_id);
CREATE INDEX IF NOT EXISTS idx_fan_profiles_user ON fan_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_fan_predictions_match ON fan_predictions(match_id);
CREATE INDEX IF NOT EXISTS idx_fan_predictions_user ON fan_predictions(user_id);
CREATE INDEX IF NOT EXISTS idx_fan_leaderboard_tournament ON fan_leaderboard(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournaments_competition ON tournaments(competition_id);
CREATE INDEX IF NOT EXISTS idx_sponsors_tournament ON sponsors(tournament_id);
CREATE INDEX IF NOT EXISTS idx_payment_records_team ON payment_records(team_id);
CREATE INDEX IF NOT EXISTS idx_match_lineups_match ON match_lineups(match_id);
CREATE INDEX IF NOT EXISTS idx_blog_posts_slug ON blog_posts(slug);
CREATE INDEX IF NOT EXISTS idx_blog_posts_status ON blog_posts(status);

-- ============================================================
-- ENABLE RLS ON ALL NEW TABLES
-- ============================================================
ALTER TABLE tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_stats ENABLE ROW LEVEL SECURITY;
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

-- ============================================================
-- HELPER FUNCTIONS FOR RLS
-- ============================================================

-- Check if user is super_admin or admin
CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (auth.jwt()->'user_metadata'->>'role') IN ('super_admin', 'admin'),
    false
  );
$$;

-- Check if user owns/manages a specific tournament
CREATE OR REPLACE FUNCTION owns_tournament(t_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM tournaments WHERE id = t_id AND created_by = auth.uid()
  ) OR is_super_admin();
$$;

-- Check if user is a club manager/owner for a specific club
CREATE OR REPLACE FUNCTION manages_club(c_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM clubs WHERE id = c_id AND owner_user_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM club_roles WHERE club_id = c_id AND user_id = auth.uid() AND role IN ('owner','manager','coach') AND status = 'active'
  ) OR is_super_admin();
$$;

-- Check if user is assigned referee for a specific match
CREATE OR REPLACE FUNCTION is_match_referee(m_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM match_assignments WHERE match_id = m_id AND user_id = auth.uid() AND role = 'referee' AND status = 'active'
  ) OR is_super_admin();
$$;

-- ============================================================
-- RLS POLICIES — TOURNAMENTS
-- ============================================================
-- super_admin: full access
-- organizer: manage their own
-- public: read public tournaments
CREATE POLICY "tournaments_public_read" ON tournaments FOR SELECT USING (is_public = true OR auth.uid() = created_by OR is_super_admin());
CREATE POLICY "tournaments_organizer_insert" ON tournaments FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tournaments_organizer_update" ON tournaments FOR UPDATE USING (auth.uid() = created_by OR is_super_admin());
CREATE POLICY "tournaments_admin_delete" ON tournaments FOR DELETE USING (is_super_admin());

-- ============================================================
-- RLS POLICIES — PLAYERS
-- ============================================================
CREATE POLICY "players_public_read" ON players FOR SELECT USING (true);
CREATE POLICY "players_own_update" ON players FOR UPDATE USING (auth.uid() = user_id OR is_super_admin());
CREATE POLICY "players_insert" ON players FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "players_admin_delete" ON players FOR DELETE USING (is_super_admin());

-- ============================================================
-- RLS POLICIES — TEAM PLAYERS
-- ============================================================
-- organizer/manager can insert players into their teams
-- club manager can manage their club squad
CREATE POLICY "team_players_public_read" ON team_players FOR SELECT USING (true);
CREATE POLICY "team_players_insert" ON team_players FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "team_players_update" ON team_players FOR UPDATE USING (
  auth.uid() = created_by OR
  manages_club(club_id) OR
  is_super_admin()
);
CREATE POLICY "team_players_delete" ON team_players FOR DELETE USING (
  auth.uid() = created_by OR
  manages_club(club_id) OR
  is_super_admin()
);

-- ============================================================
-- RLS POLICIES — PLAYER STATS (server-only writes)
-- ============================================================
CREATE POLICY "player_stats_public_read" ON player_stats FOR SELECT USING (true);
CREATE POLICY "player_stats_service_write" ON player_stats FOR ALL USING (auth.role() = 'service_role' OR is_super_admin());

-- ============================================================
-- RLS POLICIES — FAN PROFILES
-- ============================================================
CREATE POLICY "fan_profiles_public_read" ON fan_profiles FOR SELECT USING (true);
CREATE POLICY "fan_profiles_own_write" ON fan_profiles FOR ALL USING (auth.uid() = user_id OR is_super_admin());

-- ============================================================
-- RLS POLICIES — FAN PREDICTIONS
-- ============================================================
CREATE POLICY "fan_predictions_public_read" ON fan_predictions FOR SELECT USING (true);
CREATE POLICY "fan_predictions_own_write" ON fan_predictions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "fan_predictions_settle" ON fan_predictions FOR UPDATE USING (auth.role() = 'service_role' OR is_super_admin());

-- ============================================================
-- RLS POLICIES — FAN REACTIONS
-- ============================================================
CREATE POLICY "fan_reactions_public_read" ON fan_reactions FOR SELECT USING (true);
CREATE POLICY "fan_reactions_own_insert" ON fan_reactions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "fan_reactions_own_delete" ON fan_reactions FOR DELETE USING (auth.uid() = user_id OR is_super_admin());

-- ============================================================
-- RLS POLICIES — FAN LEADERBOARD (server-only writes)
-- ============================================================
CREATE POLICY "fan_leaderboard_public_read" ON fan_leaderboard FOR SELECT USING (true);
CREATE POLICY "fan_leaderboard_service_write" ON fan_leaderboard FOR ALL USING (auth.role() = 'service_role' OR is_super_admin());

-- ============================================================
-- RLS POLICIES — MATCH COMMENTS
-- ============================================================
CREATE POLICY "comments_public_read" ON match_comments FOR SELECT USING (is_flagged = false OR is_super_admin());
CREATE POLICY "comments_own_insert" ON match_comments FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "comments_own_delete" ON match_comments FOR DELETE USING (auth.uid() = user_id OR is_super_admin());

-- ============================================================
-- RLS POLICIES — FOLLOWERS
-- ============================================================
CREATE POLICY "tournament_followers_public_read" ON tournament_followers FOR SELECT USING (true);
CREATE POLICY "tournament_followers_own" ON tournament_followers FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "club_followers_public_read" ON club_followers FOR SELECT USING (true);
CREATE POLICY "club_followers_own" ON club_followers FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- RLS POLICIES — SPONSORS
-- ============================================================
CREATE POLICY "sponsors_public_read" ON sponsors FOR SELECT USING (is_active = true OR is_super_admin());
CREATE POLICY "sponsors_organizer_write" ON sponsors FOR ALL USING (is_organizer_or_admin());

-- ============================================================
-- RLS POLICIES — KNOCKOUT / GROUPS
-- ============================================================
CREATE POLICY "knockout_slots_public_read" ON knockout_slots FOR SELECT USING (true);
CREATE POLICY "knockout_slots_organizer_write" ON knockout_slots FOR ALL USING (is_organizer_or_admin());

CREATE POLICY "tournament_groups_public_read" ON tournament_groups FOR SELECT USING (true);
CREATE POLICY "tournament_groups_organizer_write" ON tournament_groups FOR ALL USING (is_organizer_or_admin());

CREATE POLICY "group_teams_public_read" ON group_teams FOR SELECT USING (true);
CREATE POLICY "group_teams_organizer_write" ON group_teams FOR ALL USING (is_organizer_or_admin());

-- ============================================================
-- RLS POLICIES — REGISTRATION TOKENS (private — only target user or admin)
-- ============================================================
CREATE POLICY "reg_tokens_organizer_read" ON registration_tokens FOR SELECT USING (is_organizer_or_admin());
CREATE POLICY "reg_tokens_service_write" ON registration_tokens FOR ALL USING (auth.role() = 'service_role' OR is_organizer_or_admin());

-- ============================================================
-- RLS POLICIES — PAYMENTS (private — owner + admin)
-- ============================================================
CREATE POLICY "payments_own_read" ON payment_records FOR SELECT USING (
  auth.uid() = user_id OR
  is_super_admin() OR
  is_organizer_or_admin()
);
CREATE POLICY "payments_insert" ON payment_records FOR INSERT WITH CHECK (auth.uid() IS NOT NULL OR auth.role() = 'service_role');
CREATE POLICY "payments_admin_update" ON payment_records FOR UPDATE USING (is_super_admin() OR auth.role() = 'service_role');

-- ============================================================
-- RLS POLICIES — BLOG POSTS
-- ============================================================
CREATE POLICY "blog_public_read" ON blog_posts FOR SELECT USING (status = 'published' OR is_super_admin() OR auth.uid() = author_id);
CREATE POLICY "blog_author_write" ON blog_posts FOR ALL USING (auth.uid() = author_id OR is_super_admin());

-- ============================================================
-- RLS POLICIES — MEDIA ASSETS
-- ============================================================
CREATE POLICY "media_public_read" ON media_assets FOR SELECT USING (true);
CREATE POLICY "media_upload" ON media_assets FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "media_admin_delete" ON media_assets FOR DELETE USING (auth.uid() = uploaded_by OR is_super_admin());

-- ============================================================
-- RLS POLICIES — MATCH LINEUPS
-- ============================================================
CREATE POLICY "lineups_public_read" ON match_lineups FOR SELECT USING (true);
CREATE POLICY "lineups_organizer_write" ON match_lineups FOR ALL USING (
  is_organizer_or_admin() OR
  -- referee can write lineups for their assigned matches
  is_match_referee(match_id)
);

-- ============================================================
-- RLS POLICIES — GATE CHECK-IN (organizer/referee only)
-- ============================================================
CREATE POLICY "gate_checkins_organizer_read" ON gate_checkins FOR SELECT USING (is_organizer_or_admin() OR is_match_referee(match_id));
CREATE POLICY "gate_checkins_write" ON gate_checkins FOR ALL USING (is_organizer_or_admin() OR is_match_referee(match_id));

-- ============================================================
-- RLS POLICIES — EMAIL NOTIFICATIONS (admin only)
-- ============================================================
CREATE POLICY "email_notif_admin" ON email_notifications FOR ALL USING (is_super_admin() OR auth.role() = 'service_role');

-- ============================================================
-- RLS POLICIES — POLLS & VOTES
-- ============================================================
CREATE POLICY "polls_public_read" ON tournament_polls FOR SELECT USING (is_visible = true OR is_organizer_or_admin());
CREATE POLICY "polls_organizer_write" ON tournament_polls FOR ALL USING (is_organizer_or_admin());

CREATE POLICY "poll_votes_public_read" ON poll_votes FOR SELECT USING (true);
CREATE POLICY "poll_votes_own_insert" ON poll_votes FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- RLS POLICIES — SUBSCRIPTIONS (own + admin)
-- ============================================================
CREATE POLICY "subscriptions_own_read" ON organizer_subscriptions FOR SELECT USING (auth.uid() = user_id OR is_super_admin());
CREATE POLICY "subscriptions_service_write" ON organizer_subscriptions FOR ALL USING (auth.role() = 'service_role' OR is_super_admin());

-- ============================================================
-- RLS POLICIES — SITE SETTINGS
-- ============================================================
CREATE POLICY "comp_site_settings_public_read" ON competition_site_settings FOR SELECT USING (true);
CREATE POLICY "comp_site_settings_organizer_write" ON competition_site_settings FOR ALL USING (is_organizer_or_admin());

CREATE POLICY "club_site_settings_public_read" ON club_site_settings FOR SELECT USING (true);
CREATE POLICY "club_site_settings_manager_write" ON club_site_settings FOR ALL USING (
  is_super_admin() OR
  EXISTS (SELECT 1 FROM clubs WHERE id = club_site_settings.club_id AND owner_user_id = auth.uid())
);

-- ============================================================
-- RLS POLICIES — SEASON CLUBS
-- ============================================================
CREATE POLICY "season_clubs_public_read" ON season_clubs FOR SELECT USING (true);
CREATE POLICY "season_clubs_write" ON season_clubs FOR ALL USING (is_organizer_or_admin());

-- ============================================================
-- RLS POLICIES — PAGE VIEWS (analytics — service write only)
-- ============================================================
CREATE POLICY "page_views_admin_read" ON page_views FOR SELECT USING (is_super_admin());
CREATE POLICY "page_views_insert" ON page_views FOR INSERT WITH CHECK (true);

-- ============================================================
-- REALTIME — add new tables to publication
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE tournaments;
ALTER PUBLICATION supabase_realtime ADD TABLE tournament_players;
ALTER PUBLICATION supabase_realtime ADD TABLE fan_predictions;
ALTER PUBLICATION supabase_realtime ADD TABLE fan_leaderboard;
ALTER PUBLICATION supabase_realtime ADD TABLE match_comments;

-- ============================================================
-- TRIGGER: Auto-update player_stats when match_events change
-- Fires after INSERT/DELETE on match_events — calls edge function
-- ============================================================
CREATE OR REPLACE FUNCTION trigger_sync_player_stats()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_tournament_id UUID;
BEGIN
  -- Get tournament_id from the affected event row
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

-- ============================================================
-- TRIGGER: Auto-update updated_at on new tables
-- ============================================================
CREATE TRIGGER tournaments_updated_at BEFORE UPDATE ON tournaments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER players_updated_at BEFORE UPDATE ON players
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER fan_profiles_updated_at BEFORE UPDATE ON fan_profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER blog_posts_updated_at BEFORE UPDATE ON blog_posts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER comp_site_settings_updated_at BEFORE UPDATE ON competition_site_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER club_site_settings_updated_at BEFORE UPDATE ON club_site_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- DONE
-- All tables, RLS policies, triggers, and indexes created.
-- ============================================================