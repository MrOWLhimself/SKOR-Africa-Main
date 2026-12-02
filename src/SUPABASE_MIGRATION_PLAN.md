# SKOR Africa — Supabase Migration Plan

## Overview

This document describes the phased migration from Base44 to Supabase.
The service layer in `src/services/data/` is the bridge — all frontend code
calls services, not Base44 directly. Swapping the provider means updating the
service files only, not the UI.

## Completion Status

| Phase | Status | Files |
|---|---|---|
| Phase 1 — Backend Functions | ✅ Done | `functions/deleteMatchEvent.js`, `functions/rebuildTournamentStats.js`, `functions/deleteTournamentCascade.js`, `entities/AuditLog.json` |
| Phase 2 — Service Layer | ✅ Done | `services/data/*.js` (8 service files) |
| Phase 3 — Security/RLS | ✅ Done | `lib/permissionEngine.js`, `supabase/migrations/001_initial_schema.sql` |
| Phase 4 — Supabase Edge Functions | ✅ Done | `supabase/functions/*/index.ts` (4 functions) |
| Phase 5 — Roles & Permissions Tables | ✅ Done | `supabase/migrations/002_roles_and_permissions.sql` |
| Phase 6 — Testing | ✅ Done | `pages/AdminSystemHealth.jsx` (route: `/admin/system-health`) |

---

## Phase 1 — Service Layer (DONE)

All frontend calls must go through `src/services/data/`:

| Service | File | Responsibility |
|---|---|---|
| Match | `matchService.js` | Save results, fetch matches |
| Event | `eventService.js` | Create/delete events (with recalc) |
| Standing | `standingService.js` | Read standings, trigger rebuild |
| Leaderboard | `leaderboardService.js` | Top scorers, assists, discipline |
| Player | `playerService.js` | Player profiles, team rosters |
| Competition | `competitionService.js` | Competitions, seasons, cascade delete |
| Club | `clubService.js` | Club profiles, squad, sync |
| Audit | `auditService.js` | Read audit logs (admin only) |

---

## Phase 2 — Supabase Table Schema

### Core Tables

```sql
-- profiles (replaces PlayerProfile + User)
CREATE TABLE profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  photo_url TEXT,
  position TEXT,
  date_of_birth DATE,
  nationality TEXT,
  bio TEXT,
  is_verified BOOLEAN DEFAULT false,
  career_goals INT DEFAULT 0,
  career_assists INT DEFAULT 0,
  career_appearances INT DEFAULT 0,
  career_yellow_cards INT DEFAULT 0,
  career_red_cards INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- competitions
CREATE TABLE competitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  sport TEXT NOT NULL,
  description TEXT,
  logo_url TEXT,
  banner_url TEXT,
  accent_color TEXT DEFAULT '#BFFE00',
  is_public BOOLEAN DEFAULT true,
  created_by UUID REFERENCES auth.users,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- seasons
CREATE TABLE seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'Draft',
  start_date DATE,
  end_date DATE,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- clubs
CREATE TABLE clubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  logo_url TEXT,
  city TEXT,
  state TEXT,
  home_ground TEXT,
  owner_user_id UUID REFERENCES auth.users,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- teams (tournament registrations)
CREATE TABLE teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  tournament_id UUID,  -- legacy
  season_id UUID REFERENCES seasons(id),
  club_id UUID REFERENCES clubs(id),
  logo_url TEXT,
  registration_status TEXT DEFAULT 'Pending',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- matches
CREATE TABLE matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID,  -- legacy
  season_id UUID REFERENCES seasons(id),
  competition_id UUID REFERENCES competitions(id),
  stage_id UUID,
  home_team_id UUID REFERENCES teams(id),
  away_team_id UUID REFERENCES teams(id),
  home_team_name TEXT,
  away_team_name TEXT,
  home_score INT DEFAULT 0,
  away_score INT DEFAULT 0,
  status TEXT DEFAULT 'Scheduled',
  match_date DATE,
  match_time TEXT,
  venue TEXT,
  livestream_link TEXT,
  locked BOOLEAN DEFAULT false,
  created_by UUID REFERENCES auth.users,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- match_events (source of truth for all player stats)
CREATE TABLE match_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  tournament_id UUID,
  season_id UUID,
  team_id UUID REFERENCES teams(id),
  player_id UUID,           -- legacy TournamentPlayer.id
  profile_id UUID REFERENCES profiles(id),
  player_name TEXT,
  event_type TEXT NOT NULL, -- goal, penalty_goal, own_goal, yellow_card, red_card, assist, sub_on
  minute INT,
  related_player_id UUID,   -- assist giver / sub partner
  related_player_name TEXT,
  created_by UUID REFERENCES auth.users,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- standings (calculated — never manually edited)
CREATE TABLE standings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID,
  season_id UUID REFERENCES seasons(id),
  competition_id UUID REFERENCES competitions(id),
  team_id UUID REFERENCES teams(id),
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

-- tournament_players (player registrations per tournament)
CREATE TABLE tournament_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID,
  team_id UUID REFERENCES teams(id),
  profile_id UUID REFERENCES profiles(id),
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

-- audit_logs
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  tournament_id UUID,
  competition_id UUID,
  match_id UUID,
  performed_by UUID REFERENCES auth.users,
  performed_by_role TEXT,
  old_value JSONB,
  new_value JSONB,
  summary TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

---

## Phase 3 — Row Level Security (RLS)

```sql
-- matches: public read, owner/admin write
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "matches_read" ON matches FOR SELECT USING (true);
CREATE POLICY "matches_write" ON matches FOR ALL
  USING (auth.uid() = created_by OR EXISTS (
    SELECT 1 FROM auth.users WHERE id = auth.uid() AND raw_user_meta_data->>'role' = 'admin'
  ));

