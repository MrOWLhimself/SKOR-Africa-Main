import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import TieBox from "@/components/ties/TieBox";

/** Team tie on the public match page (renders nothing when the fixture is not a tie). */
export default function PublicTieBox({ matchId }) {
  const { data: feed } = useQuery({
    queryKey: ["tie-public", matchId], enabled: !!matchId, refetchInterval: 15000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_tie_feed", { p_match_id: matchId }); return error ? null : data; },
  });
  if (!feed?.tie) return null;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Team tie</h2><Link to={`/sport/tie-report?id=${encodeURIComponent(matchId)}`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-bold"><Printer className="h-4 w-4" />Tie report / PDF</Link></div>
      <div className="rounded-2xl border border-border bg-card p-3"><TieBox feed={feed} /></div>
    </section>
  );
}
