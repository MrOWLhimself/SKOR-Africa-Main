// Supabase Edge Function: recalculate_standings
// Phase 4 — Supabase Backend Engine
// Rebuilds standings from completed matches for a tournament.
// Called internally by update_match_result and delete_match_event.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface Standing {
  tournament_id: string;
  team_id: string;
  team_name: string;
  played: number; won: number; drawn: number; lost: number;
  goals_for: number; goals_against: number; goal_difference: number; points: number;
}

serve(async (req) => {
  try {
    // Use service role — this is a server-only calculation function
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { tournament_id } = await req.json();
    if (!tournament_id) return new Response(JSON.stringify({ error: "tournament_id required" }), { status: 400 });

    // Fetch all completed matches
    const { data: matches } = await supabase
      .from("matches")
      .select("*")
      .eq("tournament_id", tournament_id)
      .eq("status", "Completed");

    // Fetch all teams
    const { data: teams } = await supabase.from("teams").select("id, name").eq("tournament_id", tournament_id);

    const table = new Map<string, Standing>();
    (teams || []).forEach((t: any) => {
      table.set(t.id, { tournament_id, team_id: t.id, team_name: t.name, played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, goal_difference: 0, points: 0 });
    });

    for (const m of (matches || [])) {
      const hId = m.home_team_id, aId = m.away_team_id;
      if (!table.has(hId)) table.set(hId, { tournament_id, team_id: hId, team_name: m.home_team_name || "Home", played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, goal_difference: 0, points: 0 });
      if (!table.has(aId)) table.set(aId, { tournament_id, team_id: aId, team_name: m.away_team_name || "Away", played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, goal_difference: 0, points: 0 });

      const hs = table.get(hId)!; const as_ = table.get(aId)!;
      const hg = Number(m.home_score) || 0; const ag = Number(m.away_score) || 0;

      hs.played++; hs.goals_for += hg; hs.goals_against += ag;
      as_.played++; as_.goals_for += ag; as_.goals_against += hg;

      if (hg > ag) { hs.won++; hs.points += 3; as_.lost++; }
      else if (hg === ag) { hs.drawn++; hs.points++; as_.drawn++; as_.points++; }
      else { hs.lost++; as_.won++; as_.points += 3; }
    }

    // Upsert standings (UNIQUE constraint on tournament_id + team_id handles dedup)
    const rows = [...table.values()].map(s => ({
      ...s,
      goal_difference: s.goals_for - s.goals_against,
      updated_at: new Date().toISOString(),
    }));

    if (rows.length > 0) {
      await supabase.from("standings").upsert(rows, { onConflict: "tournament_id,team_id" });
    }

    return new Response(JSON.stringify({ success: true, tournament_id, rows: rows.length }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});