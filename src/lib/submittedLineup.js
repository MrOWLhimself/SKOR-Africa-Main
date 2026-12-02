import { supabase } from "@/lib/supabase";

/** Starting players from the lineup the club submitted for this match (in the order they were picked). [] when none. */
export async function submittedStarters(matchId, teamId) {
  if (!matchId || !teamId) return [];
  const { data, error } = await supabase.rpc("get_matchday_squad", { p_match_id: matchId, p_team_id: teamId });
  if (error || !data) return [];
  return (data.players || []).filter((p) => p.is_starting).sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)).map((p) => p.tournament_player_id).filter(Boolean);
}
