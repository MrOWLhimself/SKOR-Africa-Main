import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";

/** True for the tournament creator, competition managers, moderators and admins. */
export default function useCanManageTournament(tournamentId) {
  const { user } = useAuth();
  const { data = false } = useQuery({
    queryKey: ["can-manage-tournament", tournamentId, user?.id], enabled: !!tournamentId && !!user, staleTime: 300000,
    queryFn: async () => { const { data: ok, error } = await supabase.rpc("skor_can_manage_tournament", { p_tournament_id: tournamentId }); return !error && ok === true; },
  });
  return !!user && (data || ["admin", "super_admin"].includes(user?.role));
}
