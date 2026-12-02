import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Vote } from "lucide-react";
import { supabase } from "@/lib/supabase";

/** Open fan polls for this tournament, shown on the public competition page. */
export default function CompetitionPollsStrip({ tournamentId, brand = "#BFFE00" }) {
  const { data: polls = [] } = useQuery({
    queryKey: ["public-polls-strip", tournamentId],
    enabled: !!tournamentId,
    queryFn: async () => {
      const { data, error } = await supabase.from("tournament_polls").select("id,share_code,question,votes_count,voting_open,closes_at,is_visible")
        .eq("tournament_id", tournamentId).order("created_at", { ascending: false }).limit(6);
      if (error) return [];
      return (data || []).filter((p) => p.is_visible !== false && p.share_code);
    },
    staleTime: 60000,
  });
  if (!polls.length) return null;
  return (
    <div className="mt-5">
      <p className="mb-2 text-[9px] font-black uppercase tracking-[.16em]" style={{ color: brand }}>Fan polls</p>
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {polls.map((p) => {
          const open = p.voting_open !== false && (!p.closes_at || new Date(p.closes_at) > new Date());
          return (
            <Link key={p.id} to={`/poll/${p.share_code}?via=competition`} className="min-w-[220px] max-w-[260px] shrink-0 rounded-2xl border border-white/10 bg-white/[.045] p-4 hover:border-white/25">
              <Vote className="h-4 w-4" style={{ color: brand }} />
              <p className="mt-2 line-clamp-2 text-sm font-bold text-white">{p.question}</p>
              <p className="mt-2 text-xs text-white/45">{Number(p.votes_count || 0).toLocaleString()} votes · {open ? <span style={{ color: brand }}>Vote now</span> : "Results"}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
