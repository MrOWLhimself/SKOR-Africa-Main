import { uploadLibraryImage } from '@/lib/mediaLibrary';
import { readableEntityImages } from '@/lib/publicImageUrl';
// Compatibility shim: replaces the real legacy entity SDK SDK client.
// Every call site in the app does `skor.entities.X.filter(...)` etc,
// so this file preserves that exact surface while routing everything
// to Supabase under the hood. Nothing else needed to change.

import { supabase } from '@/lib/supabase';
import { reportPlatformError } from '@/lib/observability';
import { PUBLIC_COLUMNS } from '@/lib/publicColumns';

// Visitors who are not signed in may only read the public columns of tables that hold contact details.
async function readColumns(table, fields = '*') {
  if (fields !== '*' || !PUBLIC_COLUMNS[table]) return fields;
  const { data } = await supabase.auth.getSession();
  return data?.session ? '*' : PUBLIC_COLUMNS[table];
}

// Entity name -> Supabase table name
const ENTITY_TABLE_MAP = {
  AIAnalysis: 'ai_analysis',
  AIReport: 'ai_reports',
  AnalyticsEvent: 'analytics_events',
  AthletePersonalBest: 'athlete_personal_bests',
  AthleticsEntry: 'athletics_entrys',
  AthleticsAttempt: 'athletics_attempts',
  AthleticsEvent: 'athletics_events',
  AthleticsRecord: 'athletics_records',
  AthleticsRegistration: 'athletics_registrations',
  AthleticsRound: 'athletics_rounds',
  AthleticsRelayMember: 'athletics_relay_members',
  AuditLog: 'audit_logs',
  BasketballAward: 'basketball_awards',
  BasketballDisciplinary: 'basketball_disciplinary',
  BasketballEvent: 'basketball_events',
  BasketballMatch: 'basketball_matches',
  BasketballPlayerStat: 'basketball_player_stats',
  BasketballQuarter: 'basketball_quarters',
  BasketballRoster: 'basketball_rosters',
  BasketballSeries: 'basketball_series',
  BasketballTeamStat: 'basketball_team_stats',
  BlogPost: 'blog_posts',
  ChampionshipPointsLog: 'championship_points_logs',
  Club: 'clubs',
  ClubClaim: 'club_claims',
  ClubFollower: 'club_followers',
  ClubMediaItem: 'club_media_items',
  ClubRole: 'club_roles',
  AccessInvitation: 'access_invitations',
  ClubEntitlement: 'club_entitlements',
  ClubMatchAnalysis: 'club_match_analyses',
  ClubPlayerDevelopmentReview: 'club_player_development_reviews',
  ClubSponsorInventory: 'club_sponsor_inventory',
  ClubStaffMember: 'club_staff_members',
  ClubSeasonMembership: 'club_season_memberships',
  ClubSiteSetting: 'club_site_settings',
  CoachProfile: 'coach_profiles',
  TechnicalStaffAssignment: 'technical_staff_assignments',
  ScoutShortlist: 'scout_shortlists',
  ScoutShortlistPlayer: 'scout_shortlist_players',
  SeasonReview: 'season_reviews',
  Competition: 'competitions',
  CompetitionReport: 'competition_reports',
  CompetitionReportSection: 'competition_report_sections',
  CompetitionReportMedia: 'competition_report_media',
  CompetitionAccess: 'competition_access',
  CompetitionHallOfFame: 'competition_hall_of_fames',
  CompetitionStage: 'competition_stages',
  EmailNotification: 'email_notifications',
  FanLeaderboard: 'fan_leaderboard',
  FanCommercialCampaign: 'fan_commercial_campaigns',
  FanMission: 'fan_missions',
  FanMissionCompletion: 'fan_mission_completions',
  FanXpLedger: 'fan_xp_ledger',
  FanRewardCatalog: 'fan_reward_catalog',
  FanRewardClaim: 'fan_reward_claims',
  FanPost: 'fan_posts',
  FanPrediction: 'fan_predictions',
  PredictionShareCard: 'prediction_share_cards',
  PredictionShareEvent: 'prediction_share_events',
  PredictionChallenge: 'prediction_challenges',
  PredictionCampaign: 'prediction_campaigns',
  PredictionXpLedger: 'prediction_xp_ledger',
  FanProfile: 'fan_profiles',
  FanReaction: 'fan_reactions',
  GateCheckIn: 'gate_checkins',
  GroupTeam: 'group_teams',
  HistoricalSeason: 'historical_seasons',
  KnockoutSlot: 'knockout_slots',
  Match: 'matches',
  MatchAssignment: 'match_assignments',
  MatchCheckin: 'match_checkins',
  MatchComment: 'match_comments',
  MatchEvent: 'match_events',
  MatchLineup: 'match_lineups',
  MatchLineupSubmission: 'match_lineup_submissions',
  MatchLineupPlayer: 'match_lineup_players',
  MatchResultVerification: 'match_result_verifications',
  MatchSquad: 'match_squads',
  MatchStory: 'match_storys',
  MediaAsset: 'media_assets',
  NewsletterSubscriber: 'newsletter_subscribers',
  Organization: 'organizations',
  OrganizerCommission: 'organizer_commissions',
  OrganizerSubscription: 'organizer_subscriptions',
  PageView: 'page_views',
  PaymentRecord: 'payment_records',
  PlatformConfig: 'platform_configs',
  PlatformSport: 'platform_sports',
  Player: 'players',
  PlayerCareer: 'player_careers',
  PlayerFollower: 'player_followers',
  PlayerMedia: 'player_medias',
  PlayerProfile: 'player_profiles',
  PlayerStats: 'player_stats',
  PlayerMatchRating: 'player_match_ratings',
  PlayerTrophy: 'player_trophys',
  PollVote: 'poll_votes',
  RefereeProfile: 'referee_profiles',
  RefereeMatchReport: 'referee_match_reports',
  RefereeRating: 'referee_ratings',
  RewardRedemption: 'reward_redemptions',
  ScoutNote: 'scout_notes',
  Season: 'seasons',
  SeasonClub: 'season_clubs',
  SeasonPlayer: 'season_players',
  SingleMatchEvent: 'single_match_events',
  SingleMatchFollower: 'single_match_followers',
  SingleMatchLineup: 'single_match_lineups',
  SingleMatchSponsor: 'single_match_sponsors',
  SiteSetting: 'site_settings',
  SponsorMetric: 'sponsor_metrics',
  Standing: 'standings',
  Team: 'teams',
  TeamPlayer: 'team_players',
  TeamRegistration: 'team_registrations',
  Tournament: 'tournaments',
  TournamentFollower: 'tournament_followers',
  TournamentReferee: 'tournament_referees',
  TournamentVenue: 'tournament_venues',
  TournamentGroup: 'tournament_groups',
  TournamentModerator: 'tournament_moderators',
  TournamentPageView: 'tournament_page_views',
  TournamentPlayer: 'tournament_players',
  TournamentPoll: 'tournament_polls',
  TournamentSponsor: 'tournament_sponsors',
  TournamentStage: 'tournament_stages',
  User: 'app_users',
  VerificationRequest: 'verification_requests',
  VisitorSession: 'visitor_sessions',
  WalletTransaction: 'wallet_transactions',
};

