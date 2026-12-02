import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";

/** Canonical match-event reader with realtime invalidation and a polling fallback for live matches. */
export function useMatchEvents(matchId, { isLive = false, enabled = true } = {}) {
  const queryClient = useQueryClient();
  const channelInstanceRef = useRef(globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2));
  useEffect(() => {
    if (!matchId || !enabled) return undefined;
    const channel = supabase.channel(`canonical-match-events-${matchId}-${channelInstanceRef.current}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_events', filter: `match_id=eq.${matchId}` }, () => {
        queryClient.invalidateQueries({ queryKey: ["match-events", matchId] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [matchId, enabled, queryClient]);

  return useQuery({
    queryKey: ["match-events", matchId],
    queryFn: async () => {
      if (!matchId) return [];
      const result = await skor.entities.MatchEvent.filter({ match_id: matchId }, "minute", 200);
      return result ?? [];
    },
    enabled: !!matchId && enabled,
    staleTime: 30000,
    gcTime: 300000,
    refetchOnWindowFocus: false,
    retry: 1,
    refetchInterval: isLive ? 30000 : false,
  });
}
