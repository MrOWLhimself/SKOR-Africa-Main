// Supabase Edge Function: rebuild_competition_stats
// Phase 4 — Admin-only full stats rebuild from MatchEvent source of truth.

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
    const { data: { user } } = await supabase.auth.getUser(authHeader?.replace("Bearer ", "") || "");
    if (!user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    if (user.user_metadata?.role !== "admin") return new Response(JSON.stringify({ error: "Forbidden: Admin only" }), { status: 403 });

    const { tournament_id } = await req.json();
    if (!tournament_id) return new Response(JSON.stringify({ error: "tournament_id required" }), { status: 400 });

    const report = { fixed_matches: 0, fixed_standings: 0, fixed_player_stats: 0, orphan_events: [] as any[], errors: [] as any[] };

    // 1. Rebuild match scores from events
    const { data: matches } = await supabase.from("matches").select("*").eq("tournament_id", tournament_id);
    for (const match of (matches || [])) {
      if (match.status !== "Completed") continue;
      const { data: events } = await supabase.from("match_events").select("*").eq("match_id", match.id);
      const goalEvents = (events || []).filter((e: any) => GOAL_TYPES.has(e.event_type));
      if (goalEvents.length === 0) continue;

      let home = 0, away = 0;
      for (const e of goalEvents) {
        if (e.event_type === "own_goal") {
          if (e.team_id === match.home_team_id) away++;
          else if (e.team_id === match.away_team_id) home++;
        } else {
          if (e.team_id === match.home_team_id) home++;
          else if (e.team_id === match.away_team_id) away++;
        }
      }
      const newHome = Math.max(home, Number(match.home_score) || 0);
      const newAway = Math.max(away, Number(match.away_score) || 0);
      if (newHome !== match.home_score || newAway !== match.away_score) {
        await supabase.from("matches").update({ home_score: newHome, away_score: newAway }).eq("id", match.id);
        report.fixed_matches++;
      }
    }

    // 2. Rebuild standings
    await supabase.functions.invoke("recalculate_standings", { body: { tournament_id } });
    const { data: teamsCount } = await supabase.from("teams").select("id", { count: "exact" }).eq("tournament_id", tournament_id);
    report.fixed_standings = (teamsCount as any)?.length || 0;

    // 3. Rebuild tournament_players stats
    const { data: players } = await supabase.from("tournament_players").select("*").eq("tournament_id", tournament_id);
    const statsMap = new Map<string, any>();
    (players || []).forEach((p: any) => statsMap.set(p.id, { goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, own_goals: 0 }));

    const completedIds = (matches || []).filter((m: any) => m.status === "Completed").map((m: any) => m.id);
    for (const mId of completedIds) {
      const { data: events } = await supabase.from("match_events").select("*").eq("match_id", mId);
      for (const e of (events || [])) {
        const tpId = e.tournament_player_id || e.player_id;
        const relId = e.related_tournament_player_id || e.related_player_id;
        if (tpId && statsMap.has(tpId)) {
          const s = statsMap.get(tpId);
          if (e.event_type === "goal" || e.event_type === "penalty_goal") s.goals++;
          if (e.event_type === "assist") s.assists++;
          if (e.event_type === "yellow_card") s.yellow_cards++;
          if (e.event_type === "red_card") s.red_cards++;
          if (e.event_type === "own_goal") s.own_goals++;
        }
        if ((e.event_type === "goal" || e.event_type === "penalty_goal") && relId && statsMap.has(relId)) {
          statsMap.get(relId).assists++;
        }
      }
    }

    for (const [playerId, stats] of statsMap.entries()) {
      await supabase.from("tournament_players").update(stats).eq("id", playerId);
      report.fixed_player_stats++;
    }

    // 4. Detect orphan events
    const matchIds = new Set((matches || []).map((m: any) => m.id));
    const { data: allEvents } = await supabase.from("match_events").select("id, match_id, event_type").eq("tournament_id", tournament_id);
    for (const e of (allEvents || [])) {
      if (!matchIds.has(e.match_id)) report.orphan_events.push(e);
    }

    // Audit log
    await supabase.from("audit_logs").insert({
      action_type: "stats_rebuild",
      entity_type: "Tournament",
      entity_id: tournament_id,
      tournament_id,
      performed_by: user.id,
      summary: `Rebuilt: ${report.fixed_matches} matches, ${report.fixed_standings} standings, ${report.fixed_player_stats} players, ${report.orphan_events.length} orphans`,
    });

    return new Response(JSON.stringify({ success: true, tournament_id, report }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});