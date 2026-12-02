import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";

/** True when the signed-in user may score this match (organiser, competition manager, moderator or admin). */
export async function canScoreMatch(match) {
  if (!match?.id) return false;
  const a = await supabase.rpc("skor_can_score_match", { p_match_id: match.id });
  if (!a.error) return a.data === true;
  if (!match.tournament_id) return false;
  const b = await supabase.rpc("skor_can_manage_tournament", { p_tournament_id: match.tournament_id });
  return !b.error && b.data === true && !match.waug_event_id;
}

export default function useCanScoreMatch(match) {
  const { user } = useAuth();
  const { data = false } = useQuery({ queryKey: ["can-score", match?.id, user?.id], enabled: !!match?.id && !!user, staleTime: 300000, queryFn: () => canScoreMatch(match) });
  return !!user && data;
}