// legacy entity SDK's SDK convention field name -> real Supabase column name

const TABLES_WITH_CREATED_BY = new Set([
  'ai_analysis','ai_reports','analytics_events','app_users','athlete_personal_bests','athletics_attempts','athletics_entrys','athletics_events','athletics_records','athletics_registrations','athletics_relay_members','athletics_rounds','basketball_disciplinary','basketball_events','blog_posts','championship_points_logs','club_claims','club_media_items','club_season_memberships','club_sponsor_inventory','club_staff_members','coach_profiles','technical_staff_assignments','competition_reports','competition_report_sections','competition_report_media','competition_hall_of_fames','competition_stages','competitions','fan_posts','historical_seasons','match_checkins','match_events','match_lineup_players','match_result_verifications','match_squads','match_storys','matches','newsletter_subscribers','organizations','organizer_commissions','platform_configs','player_careers','player_followers','player_medias','player_profiles','player_trophys','referee_profiles','reward_redemptions','scout_notes','seasons','season_players','single_match_events','single_match_followers','single_match_lineups','single_match_sponsors','site_settings','sponsor_metrics','team_players','team_registrations','teams','tournament_moderators','tournament_page_views','tournament_referees','tournament_sponsors','tournament_stages','tournament_venues','tournaments','verification_requests','visitor_sessions','wallet_transactions'
]);

const FIELD_ALIASES = {
  created_date: 'created_at',
  updated_date: 'updated_at',
};

function translateField(field) {
  return FIELD_ALIASES[field] || field;
}

