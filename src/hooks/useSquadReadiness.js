import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { teamsWithoutSquad } from "@/lib/squadReadiness";

export { teamsWithoutSquad };

/**
 * Approved teams in a tournament with no registered players. Matches with such teams
 * cannot credit goals or stats to anyone, so organisers are warned before fixtures/kick-off.
 * Best-effort: on any error it returns an empty list and never blocks the organiser.
 */
export function useSquadReadiness(tournamentId, { enabled = true, teamIds = null } = {}) {
  return useQuery({
    queryKey: ["squad-readiness", tournamentId, teamIds?.join(",") || "all"],
    enabled: !!tournamentId && enabled,
    staleTime: 60_000,
    queryFn: async () => {
      let tq = supabase.from("teams").select("id,name,registration_status").eq("tournament_id", tournamentId).limit(500);
      if (teamIds?.length) tq = tq.in("id", teamIds);
      let pq = supabase.from("tournament_players").select("team_id,status,registration_status").eq("tournament_id", tournamentId).limit(10000);
      if (teamIds?.length) pq = pq.in("team_id", teamIds);
      const [{ data: teams, error: te }, { data: players, error: pe }] = await Promise.all([tq, pq]);
      if (te || pe) return [];
      return teamsWithoutSquad(teams, players, { requireApproved: !teamIds?.length });
    },
  });
}
