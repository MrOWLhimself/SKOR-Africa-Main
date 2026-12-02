import { supabase } from "@/lib/supabase";

/** Counts a share card download / share / copy / post / send. Fire and forget: never blocks or breaks saving. */
export function trackCard({ tournamentId, kind, design = null, action, source = "card_studio", matchId = null }) {
  if (!tournamentId || !action) return;
  supabase.rpc("skor_card_track", { p_tournament_id: tournamentId, p_kind: kind || "card", p_design: design, p_action: action, p_source: source, p_match_id: matchId })
    .then(() => {}, () => {});
}

export async function getCardUsageStats(tournamentId) {
  const { data, error } = await supabase.rpc("skor_card_usage_stats", { p_tournament_id: tournamentId });
  if (error) throw error;
  return data;
}