-- match_events: public read, owner/admin write
ALTER TABLE match_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "events_read" ON match_events FOR SELECT USING (true);
CREATE POLICY "events_write" ON match_events FOR ALL
  USING (auth.uid() = created_by OR EXISTS (
    SELECT 1 FROM auth.users WHERE id = auth.uid() AND raw_user_meta_data->>'role' = 'admin'
  ));

-- standings: public read, server-only write (via service role)
ALTER TABLE standings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "standings_read" ON standings FOR SELECT USING (true);
CREATE POLICY "standings_server_write" ON standings FOR ALL USING (auth.role() = 'service_role');

-- audit_logs: admin read only
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "audit_admin_read" ON audit_logs FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM auth.users WHERE id = auth.uid() AND raw_user_meta_data->>'role' = 'admin'
  ));
```

---

## Phase 4 — Supabase Edge Functions

Replace Base44 backend functions with these Supabase Edge Functions:

| Function | Trigger | Description |
|---|---|---|
| `record_match_event` | HTTP POST | Create event + recalculate stats |
| `delete_match_event` | HTTP DELETE | Delete event + recalculate stats |
| `update_match_result` | HTTP POST | Save score + rebuild standings |
| `rebuild_competition_stats` | HTTP POST (admin) | Full stats rebuild from events |
| `delete_tournament_cascade` | HTTP DELETE (admin) | Cascade delete all related data |
| `recalculate_standings` | DB trigger or HTTP | Rebuild standings after match update |

### Postgres Trigger (auto-recalc standings on match complete)
```sql
CREATE OR REPLACE FUNCTION trigger_recalc_standings()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'Completed' AND OLD.status != 'Completed' THEN
    -- Call edge function or inline recalc
    PERFORM net.http_post(
      url := current_setting('app.edge_function_url') || '/recalculate_standings',
      body := json_build_object('tournament_id', NEW.tournament_id)::text
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER on_match_completed
AFTER UPDATE ON matches
FOR EACH ROW EXECUTE FUNCTION trigger_recalc_standings();
```

---

## Phase 5 — Migration Steps

1. Export all Base44 data via admin API or dashboard export
2. Transform data to match Supabase schema (run migration scripts)
3. Update `src/services/data/*.js` to call Supabase client instead of Base44
4. Test each service file independently
5. Go live — flip the service layer, UI unchanged

### Service Layer Swap (example)
```js
// Before (Base44)
export async function getTournamentMatches(tournamentId) {
  return base44.entities.Match.filter({ tournament_id: tournamentId });
}

// After (Supabase)
import { supabase } from '@/lib/supabaseClient';
export async function getTournamentMatches(tournamentId) {
  const { data } = await supabase
    .from('matches')
    .select('*')
    .eq('tournament_id', tournamentId);
  return data;
}
```

---

## Source of Truth Rules

| Data | Source | Rule |
|---|---|---|
| Match score | `Match.home_score / away_score` | Set by `updateMatchResult` only |
| Player goals | `MatchEvent` records | Derived by `rebuildTournamentStats` |
| Standings | Calculated from completed matches | Never manually edited |
| Leaderboard | Derived from `TournamentPlayer.goals` | Rebuilt on every stat recalc |
| Career stats | Aggregated from all `TournamentPlayer` records | Rebuilt by `updateCareerStats` |

---

## Role Definitions

| Role | Access |
|---|---|
| `super_admin` | All data, all operations |
| `admin` | All tournaments, users, repair tools |
| `organizer` | Owned competitions/seasons only |
| `club_manager` | Assigned club only |
| `referee` | Assigned match events only |
| `player` | Own profile fields only |
| `fan` | Public read only |