function translateQuery(query = {}) {
  const out = {};
  for (const [k, v] of Object.entries(query || {})) {
    out[translateField(k)] = v;
  }
  return out;
}

async function normalizeOwnershipValue(table, field, value) {
  if (field !== 'created_by' || !TABLES_WITH_CREATED_BY.has(table) || typeof value !== 'string' || !value.includes('@')) return value;
  const { data } = await supabase.auth.getUser();
  const user = data?.user;
  // `created_by` is UUID-backed. Legacy call sites used the signed-in email;
  // normalize those queries to the auth UUID instead of ever sending an
  // email to Postgres (which would raise invalid input syntax for uuid).
  if (user?.id) return user.id;
  throw new Error('Ownership query requires an authenticated user ID.');
}

const MATCH_WRITE_FIELDS = new Set([
  'id','tournament_id','season_id','competition_id','stage_id','home_team_id','away_team_id','home_team_name','away_team_name',
  'home_score','away_score','status','match_date','match_time','venue','livestream_link','round_number','round_name','locked','referee_name',
  'man_of_match_name','man_of_match_player_id','created_by','created_at','updated_at','went_to_pens','home_score_pens','away_score_pens','stage',
  'series_id','match_minute','match_period','category','group_name','team_entrance_time','first_half_start','first_half_end','second_half_start',
  'second_half_end','delay_minutes','stoppage_time','half_time_score','extra_time_score','home_penalty_score','away_penalty_score','attendance',
  'result_type','protest_status','commissioner_report','home_representative_name','away_representative_name','match_commissioner_name',
  'organizer_approval_name','regulation_periods','period_duration_minutes','lineup_cutoff_minutes','actual_kickoff_at','actual_full_time_at',
  'match_clock_second','final_score_confirmed_at','final_score_confirmed_by','final_score_confirmation_status','suspended_at','suspension_reason',
  'abandoned_at','abandonment_reason','abandonment_minute','abandonment_period','score_at_abandonment','official_verified_lock','publication_status',
  'verification_revision','publication_revision','result_under_review','stage_type','matchweek','zone_name','division_name','home_score_90','away_score_90',
  'home_score_et','away_score_et','match_clock_anchor_at','match_clock_running','single_match_event_id','accent_color','home_club_id','away_club_id',
  'info','match_type','organizer_email','match_mode','source_type','event_slug','event_name','city','state','sport','description','banner_url','poster_url',
  'ticket_link','is_public','organizer_id','post_match_report'
]);

async function normalizeWritePayload(table, payload = {}, { isInsert = false } = {}) {
  let body = Object.fromEntries(Object.entries(payload || {})
    .filter(([,v]) => v !== undefined)
    .map(([k,v]) => [translateField(k), v]));
  if (table === 'matches') {
    body = Object.fromEntries(Object.entries(body).filter(([k]) => MATCH_WRITE_FIELDS.has(k)));
  }
  if (table === 'tournaments') {
    // Optional date inputs use empty strings in the form; PostgreSQL dates use null.
    for (const field of ['start_date', 'end_date']) {
      if (typeof body[field] === 'string' && !body[field].trim()) body[field] = null;
    }
  }
  const { data } = await supabase.auth.getUser();
  const user = data?.user;
  if (TABLES_WITH_CREATED_BY.has(table)) {
    // Never forward an email into a UUID ownership column. Older legacy entity SDK UI
    // code frequently used `created_by: user.email`; Supabase uses auth UUIDs.
    if (!isInsert && typeof body.created_by === 'string' && body.created_by.includes('@')) {
      delete body.created_by;
    } else if (typeof body.created_by === 'string' && body.created_by.includes('@')) {
      if (!user?.id) throw new Error('Ownership write requires an authenticated user ID.');
      body.created_by = user.id;
    }
    // Ownership defaults only on insert. Defaulting on update silently handed
    // the row to whoever edited it (an admin edit reverted an approved transfer).
    if (isInsert && !body.created_by && user?.id) body.created_by = user.id;
    if (!isInsert && 'created_by' in body && !body.created_by) delete body.created_by;
  }
  return body;
}

