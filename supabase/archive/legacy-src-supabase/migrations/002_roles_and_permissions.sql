-- ============================================================
-- SKOR Africa — Migration 002: Roles and Permissions Tables
-- Phase 5 Security — role-based access tables
-- ============================================================

-- ── COMPETITION ACCESS (organizer staff) ─────────────────────
CREATE TABLE IF NOT EXISTS competition_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff',  -- organizer|moderator|staff|media|finance|scout|referee
  permissions JSONB DEFAULT '[]'::jsonb,
  status TEXT DEFAULT 'active',        -- active|suspended
  invited_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── CLUB ROLES ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS club_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff',  -- owner|manager|coach|media_officer|staff|scout
  status TEXT DEFAULT 'active',
  assigned_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── MATCH ASSIGNMENTS (referee + linesmen) ───────────────────
CREATE TABLE IF NOT EXISTS match_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT,
  role TEXT NOT NULL DEFAULT 'referee',  -- referee|assistant_referee|fourth_official|vao
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── USER ROLES EXTENDED VIEW ─────────────────────────────────
-- A materialized view to quickly check a user's highest role across the system

CREATE OR REPLACE VIEW user_role_summary AS
SELECT
  u.id AS user_id,
  u.email,
  COALESCE(u.raw_user_meta_data->>'role', 'fan') AS system_role,
  ARRAY_AGG(DISTINCT ca.competition_id) FILTER (WHERE ca.competition_id IS NOT NULL) AS managed_competitions,
  ARRAY_AGG(DISTINCT cr.club_id) FILTER (WHERE cr.club_id IS NOT NULL) AS managed_clubs
FROM auth.users u
LEFT JOIN competition_access ca ON ca.user_email = u.email AND ca.status = 'active'
LEFT JOIN club_roles cr ON cr.user_email = u.email AND cr.status = 'active'
GROUP BY u.id, u.email, u.raw_user_meta_data;

-- ── INDEXES ──────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_comp_access_competition ON competition_access(competition_id);
CREATE INDEX IF NOT EXISTS idx_comp_access_user ON competition_access(user_id);
CREATE INDEX IF NOT EXISTS idx_comp_access_email ON competition_access(user_email);
CREATE INDEX IF NOT EXISTS idx_club_roles_club ON club_roles(club_id);
CREATE INDEX IF NOT EXISTS idx_club_roles_email ON club_roles(user_email);
CREATE INDEX IF NOT EXISTS idx_match_assignments_match ON match_assignments(match_id);

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE competition_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_assignments ENABLE ROW LEVEL SECURITY;

-- Competition access: visible to the target user and admins
CREATE POLICY "comp_access_read" ON competition_access FOR SELECT
  USING (auth.uid() = user_id OR is_admin());
CREATE POLICY "comp_access_write" ON competition_access FOR ALL
  USING (is_organizer_or_admin());

-- Club roles: visible to the target user and admins
CREATE POLICY "club_roles_read" ON club_roles FOR SELECT
  USING (auth.uid() = user_id OR is_admin());
CREATE POLICY "club_roles_write" ON club_roles FOR ALL
  USING (is_admin() OR EXISTS (
    SELECT 1 FROM clubs WHERE id = club_roles.club_id AND owner_user_id = auth.uid()
  ));

-- Match assignments: public read
CREATE POLICY "match_assign_read" ON match_assignments FOR SELECT USING (true);
CREATE POLICY "match_assign_write" ON match_assignments FOR ALL USING (is_organizer_or_admin());

-- ── ROLE DEFINITIONS REFERENCE ───────────────────────────────
-- Stored as a reference table (not enforced by DB, enforced by app logic)
CREATE TABLE IF NOT EXISTS role_definitions (
  role_key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,           -- system|competition|club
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