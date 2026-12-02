// Supabase Edge Function: delete_match_event
// Phase 4 — Supabase Backend Engine
// Deletes a match event and recalculates all affected stats.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GOAL_TYPES = new Set(["goal", "penalty_goal", "own_goal"]);

serve(async (req) => {
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const authHeader = req.headers.get("Authorization");
    const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader?.replace("Bearer ", "") || "");
    if (authError || !user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });

    const { event_id } = await req.json();
    if (!event_id) return new Response(JSON.stringify({ error: "event_id required" }), { status: 400 });

    // Fetch event before deleting
    const { data: event } = await supabase.from("match_events").select("*").eq("id", event_id).single();
    if (!event) return new Response(JSON.stringify({ error: "Event not found" }), { status: 404 });

    const { match_id, tournament_id } = event;

    // Permission check
    const isAdmin = user.user_metadata?.role === "admin";
    const { data: match } = await supabase.from("matches").select("created_by").eq("id", match_id).single();
    const isOwner = match?.created_by === user.id;
    if (!isAdmin && !isOwner) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    }

    // Delete the event
    await supabase.from("match_events").delete().eq("id", event_id);

    // Recalculate match score from remaining events
    const { data: remaining } = await supabase.from("match_events").select("*").eq("match_id", match_id);
    const { data: fullMatch } = await supabase.from("matches").select("*").eq("id", match_id).single();

    if (fullMatch && remaining) {
      const goalEvents = remaining.filter((e: any) => GOAL_TYPES.has(e.event_type));
      let home = 0, away = 0;
      for (const e of goalEvents) {
        if (e.event_type === "own_goal") {
          if (e.team_id === fullMatch.home_team_id) away++;
          else if (e.team_id === fullMatch.away_team_id) home++;
        } else {
          if (e.team_id === fullMatch.home_team_id) home++;
          else if (e.team_id === fullMatch.away_team_id) away++;
        }
      }
      await supabase.from("matches").update({ home_score: home, away_score: away }).eq("id", match_id);
    }

    // Trigger standings recalculation
    if (tournament_id) {
      await supabase.functions.invoke("recalculate_standings", { body: { tournament_id } });
    }

    // Audit log
    await supabase.from("audit_logs").insert({
      action_type: "match_event_delete",
      entity_type: "MatchEvent",
      entity_id: event_id,
      tournament_id,
      match_id,
      performed_by: user.id,
      old_value: event,
      summary: `Deleted ${event.event_type} event by ${event.player_name || "unknown"} at ${event.minute}'`,
    });

    return new Response(JSON.stringify({ success: true, deleted_event_id: event_id }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});