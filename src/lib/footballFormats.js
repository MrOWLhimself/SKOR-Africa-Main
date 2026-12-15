// Football formats: server calls and React hook. Pure data and helpers live in footballFormatRules.js.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
export * from "@/lib/footballFormatRules";

/** Rules for one competition from the server (null for non-football competitions). */
export async function fetchFormatRules(tournamentId) {
  if (!tournamentId) return null;
  const { data, error } = await supabase.rpc("skor_format_rules", { p_tournament: tournamentId });
  if (error) throw error;
  return data || null;
}

export async function saveCompetitionFormat(tournamentId, code, overrides = {}, reason = null) {
  const { data, error } = await supabase.rpc("skor_set_competition_format", {
    p_tournament: tournamentId, p_code: code, p_overrides: overrides || {}, p_reason: reason,
  });
  if (error) throw error;
  return data;
}


/** React hook: the competition's merged football format rules (cached 5 minutes). */
export function useFormatRules(tournamentId) {
  return useQuery({ queryKey: ["format-rules", tournamentId], enabled: !!tournamentId, staleTime: 300000, queryFn: () => fetchFormatRules(tournamentId) });
}
