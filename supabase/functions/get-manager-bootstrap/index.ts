import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SKOR_AUTH_URL = "https://cqnvtzzenifzeojeotcx.supabase.co";
const SKOR_PUBLISHABLE_KEY = "sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function managerSecretKey(): string {
  const dictionary = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (dictionary) {
    try {
      const parsed = JSON.parse(dictionary);
      if (typeof parsed.default === "string" && parsed.default.length > 0) return parsed.default;
    } catch {
      // Fall through while legacy server keys remain enabled.
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json(405, { error: "Method not allowed" });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "SKOR authentication required" });

  const token = authHeader.slice(7);
  const skorAuth = createClient(SKOR_AUTH_URL, SKOR_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await skorAuth.auth.getUser(token);
  if (userError || !userData.user) return json(401, { error: "Your SKOR session is invalid or has expired" });

  const managerUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const secretKey = managerSecretKey();
  if (!managerUrl || !secretKey) return json(500, { error: "Manager service configuration is incomplete" });

  const admin = createClient(managerUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: club, error: clubError } = await admin
    .from("manager_clubs")
    .select("id,name,short_name,city,country_code,primary_color,secondary_color,badge_key,stadium_name,stadium_capacity,balance,supporters,training_level,academy_level,status,created_at")
    .eq("owner_user_id", userData.user.id)
    .maybeSingle();

  if (clubError) {
    console.error("manager bootstrap club lookup failed", { code: clubError.code });
    return json(500, { error: "Manager profile could not be loaded" });
  }
  if (!club) {
    return json(200, {
      hasClub: false,
      user: { id: userData.user.id, email: userData.user.email, displayName: userData.user.user_metadata?.full_name ?? "" },
    });
  }

  const { data: seasonId, error: seasonSetupError } = await admin.rpc("ensure_manager_season_internal", { p_user_id: userData.user.id });
  if (seasonSetupError || !seasonId) {
    console.error("manager season setup failed", { code: seasonSetupError?.code });
    return json(500, { error: "Your league season could not be prepared" });
  }

  const [
    { data: players, error: playersError },
    { data: tactics, error: tacticsError },
    { data: formations, error: formationsError },
    { data: fixtures, error: fixturesError },
    { data: season, error: seasonError },
    { data: standings, error: standingsError },
    { data: transferListings, error: transferListingsError },
    { data: trainingSessions, error: trainingError },
    { data: seasonHistory, error: seasonHistoryError },
    { data: recentTransfers, error: recentTransfersError },
  ] = await Promise.all([
    admin
      .from("manager_players")
      .select("id,first_name,last_name,nationality_code,date_of_birth,position,preferred_foot,squad_number,overall_rating,potential_rating,pace,shooting,passing,dribbling,tackling,strength,goalkeeping,fitness,morale,form,weekly_wage,market_value,contract_end,injury_until,injury_matches_remaining,suspension_matches,status")
      .eq("club_id", club.id)
      .order("squad_number"),
    admin
      .from("manager_tactics")
      .select("formation_code,mentality,passing_style,tempo,pressing,defensive_line,tackling,captain_player_id,penalty_taker_player_id,free_kick_taker_player_id,updated_at")
      .eq("club_id", club.id)
      .maybeSingle(),
    admin.from("manager_formations").select("code,name,positions").order("name"),
    admin
      .from("manager_fixtures")
      .select("id,season_id,home_club_id,away_club_id,matchweek,scheduled_at,status,current_minute,home_score,away_score,started_at,completed_at")
      .eq("season_id", seasonId)
      .order("matchweek")
      .order("scheduled_at"),
    admin
      .from("manager_seasons")
      .select("id,competition_id,name,starts_at,ends_at,status,competition:manager_competitions(id,name,code,status,club_count)")
      .eq("id", seasonId)
      .single(),
    admin
      .from("manager_season_clubs")
      .select("club_id,played,won,drawn,lost,goals_for,goals_against,points,fair_play_points")
      .eq("season_id", seasonId),
    admin
      .from("manager_transfer_listings")
      .select("id,player_id,seller_club_id,asking_price,status,listed_at,player:manager_players(id,first_name,last_name,nationality_code,date_of_birth,position,preferred_foot,overall_rating,potential_rating,fitness,weekly_wage,market_value),seller:manager_clubs(id,name,short_name,primary_color)")
      .eq("status", "active")
      .order("asking_price")
      .limit(20),
    admin
      .from("manager_training_sessions")
      .select("id,focus,players_trained,created_at")
      .eq("club_id", club.id)
      .order("created_at", { ascending: false })
      .limit(5),
    admin
      .from("manager_seasons")
      .select("id,name,starts_at,ends_at,status,manager_season_clubs!inner(club_id,played,won,drawn,lost,goals_for,goals_against,points)")
      .eq("manager_season_clubs.club_id", club.id)
      .order("created_at", { ascending: false }),
    admin
      .from("manager_transfer_transactions")
      .select("id,player_id,selling_club_id,buying_club_id,transfer_fee,completed_at,player:manager_players(first_name,last_name)")
      .or(`selling_club_id.eq.${club.id},buying_club_id.eq.${club.id}`)
      .order("completed_at", { ascending: false })
      .limit(10),
  ]);

  if (playersError || tacticsError || formationsError || fixturesError || seasonError || standingsError || transferListingsError || trainingError || seasonHistoryError || recentTransfersError) {
    console.error("manager bootstrap squad lookup failed", {
      playersCode: playersError?.code,
      tacticsCode: tacticsError?.code,
      formationsCode: formationsError?.code,
      fixturesCode: fixturesError?.code,
      seasonCode: seasonError?.code,
      standingsCode: standingsError?.code,
      transferListingsCode: transferListingsError?.code,
      trainingCode: trainingError?.code,
      seasonHistoryCode: seasonHistoryError?.code,
      recentTransfersCode: recentTransfersError?.code,
    });
    return json(500, { error: "Club squad could not be loaded" });
  }

  const fixtureRows = fixtures ?? [];
  const clubIds = [...new Set(fixtureRows.flatMap((fixture) => [fixture.home_club_id, fixture.away_club_id]))];
  const { data: fixtureClubs, error: fixtureClubsError } = clubIds.length
    ? await admin.from("manager_clubs").select("id,name,short_name,primary_color,secondary_color").in("id", clubIds)
    : { data: [], error: null };
  if (fixtureClubsError) return json(500, { error: "Fixture clubs could not be loaded" });

  const clubsById = new Map((fixtureClubs ?? []).map((fixtureClub) => [fixtureClub.id, fixtureClub]));
  const enrichedFixtures = fixtureRows.map((fixture) => ({
    ...fixture,
    homeClub: clubsById.get(fixture.home_club_id) ?? null,
    awayClub: clubsById.get(fixture.away_club_id) ?? null,
  }));
  const isUserFixture = (fixture: { home_club_id: string; away_club_id: string }) => fixture.home_club_id === club.id || fixture.away_club_id === club.id;
  const activeFixture = enrichedFixtures.find((fixture) => fixture.status === "scheduled" && isUserFixture(fixture)) ?? null;
  const latestResult = [...enrichedFixtures].reverse().find((fixture) => fixture.status === "completed" && isUserFixture(fixture)) ?? null;
  const leagueTable = (standings ?? [])
    .map((row) => ({ ...row, goal_difference: row.goals_for - row.goals_against, club: clubsById.get(row.club_id) ?? null }))
    .sort((a, b) => b.points - a.points || b.goal_difference - a.goal_difference || b.goals_for - a.goals_for || (a.club?.name ?? "").localeCompare(b.club?.name ?? ""))
    .map((row, index) => ({ ...row, position: index + 1 }));

  let lineup = null;
  if (activeFixture) {
    const { data: lineupRow, error: lineupError } = await admin
      .from("manager_lineups")
      .select("id,fixture_id,club_id,formation_code,is_submitted,submitted_at")
      .eq("fixture_id", activeFixture.id)
      .eq("club_id", club.id)
      .maybeSingle();
    if (lineupError) return json(500, { error: "Team sheet could not be loaded" });
    if (lineupRow) {
      const { data: lineupPlayers, error: lineupPlayersError } = await admin
        .from("manager_lineup_players")
        .select("player_id,role,position_slot,slot_order")
        .eq("lineup_id", lineupRow.id)
        .order("slot_order");
      if (lineupPlayersError) return json(500, { error: "Selected players could not be loaded" });
      lineup = { ...lineupRow, players: lineupPlayers ?? [] };
    }
  }

  let matchReport = null;
  if (latestResult) {
    const [{ data: events, error: eventsError }, { data: stats, error: statsError }] = await Promise.all([
      admin
        .from("manager_match_events")
        .select("id,sequence_no,minute,added_minute,club_id,player_id,secondary_player_id,event_type,commentary,payload")
        .eq("fixture_id", latestResult.id)
        .order("minute")
        .order("sequence_no"),
      admin
        .from("manager_player_match_stats")
        .select("player_id,club_id,minutes_played,goals,assists,shots,shots_on_target,passes_attempted,passes_completed,tackles,saves,yellow_cards,red_cards,rating")
        .eq("fixture_id", latestResult.id)
        .order("rating", { ascending: false }),
    ]);
    if (eventsError || statsError) return json(500, { error: "Match report could not be loaded" });
    matchReport = { fixture: latestResult, events: events ?? [], stats: stats ?? [] };
  }

  return json(200, {
    hasClub: true,
    club,
    players: players ?? [],
    tactics,
    formations: formations ?? [],
    fixtures: enrichedFixtures,
    activeFixture,
    lineup,
    matchReport,
    season,
    standings: leagueTable,
    transferListings: transferListings ?? [],
    trainingSessions: trainingSessions ?? [],
    seasonHistory: seasonHistory ?? [],
    recentTransfers: recentTransfers ?? [],
  });
});
