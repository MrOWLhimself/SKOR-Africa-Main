// Supabase Edge Function: update_match_result
// Phase 4 — Supabase Backend Engine
// Drop-in replacement for legacy SDK updateMatchResult function.
// Deploy with: supabase functions deploy update_match_result

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GOAL_TYPES = new Set(["goal", "penalty_goal", "own_goal"]);

function calcScoreFromEvents(events: any[], homeTeamId: string, awayTeamId: string) {
  let home = 0, away = 0;
  for (const e of events) {
    if (!GOAL_TYPES.has(e.event_type)) continue;
    if (e.event_type === "own_goal") {
      if (e.team_id === homeTeamId) away++;
      else if (e.team_id === awayTeamId) home++;
    } else {
      if (e.team_id === homeTeamId) home++;
      else if (e.team_id === awayTeamId) away++;
    }
  }
  return { home, away };
}

serve(async (req) => {
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Authenticate user
    const authHeader = req.headers.get("Authorization");
    const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader?.replace("Bearer ", "") || "");
    if (authError || !user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });

    const body = await req.json();
    const { match_id, home_score, away_score, status } = body;
    if (!match_id) return new Response(JSON.stringify({ error: "match_id required" }), { status: 400 });

    // Fetch match
    const { data: match } = await supabase.from("matches").select("*").eq("id", match_id).single();
    if (!match) return new Response(JSON.stringify({ error: "Match not found" }), { status: 404 });

    // Permission check: only owner/admin can update
    const isAdmin = user.user_metadata?.role === "admin";
    const isOwner = match.created_by === user.id;
    if (!isAdmin && !isOwner) {
      return new Response(JSON.stringify({ error: "Forbidden: You cannot edit this match" }), { status: 403 });
    }

    // Calculate score from events (events override manual if present)
    const { data: events } = await supabase.from("match_events").select("*").eq("match_id", match_id);
    const goalEvents = (events || []).filter((e: any) => GOAL_TYPES.has(e.event_type));
    let finalHome = Number(home_score) || 0;
    let finalAway = Number(away_score) || 0;
    if (goalEvents.length > 0) {
      const calc = calcScoreFromEvents(goalEvents, match.home_team_id, match.away_team_id);
      finalHome = Math.max(calc.home, finalHome);
      finalAway = Math.max(calc.away, finalAway);
    }

    // Update match
    await supabase.from("matches").update({
      home_score: finalHome,
      away_score: finalAway,
      status: status || match.status,
      locked: status === "Completed",
    }).eq("id", match_id);

    // Recalculate standings (call the recalculate_standings function)
    await supabase.functions.invoke("recalculate_standings", {
      body: { tournament_id: match.tournament_id },
    });

    // Write audit log
    await supabase.from("audit_logs").insert({
      action_type: "match_result_update",
      entity_type: "Match",
      entity_id: match_id,
      tournament_id: match.tournament_id,
      match_id,
      performed_by: user.id,
      old_value: { home_score: match.home_score, away_score: match.away_score },
      new_value: { home_score: finalHome, away_score: finalAway },
      summary: `Match result updated: ${finalHome}-${finalAway} (${status})`,
    });

    return new Response(JSON.stringify({ success: true, match_id, home_score: finalHome, away_score: finalAway }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});