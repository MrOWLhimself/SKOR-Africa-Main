import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// Exact platform counts + review inbox for /admin (RPC admin_overview_v1, admin only).
export async function fetchAdminOverview() {
  const { data, error } = await supabase.rpc("admin_overview_v1");
  if (error) throw error;
  return data || {};
}

export function useAdminOverview(options = {}) {
  return useQuery({
    queryKey: ["admin-overview-v1"],
    queryFn: fetchAdminOverview,
    staleTime: 60000,
    refetchInterval: 120000,
    refetchOnWindowFocus: true,
    ...options,
  });
}

export function inboxTotal(inbox = {}) {
  return Object.values(inbox || {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
}

export function trendPct(now, prev) {
  const a = Number(now) || 0;
  const b = Number(prev) || 0;
  if (!b) return null;
  return Math.round(((a - b) / b) * 100);
}