// The API returns at most 1,000 rows per request. Larger limits are read page by page;
// before this, calls such as list("-created_date", 5000) silently stopped at 1,000 rows.
const PAGE_ROWS = 1000;
async function readRows(q, sort, limit) {
  if (!(limit > PAGE_ROWS)) {
    const { data, error } = await (limit ? q.limit(limit) : q);
    if (error) throw error;
    return data || [];
  }
  if (!sort) q = q.order('id', { ascending: true });
  const rows = [];
  for (let from = 0; from < limit; from += PAGE_ROWS) {
    const size = Math.min(PAGE_ROWS, limit - from);
    const { data, error } = await q.range(from, from + size - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return rows;
}

function buildEntityClient(table) {
  return {
    async filterFields(fields, query = {}, sort = '', limit = null) {
      let q = supabase.from(table).select(await readColumns(table, fields));
      const translated = translateQuery(query);
      for (const [k, rawValue] of Object.entries(translated)) {
        if (rawValue === undefined) continue;
        const v = await normalizeOwnershipValue(table, k, rawValue);
        if (v && typeof v === 'object' && !Array.isArray(v) && 'ilike' in v) q = q.ilike(k, v.ilike);
        else q = q.eq(k, v);
      }
      if (sort) {
        const desc = sort.startsWith('-');
        q = q.order(translateField(desc ? sort.slice(1) : sort), { ascending: !desc });
      }
      return (await readRows(q, sort, limit)).map(readableEntityImages);
    },

    async filter(query = {}, sort = '', limit = null) {
      let q = supabase.from(table).select(await readColumns(table));
      const translated = translateQuery(query);
      for (const [k, rawValue] of Object.entries(translated)) {
        if (rawValue === undefined) continue;
        const v = await normalizeOwnershipValue(table, k, rawValue);
        // Support a small set of operators via { ilike: '...' } objects,
        // while every existing caller passing a plain value keeps using
        // exact-match .eq() exactly as before -- purely additive.
        if (v && typeof v === 'object' && !Array.isArray(v) && 'ilike' in v) {
          q = q.ilike(k, v.ilike);
        } else {
          q = q.eq(k, v);
        }
      }
      if (sort) {
        const desc = sort.startsWith('-');
        const field = translateField(desc ? sort.slice(1) : sort);
        q = q.order(field, { ascending: !desc });
      }
      return (await readRows(q, sort, limit)).map(readableEntityImages);
    },

    async list(sort = '', limit = null) {
      return this.filter({}, sort, limit);
    },

    async get(id) {
      const { data, error } = await supabase.from(table).select(await readColumns(table)).eq('id', id).single();
      if (error) throw error;
      return readableEntityImages(data);
    },

    async create(payload) {
      const { data: userData } = await supabase.auth.getUser();
      // Translate legacy entity SDK-style field names (created_date, updated_date) to
      // the real Supabase column names (created_at, updated_at) the same
      // way filter() already does -- create()/update() never applied this,
      // so any payload using the old names was silently rejected by
      // Postgres with a 400 (unknown column) instead of actually saving.
      const body = await normalizeWritePayload(table, payload, { isInsert: true });
      const { data, error } = await supabase.from(table).insert(body).select(await readColumns(table)).single();
      if (error) throw error;
      const growthEvents = {
        organizations: 'organizer_created',
        competitions: 'competition_created',
        tournaments: 'tournament_created',
        team_registrations: 'registration_completed',
        player_profiles: 'player_profile_created',
        player_followers: 'player_followed',
        club_followers: 'club_followed',
        tournament_followers: 'competition_followed',
      };
      if (growthEvents[table]) {
        import('@/lib/growthMeasurement').then(({recordGrowthConversion}) => recordGrowthConversion(growthEvents[table], { entity_type: table, entity_id: data?.id || '' })).catch(() => null);
      }
      return data;
    },

    async update(id, payload) {
      const body = await normalizeWritePayload(table, payload);

      // Match IDs can become stale after an organizer regenerates or reconciles
      // fixtures. Never issue a blind PATCH against a stale match reference.
      // Preflight the canonical row so the UI gets a deterministic stale-record
      // signal instead of an opaque PostgREST 400.
      if (table === 'matches') {
        const { data: current, error: lookupError } = await supabase
          .from('matches')
          .select('id,tournament_id,competition_id,season_id,home_team_id,away_team_id,match_date,match_time,stage_id,group_name,round_number')
          .eq('id', id)
          .maybeSingle();
        if (lookupError) throw lookupError;
        if (!current) {
          const stale = new Error('This fixture has been replaced or regenerated. Refreshing the fixture list is required before saving.');
          stale.code = 'STALE_MATCH_ID';
          stale.matchId = id;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('skor:stale-match-id', { detail: { matchId: id } }));
          }
          throw stale;
        }
      }

      const { data, error } = await supabase.from(table).update(body).eq('id', id).select(await readColumns(table)).maybeSingle();
      if (error) throw error;
      if (table === 'matches' && !data) {
        const stale = new Error('The fixture changed while you were editing it. Reload the current fixture before saving again.');
        stale.code = 'STALE_MATCH_ID';
        stale.matchId = id;
        throw stale;
      }
      return data;
    },

    async delete(id) {
      const { error } = await supabase.from(table).delete().eq('id', id);
      if (error) throw error;
      return { success: true };
    },

    subscribe(callback) {
      const channel = supabase
        .channel(`${table}_changes_${Math.random().toString(36).slice(2)}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table },
          (payload) => {
            const record = payload.new || payload.old;
            callback({
              type: payload.eventType, // 'INSERT' | 'UPDATE' | 'DELETE'
              record,
              // `data` is an alias for `record` -- every current call site
              // across the app (TournamentView, ClubSite, FanFeed,
              // FanFeedRealtime, TVMedia, MatchFanZone, ClubManagerDashboard)
              // was written expecting `event.data`, which this object never
              // actually had until now. Keeping both names rather than
              // rewriting seven call sites individually.
              data: record,
              id: record?.id,
            });
          }
        )
        .subscribe();
      return () => supabase.removeChannel(channel);
    },
  };
}

const entitiesCache = {};
const entities = new Proxy(
  {},
  {
    get(_target, entityName) {
      if (typeof entityName !== 'string') return undefined;
      const table = ENTITY_TABLE_MAP[entityName];
      if (!table) {
        console.warn(`[skor shim] Unknown entity "${entityName}" — no table mapping found.`);
        return buildEntityClient(entityName); // best-effort fallback, will error on use
      }
      if (!entitiesCache[entityName]) {
        entitiesCache[entityName] = buildEntityClient(table);
      }
      return entitiesCache[entityName];
    },
  }
);

// --- auth shim, mapped onto Supabase Auth ---
const auth = {
  async me() {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) return null;
    const authUser = data.user;

    let role = authUser.user_metadata?.role || 'user';
    try {
      const { data: appUserRow } = await supabase
        .from('app_users')
        .select('role')
        .eq('id', authUser.id)
        .single();
      if (appUserRow?.role) role = appUserRow.role;
    } catch (e) {
      // no app_users row yet — fall back to the role set at signup
    }

    return {
      ...authUser,
      role,
      full_name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || '',
    };
  },

  async isAuthenticated() {
    const { data } = await supabase.auth.getSession();
    return !!data?.session;
  },

  async logout(redirectTo, options = {}) {
    await supabase.auth.signOut(options?.scope ? { scope: options.scope } : undefined);
    if (typeof window !== 'undefined') {
      // A full navigation (not just a state update) so every component
      // that cached user-specific data resets cleanly, matching what
      // both callers of this function already expect it to do.
      window.location.href = redirectTo || '/';
    }
  },

  redirectToLogin(returnUrl) {
    const target = returnUrl || (typeof window !== 'undefined' ? window.location.href : '/');
    if (typeof window !== 'undefined') {
      window.location.href = `/login?redirect=${encodeURIComponent(target)}`;
    }
  },

  async loginViaEmailPassword(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async loginWithGoogle(redirectTo) {
    const target = redirectTo || (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: target, queryParams: { access_type: 'offline', prompt: 'consent' } },
    });
    if (error) throw error;
    return data;
  },

  async register(email, password, extra = {}) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: extra },
    });
    if (error) throw error;
    import('@/lib/growthMeasurement').then(({recordGrowthConversion}) => recordGrowthConversion('sign_up', { method: 'email' })).catch(() => null);
    return data;
  },

  async updateMe(payload) {
    const { data, error } = await supabase.auth.updateUser({ data: payload });
    if (error) throw error;
    return data;
  },

  async resetPasswordRequest(email, redirectTo) {
    const target = redirectTo || (typeof window !== 'undefined' ? `${window.location.origin}/reset-password` : undefined);
    const { error } = await supabase.auth.resetPasswordForEmail(email, target ? { redirectTo: target } : undefined);
    if (error) throw error;
    return { success: true };
  },

  async resetPassword(newPassword) {
    const password = typeof newPassword === 'string' ? newPassword : newPassword?.newPassword;
    if (!password) throw new Error('A new password is required.');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    return { success: true };
  },


  async updateEmail(email) {
    const { data, error } = await supabase.auth.updateUser({ email });
    if (error) throw error;
    return data;
  },

  async changePassword(newPassword) {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return { success: true };
  },

  async verifyOtp(params) {
    const { data, error } = await supabase.auth.verifyOtp(params);
    if (error) throw error;
    return data;
  },

  async resendOtp(email) {
    const { error } = await supabase.auth.resend({ type: 'signup', email });
    if (error) throw error;
    return { success: true };
  },

  setToken() {
    // No-op: Supabase manages its own session/token storage internally.
  },
};

// --- functions shim -> Supabase Edge Functions ---
// A few functions were renamed when the backend moved from legacy entity SDK to
// Supabase. Keep the existing call sites stable while invoking the deployed
// Supabase slug.
const FUNCTION_NAME_MAP = {
  paystackInit: 'paystack-init',
  deleteMatchEvent: 'delete_match_event',
  updateMatchResult: 'update_match_result',
  completeUserOnboarding: 'auth-onboarding-v50-1',
  syncUserProfile: 'auth-onboarding-v50-1',
};

const DIRECT_EDGE_FUNCTIONS = new Set([
  'paystackInit',
  'deleteMatchEvent',
  'updateMatchResult',
  'record_match_event',
  'recalculate_standings',
  'publish-match-report-v2',
  'completeUserOnboarding',
  'syncUserProfile',
]);

const FUNCTION_PAYLOAD_MAP = {
  updateMatchResult: (payload) => ({
    match_id: payload.match_id || payload.matchId,
    home_score: payload.home_score ?? payload.homeScore,
    away_score: payload.away_score ?? payload.awayScore,
    status: payload.status || payload.matchStatus,
    updated_by: payload.updated_by || payload.updatedBy,
  }),
  deleteMatchEvent: (payload) => ({
    event_id: payload.event_id || payload.match_event_id,
    deleted_by: payload.deleted_by || payload.deletedBy,
  }),
  completeUserOnboarding: (payload) => ({ ...payload, action: 'completeUserOnboarding' }),
  syncUserProfile: (payload) => ({ ...payload, action: 'syncUserProfile' }),
};

const functions = {
  async invoke(name, payload = {}) {
    const functionName = DIRECT_EDGE_FUNCTIONS.has(name)
      ? (FUNCTION_NAME_MAP[name] || name)
      : 'backend_gateway';
    const translated = FUNCTION_PAYLOAD_MAP[name] ? FUNCTION_PAYLOAD_MAP[name](payload) : payload;
    const body = DIRECT_EDGE_FUNCTIONS.has(name) ? translated : { ...translated, __action: name };
    const { data, error } = await supabase.functions.invoke(functionName, { body });
    if (error) {
      void reportPlatformError(error, {
        source: 'edge',
        code: 'EDGE_FUNCTION_INVOKE_FAILED',
        function_name: functionName,
        requested_action: name,
        status_code: error?.context?.status || error?.status || null,
      });
      throw error;
    }
    // Match the former SDK response shape used throughout this source.
    return { data };
  },
};

// --- integrations shim ---
const integrations = {
  Core: {
    async UploadFile(file) {
      // Accepts either a File object or { file } shape depending on call site.
      let actualFile = file?.file || file;
      if (actualFile?.type?.startsWith('image/')) {
        const result = await uploadLibraryImage(actualFile);
        return { file_url: result.url, url: result.url, reused: result.reused };
      }
      // Large photos are shrunk inside supabase.storage (see src/lib/supabase.js, PHOTO_BUCKETS).
      const ext = actualFile.name?.split('.').pop() || 'bin';
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData?.user?.id;
      if (!uid) throw new Error('You must be signed in to upload files.');
      const path = `${uid}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('uploads').upload(path, actualFile, { contentType: actualFile.type || undefined, cacheControl: '31536000' });
      if (error) throw error;
      const { data: urlData } = supabase.storage.from('uploads').getPublicUrl(path);
      return { file_url: urlData.publicUrl, url: urlData.publicUrl };
    },

    async SendEmail(payload) {
      const result = await functions.invoke('sendEmail', payload);
      return result.data;
    },

    async InvokeLLM(payload) {
      const result = await functions.invoke('invokeLLM', payload);
      return result.data;
    },
  },
};

// --- users shim (admin-style actions requiring elevated privileges) ---
const users = {
  async inviteUser(email) {
    const result = await functions.invoke('inviteUser', { email });
    return result.data;
  },
};

export const skor = {
  entities,
  auth,
  functions,
  integrations,
  users,
  supabase,
};
