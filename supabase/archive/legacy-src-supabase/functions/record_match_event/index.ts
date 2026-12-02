// Supabase Edge Function: record_match_event
// First live Supabase match-engine function for SKOR Africa.
// Inserts a match event, recalculates score, updates player stats, standings, and audit log.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GOAL_TYPES = new Set(["goal", "penalty_goal", "own_goal", "penalty"]);
const PLAYER_STAT_TYPES = new Set(["goal", "penalty_goal", "penalty", "assist", "yellow_card", "red_card", "own_goal"]);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function calcScoreFromEvents(events: any[], homeTeamId: string, awayTeamId: string) {
  let home = 0;
  let away = 0;

  for (const e of events || []) {
    if (!GOAL_TYPES.has(e.event_type)) continue;

    if (e.event_type === "own_goal") {
      if (e.team_id === homeTeamId) away += 1;
      if (e.team_id === awayTeamId) home += 1;
    } else {
      if (e.team_id === homeTeamId) home += 1;
      if (e.team_id === awayTeamId) away += 1;
    }
  }

  return { home, away };
}

async function rebuildTournamentPlayerStats(supabase: any, tournament_id: string) {
  const { data: events, error } = await supabase
    .from("match_events")
    .select("*")
    .eq("tournament_id", tournament_id)
    .in("event_type", Array.from(PLAYER_STAT_TYPES));

  if (error) throw error;

  const stats = new Map<string, any>();
  for (const e of events || []) {
    if (!e.player_id) continue;
    if (!stats.has(e.player_id)) {
      stats.set(e.player_id, {
        id: e.player_id,
        goals: 0,
        assists: 0,
        yellow_cards: 0,
        red_cards: 0,
        own_goals: 0,
      });
    }

    const row = stats.get(e.player_id);
    if (e.event_type === "goal" || e.event_type === "penalty_goal" || e.event_type === "penalty") row.goals += 1;
    if (e.event_type === "assist") row.assists += 1;
    if (e.event_type === "yellow_card") row.yellow_cards += 1;
    if (e.event_type === "red_card") row.red_cards += 1;
    if (e.event_type === "own_goal") row.own_goals += 1;
  }

  for (const row of stats.values()) {
    await supabase
      .from("tournament_players")
      .update({
        goals: row.goals,
        assists: row.assists,
        yellow_cards: row.yellow_cards,
        red_cards: row.red_cards,
        own_goals: row.own_goals,
      })
      .eq("id", row.id);
  }

  return stats.size;
}

serve(async (req) => {
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.replace("Bearer ", "") || "";
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Unauthorized" }, 401);

    const body = await req.json();
    const { match_id, event_type, team_id, player_id, player_name, minute } = body;
    if (!match_id || !event_type) return json({ error: "match_id and event_type are required" }, 400);

    const { data: match, error: matchError } = await supabase
      .from("matches")
      .select("*")
      .eq("id", match_id)
      .single();

    if (matchError || !match) return json({ error: "Match not found" }, 404);

    // First-stage permission rule: admin or match creator. Expand later for referee/organizer roles.
    const role = user.user_metadata?.role;
    const isAdmin = role === "admin" || role === "super_admin";
    const isOwner = match.created_by === user.id;
    if (!isAdmin && !isOwner) return json({ error: "Forbidden" }, 403);

    const insertPayload = {
      match_id,
      tournament_id: body.tournament_id || match.tournament_id,
      competition_id: body.competition_id || match.competition_id,
      season_id: body.season_id || match.season_id,
      team_id: team_id || null,
      player_id: player_id || null,
      profile_id: body.profile_id || null,
      player_name: player_name || null,
      event_type,
      minute: Number(minute) || 0,
      related_player_id: body.related_player_id || null,
      related_player_name: body.related_player_name || null,
      status: "approved",
      created_by: user.id,
    };

    const { data: event, error: eventError } = await supabase
      .from("match_events")
      .insert(insertPayload)
      .select("*")
      .single();

    if (eventError) throw eventError;

    const { data: events } = await supabase
      .from("match_events")
      .select("*")
      .eq("match_id", match_id);

    const score = calcScoreFromEvents(events || [], match.home_team_id, match.away_team_id);

    await supabase
      .from("matches")
      .update({
        home_score: score.home,
        away_score: score.away,
        status: match.status === "upcoming" ? "live" : match.status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", match_id);

    if (match.tournament_id) {
      await rebuildTournamentPlayerStats(supabase, match.tournament_id);
      await supabase.functions.invoke("recalculate_standings", {
        body: { tournament_id: match.tournament_id },
      });
    }

    await supabase.from("audit_logs").insert({
      action_type: "match_event_create",
      entity_type: "MatchEvent",
      entity_id: event.id,
      tournament_id: match.tournament_id,
      competition_id: match.competition_id,
      match_id,
      performed_by: user.id,
      new_value: event,
      summary: `Recorded ${event_type}${player_name ? ` for ${player_name}` : ""}${minute ? ` at ${minute}'` : ""}`,
    });

    return json({ success: true, event, match_score: score });
  } catch (err: any) {
    return json({ error: err.message }, 500);
  }
});
